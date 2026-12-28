// Offline contract checks. The real hybrid model is never imported by this test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import type { CommodityPricePoint, ImmutableMarketObservation } from '../../frontend/src/types';
import { featureRows, forecastPlan, offset, weeklySegments, weekEnd, lastClosedSunday } from '../../ml/market_prediction/calendar';
import { marketView, wholesaleSeries } from './market_series';
import { KALIMATI_MARKET_LOCATION, KALIMATI_SOURCE_ID, WFP_HDX_SOURCE_ID } from './market_sources';
import { retailRows, latestRetail, originalRetailPath } from './retail_prices';
import { computePriceVolatility } from './price_alerts';

let stubbed = false;
registerHooks({
  resolve(specifier, context, next) {
    if (/\/arima_lstm(\.ts)?$/.test(specifier)) {
      stubbed = true;
      const stub = 'export function computeArimaLstmForecast(prefix,n){return Array(n).fill(prefix.at(-1).avgPrice)}';
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stub) };
    }
    return next(specifier, context);
  },
});
const { runRollingOriginBacktest, generateFourWeekForecast } = await import('../../ml/market_prediction/forecasting_engine');
assert.ok(stubbed, 'Stop before running any checks if the training stub is missing.');
const { marketService, MarketService } = await import('./market_service');

const weeks: CommodityPricePoint[] = Array.from({length: 80}, (_,i) => ({
  date: offset('2025-01-05', i * 7), avgPrice: 10+i, minPrice: 9+i, maxPrice: 11+i, frequency: 'weekly',
}));
assert.equal(weekEnd('2026-12-21'), '2026-12-27');
assert.equal(lastClosedSunday('2026-12-27'), '2026-12-20');
assert.equal(lastClosedSunday('2026-12-28'), '2026-12-27');
assert.throws(() => offset('2026-02-30', 0));
assert.throws(() => weeklySegments([{...weeks[0], frequency:'monthly'}]));
assert.throws(() => weeklySegments([{...weeks[0], sourceId: WFP_HDX_SOURCE_ID}]));
assert.throws(() => weeklySegments([weeks[0], {...weeks[1], unit:'Dozen'}]));
assert.throws(() => weeklySegments([weeks[1], weeks[0]]));
const gap = [...weeks.slice(0, 20), ...weeks.slice(21,25)];
assert.deepEqual(weeklySegments(gap).map(g=>g.length), [20,4]);
assert.equal(forecastPlan(gap).test,-1);
assert.equal(featureRows(gap)[20].lag1, null);
assert.equal(featureRows(gap)[16].targets, null);
const f = featureRows(weeks)[52];
assert.deepEqual([f.lag1, f.lag4, f.lag52, f.prior4Mean, f.prior12Mean], [61,58,10,59.5,55.5]);
assert.deepEqual(f.targets,[63,64,65,66]);
assert.equal(featureRows(weeks).filter(r=>r.targets).length,76);
assert.equal(forecastPlan(weeks.slice(0,19)).test,-1);
assert.deepEqual(forecastPlan(weeks.slice(0,20)),{validation:[12],test:16,annual:false});
const plan = forecastPlan(weeks);
assert.ok(plan.validation.every((v,i,a)=>v >= 52 && v+4 <= (a[i+1] ?? plan.test)));
const changed = weeks.map((w,i)=>i >= plan.test ? {...w,avgPrice:1000} : w);
const original = runRollingOriginBacktest(weeks);
const perturbed = runRollingOriginBacktest(changed);
assert.deepEqual(perturbed.candidateMetrics,original.candidateMetrics);
assert.equal(perturbed.selectedMetrics.modelName,original.selectedMetrics.modelName);
assert.notEqual(perturbed.selectedMetrics.mae,original.selectedMetrics.mae);
assert.equal(original.selectedMetrics.evaluationPoints,4);
assert.deepEqual(generateFourWeekForecast(changed,weeks[75].date),generateFourWeekForecast(weeks,weeks[75].date));
assert.equal(generateFourWeekForecast(gap,gap.at(-1)!.date).forecasts.length,0);

