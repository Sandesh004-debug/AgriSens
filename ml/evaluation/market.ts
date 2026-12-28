import assert from 'node:assert/strict';
import { check, csv, data, digest, group, load, mean, round, rows, save } from './common';
import { forecastPlan, weeklySegments } from '../market_prediction/calendar';
import { analyzeSeriesContinuity, computeDampedHoltForecast, runRollingOriginBacktest } from '../market_prediction/forecasting_engine';
import { fitHybrid, predictHybrid } from '../market_prediction/arima_lstm';
import type { CommodityPricePoint } from '../../frontend/src/types';

type Week = CommodityPricePoint & {id:string};
type Window = { id:string; segment:string; end:string; weeks:number; test:unknown; validation:unknown[]; annualCandidate:boolean };
type Result = {
  id:string; product:string; unit:string; segment:string; through:string; primary:boolean;
  validation: ReturnType<typeof runRollingOriginBacktest>['candidateMetrics']; selected:string;
  dates:string[]; actual:number[]; predictions:Record<string,number[]>;
};
const manifest = data('market-processed/manifest.json');
const archive = manifest.archive;
check('datasets/'+archive.source,manifest.sha256[archive.source]);
const weekly = rows<Week>('archive-weekly');
const plans = rows<Window>('evaluation-windows').filter(w=>w.id.startsWith('archive/'));
const index = new Map(plans.map(w=>[w.id+'@'+w.segment,w]));
const products = group(weekly,p=>p.id);
assert.equal(products.size,archive.products);
assert.equal(weekly.length,archive.weeks);
assert.equal(index.size,plans.length);
const results:Result[] = [];
const fits = new Map<string,ReturnType<typeof fitHybrid>>();
const excluded:string[] = [];
// Forecast generation only receives a training prefix. Test prices are
// never available to the fit, features or model-selection criterion.
for (const [id, history] of products) {
  assert.ok(id.startsWith('archive/') && history.every(p=>p.sourceId==='nepal-historical-dataset-2013-2021'));
  const primary = analyzeSeriesContinuity(history).evaluationSegment[0].date;
  for(const segment of weeklySegments(history)) {
    const start = segment[0].date, key=id+'@'+start;
    const plan = forecastPlan(segment);
    const window = (i:number)=>({historyThrough:segment[i-1].date,latestCompleteLabelOrigin:segment[i-5].date,
      firstTarget:segment[i].date,lastTarget:segment[i+3].date});
    assert.deepEqual(index.get(key),{id, segment:start, end:segment.at(-1)!.date, weeks:segment.length,
      validation:plan.validation.map(window),test:plan.test<0?null:window(plan.test),annualCandidate:plan.annual});
    index.delete(key);
    if(plan.test<0){excluded.push(key);continue;}
    assert.ok(plan.validation.length && plan.validation.every(i=>i>=12 && i+4<=plan.test));
    // Use the app's validation-only selection. Independently reconstruct
    // every candidate on the common final horizon, including losing ones.
    const bt = runRollingOriginBacktest(segment,4,12,'ML4');
    const prices = segment.slice(0,plan.test).map(p=>p.avgPrice);
    const fit = fitHybrid(prices);
    fits.set(key,fit);
    const predictions:Record<string,number[]> = {
      [bt.modelMetrics.modelName]:predictHybrid(fit,4),
      [bt.dampedHoltMetrics.modelName]:computeDampedHoltForecast(prices,4),
      [bt.baselineMetrics.modelName]:Array(4).fill(prices.at(-1)),
    };
    if (plan.annual) predictions[bt.seasonalNaiveMetrics.modelName]=prices.slice(-52,-48);
    const test=segment.slice(plan.test);
    const result:Result={id,product:history[0].product!,unit:history[0].unit!,segment:start,
      through:segment[plan.test-1].date, primary:start===primary,validation:bt.candidateMetrics,
      selected:bt.selectedMetrics.modelName, dates:test.map(p=>p.date),actual:test.map(p=>p.avgPrice),predictions};
    assert.ok(bt.candidateMetrics.some(m=>m.isSelected && m.modelName===result.selected));
    for(const name of Object.keys(predictions)) {
      assert.equal(predictions[name].length,4);
      assert.ok(predictions[name].every(Number.isFinite));
    }
    for(const score of [bt.selectedMetrics,bt.baselineMetrics]){
      const stats=metrics([result],score.modelName);
      for(const field of ['mae','rmse','mape'] as const) assert.equal(stats[field],score[field]);
    }
    results.push(result);
    if(results.length%50===0) console.log('Evaluated segments',results.length);
  }
}
assert.equal(index.size,0);
const selected='Validation selection';
const primary=results.filter(x=>x.primary);
assert.equal(new Set(primary.map(x=>x.id)).size,primary.length);
const models = [selected,...new Set(results.flatMap(r=>Object.keys(r.predictions)))];
function metrics(rs:Result[],name:string,horizon?:number) {
  const errors:number[]=[], percentages:number[]=[];
  for(const r of rs){
    const pred=r.predictions[name==='Validation selection'?r.selected:name];
    if(!pred) continue;
    r.actual.forEach((v,i)=>{
      if(horizon!==undefined && i!==horizon)return;
      errors.push(pred[i]-v);
      percentages.push(Math.abs(pred[i]-v)/v);
    });
  }
  return {points:errors.length,mape:round(100*mean(percentages)),mae:round(mean(errors.map(Math.abs))),
    rmse:round(Math.sqrt(mean(errors.map(e=>e*e))))};
}
function aggregate(rs:Result[]) {
  // Percent errors are comparable across units. Never pool MAE or RMSE across units.
  return models.filter(m=>rs.some(r=>m===selected||r.predictions[m])).map(model=>{
    const {points,mape}=metrics(rs,model);
    return {model,points,mape,weekMAPE:[0,1,2,3].map(i=>metrics(rs,model,i).mape),
      byUnit:Object.fromEntries([...group(rs,r=>r.unit)].filter(([,a])=>a.some(r=>model===selected||r.predictions[model]))
        .map(([unit,a])=>[unit,metrics(a,model)]))};
  });
}
const baseline='Last-Observed-Price Baseline';
const seasonal='52-Week Seasonal Naive Baseline';
const perProduct=primary.map(r=>({
  id:r.id,product:r.product,unit:r.unit,through:r.through,test:r.dates,selected:r.selected,
  score:metrics([r],selected),baseline:metrics([r],baseline)
}));
const summary = {
  source:archive, asOf:manifest.asOf, live:manifest.wholesale,
  weeklyHash:digest('datasets/market-processed/archive-weekly.ndjson'),
  planHash:digest('datasets/market-processed/evaluation-windows.ndjson'),
  segments:plans.length,excluded:excluded.length,eligible:results.length,
  productsTested:primary.length,primary:aggregate(primary),annualMatched:aggregate(primary.filter(r=>r.predictions[seasonal])),
  allSegments:aggregate(results),selectedCounts:Object.fromEntries([...group(primary,r=>r.selected)].map(([m,rs])=>[m,rs.length])),
  underTen:primary.filter(r=>mean(r.actual.map((v,i)=>Math.abs(r.predictions[r.selected][i]-v)/v))<0.10).length,
  focus:perProduct.filter(p=>['rice','maize','wheat','tomato-big','potato-red'].includes(p.id.slice(8))),
};
save('market-hybrid.json.gz',fits);
const replay = load('market-hybrid.json.gz');
for (const r of results) assert.deepEqual(predictHybrid(replay.get(r.id+'@'+r.segment),4),r.predictions['Hybrid ARIMA-LSTM']);
save('market-tests.json',{excluded,results});
save('market-comparison.csv',csv([
 ['series','product','unit','primary','segment','training_end','test_start','test_end','model','selected','validation_mape','test_mape','test_mae','test_rmse'],
 ...results.flatMap(r=>r.validation.map(m=>{
   const t=metrics([r],m.modelName);
   return [r.id,r.product,r.unit,String(r.primary),r.segment,r.through,r.dates[0],r.dates[3],m.modelName,String(m.isSelected),m.mape,t.mape,t.mae,t.rmse];
 }))
]));
save('market.json',summary);
console.log('Market:',summary.productsTested,summary.eligible,summary.primary.map(x=>[x.model,x.mape]));