const now = Date.parse('2026-12-28T06:00:00Z');
const quote: ImmutableMarketObservation = {
  observationId:'a', commodityId:'tomato-big', commodityName:'Tomato Big(Nepali)', rawProduct:'Tomato Big(Nepali)',
  nepaliName:'Tomato', sourceId:KALIMATI_SOURCE_ID, sourceType:'official_live', sourceName:'Kalimati',
  sourceUrl:'test', marketLocation:KALIMATI_MARKET_LOCATION, unit:'KG', publicationDate:'2026-12-27',
  collectedAt:'2026-12-27T18:14:59Z', isRevision:false, minPrice:10, avgPrice:15, maxPrice:20,
};
const late = {...quote, observationId:'b', collectedAt:'2026-12-27T18:15:00Z', avgPrice:18, isRevision:true};
const revisions = [late,quote,{...quote,sourceId:WFP_HDX_SOURCE_ID}];
assert.equal(wholesaleSeries(revisions,now).length,1);
const view = marketView(weeks,revisions,now);
assert.equal(view.latest?.avgPrice,18);
assert.equal(view.weekly[0].avgPrice,15);
assert.equal(view.weekly.length,1);
assert.equal(marketView([],revisions,Date.parse(quote.collectedAt)-1).latest,undefined);
assert.equal(marketView([],revisions,Date.parse(quote.collectedAt)).latest?.avgPrice,15);
assert.equal(marketView([],revisions,Date.parse(quote.collectedAt)).weekly.length,0);
assert.equal(marketView([],[late],now).weekly.length,0);
assert.equal(marketView([],[{...quote,rawProduct:undefined}],now).weekly.length,0);
assert.equal(wholesaleSeries([quote,{...quote,rawProduct:'Other'},{...quote,unit:'Dozen'}],now).length,3);
const consecutive = Array.from({length:20},(_,i)=>{
  const date=offset('2026-12-27',-7*i);
  return {...quote, observationId:String(i),publicationDate:date,collectedAt:date+'T05:00:00Z'};
});
assert.equal(marketView([],consecutive,now).availability,'available_live');
assert.equal(marketView([],consecutive,now+7*86400000).availability,'insufficient_recent_data');
assert.equal(marketView([],consecutive.slice(1),now).availability,'insufficient_recent_data');
const daily = weeks.slice(0,29).map((p,i)=>({...p,date:offset('2026-01-01',i)}));
assert.equal(computePriceVolatility(daily).changeVs4WkPct,280);

const rows = retailRows(originalRetailPath);
assert.equal(rows.length,49705);
assert.equal(new Set(rows.map(r=>r.marketId)).size,42);
assert.equal(new Set(rows.map(r=>r.productId)).size,26);
assert.ok(rows.some(r=>r.product==='Wheat flour'));
assert.ok(rows.some(r=>r.product==='Rice (coarse)'));
assert.ok(latestRetail(rows,'2026-11-20').every(r=>r.month < '2026-11'));
const inputs = marketService.getMarketInputs();
assert.ok(inputs.wholesale.every(r=>r.sourceId===KALIMATI_SOURCE_ID));
assert.equal(inputs.archive.length,102);
assert.equal(inputs.archive.reduce((sum,c)=>sum+c.history.length,0),28017);
assert.equal(marketService.getComparison(['rice'], now)[0].forecastAvailability,'historical_only');
assert.equal(marketService.getForecast('tomato-big', undefined, now).forecasts.length,0);

const temp = fs.mkdtempSync(path.join(os.tmpdir(),'agrisense-market-'));
try {
  const ledgerPath = path.join(temp,'quotes.ndjson');
  const options = { ledgerPath, storePath:path.join(temp,'store.json'), skipDatasetLoad:true };
  const service = new MarketService(options);
  const ingest = async (avgprice:number, time:number) => service.ingestFromKalimati({
    nowMs:time, fetchImpl:async()=>Response.json({date:'2026-12-27', prices:[
      {commodityname:'Tomato Big(Nepali)',commodityunit:'KG',minprice:10,maxprice:20,avgprice},
    ]}),
  });
  assert.equal((await ingest(15,now-12*3600000)).updatedCount,1);
  assert.equal((await ingest(15,now-11*3600000)).revisionsCount,0);
  assert.equal((await ingest(18,now)).revisionsCount,1);
  assert.equal((await ingest(15,now+1000)).revisionsCount,1);
  assert.equal((await ingest(15,now+2000)).revisionsCount,0);
  const restored = new MarketService(options);
  assert.equal(restored.getMarketInputs().wholesale.length,3);
  assert.equal(restored.getComparison(['tomato-big'],now-1)[0].latestPrice,15);
  assert.equal(restored.getComparison(['tomato-big'],now)[0].latestPrice,18);
  assert.equal(restored.getComparison(['tomato-big'],now+1000)[0].latestPrice,15);
  assert.equal(wholesaleSeries(restored.getMarketInputs().wholesale, now+2000)[0].weekly[0].avgPrice,15);
} finally {
  for (const name of ['quotes.ndjson','store.json']) fs.rmSync(path.join(temp,name),{force:true});
  fs.rmdirSync(temp);
}
console.log('Market integrity checks passed. Offline, hybrid model replaced by a test stub.');
