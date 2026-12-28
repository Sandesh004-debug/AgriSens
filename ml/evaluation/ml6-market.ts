import assert from 'node:assert/strict';
import { check, group, load, mean, round, rows } from './common';
import { weeklySegments, offset } from '../market_prediction/calendar';
import { robustForecast } from '../market_prediction/robust';
import { generateFourWeekForecast, runRollingOriginBacktest } from '../market_prediction/forecasting_engine';
import type { CommodityPricePoint } from '../../frontend/src/types';

import { ML6_COMPARISON } from '../../frontend/src/services/model_evaluator';

const base = load('market.json','ML5');
check('datasets/market-processed/archive-weekly.ndjson',base.weeklyHash);
check('datasets/market-processed/evaluation-windows.ndjson',base.planHash);
type Test = {id:string;product:string;segment:string;through:string;primary:boolean;dates:string[];
  actual:number[];pred:number[];ml5:number[]};
const saved:Test[] = load('market-tests.json.gz','ML5');
const originals = load('market-tests.json').results;
const histories = group(rows<CommodityPricePoint & {id:string}>('archive-weekly'),r=>r.id);
const robust = 'Volatility-adjusted median forecast';
const scores = saved.map((r,i)=>{
  const old = originals[i];
  assert.deepEqual([r.id,r.segment,r.dates,r.actual],[old.id,old.segment,old.dates,old.actual]);
  const seg = weeklySegments(histories.get(r.id)!).find(s=>s[0].date===r.segment)!;
  const past = seg.slice(0,-4).map(p=>p.avgPrice);
  assert.equal(seg.at(-5)!.date,r.through);
  assert.deepEqual(seg.slice(-4).map(p=>p.date),r.dates);
  assert.deepEqual(seg.slice(-4).map(p=>p.avgPrice),r.actual);
  const bt = runRollingOriginBacktest(seg);
  const model = bt.selectedMetrics.modelName;
  const pred:number[] = model===robust ? robustForecast(past,4) : old.predictions[model];
  const error = (prices:number[])=>mean(prices.map((p,j)=>100*Math.abs(p-r.actual[j])/r.actual[j]));
  const ml6=error(pred);
  assert.equal(round(ml6),bt.selectedMetrics.mape);
  assert.equal(round(mean(pred.map((v,j)=>Math.abs(v-r.actual[j])))),bt.selectedMetrics.mae);
  assert.equal(error(r.pred),mean(r.ml5));
  if(i%50===0) console.log('Checked forecasts through segment',i+1);
  return {product:r.product,model,primary:r.primary,ml5:error(r.pred),ml6,last:error(Array(4).fill(past.at(-1)))};
});
function summary(set:typeof scores) {
  const mape=(k:'ml5'|'ml6'|'last')=>round(mean(set.map(s=>s[k])));
  return {n:set.length,ml5:mape('ml5'),ml6:mape('ml6'),last:mape('last'),
    belowTen:set.filter(s=>s.ml6<10).length,wins:set.filter(s=>s.ml6<s.ml5).length,
    losses:set.filter(s=>s.ml6>s.ml5).length};
}
const primary = scores.filter(s=>s.primary);
const result = summary(primary);
assert.equal(result.n,base.primary.n);
assert.equal(result.ml5,base.primary.ml5.mape);
assert.equal(result.last,base.primary.last.mape);
assert.equal(summary(scores).ml5,base.all.ml5.mape);
assert.equal(result.ml6,ML6_COMPARISON.selectedMAPE);
assert.equal(result.n,ML6_COMPARISON.products);
assert.equal(result.last,ML6_COMPARISON.lastPriceMAPE);
assert.equal(result.belowTen,ML6_COMPARISON.belowTen);
console.table({primary:result,all:summary(scores)});
console.table(primary.filter(s=>base.focus.some((f:Test)=>f.product===s.product)));
const sample = saved[scores.findIndex(s=>s.model===robust && s.primary)];
const h = weeklySegments(histories.get(sample.id)!).find(s=>s[0].date===sample.segment)!;
const changed = h.map((p,i)=>i<h.length-4?p:{...p,avgPrice:99999});
assert.deepEqual(runRollingOriginBacktest(changed).candidateMetrics,runRollingOriginBacktest(h).candidateMetrics);
const app = generateFourWeekForecast(h,h.at(-1)!.date);
assert.equal(app.modelUsed,robust);
assert.equal(app.forecastAvailability,'historical_only');
assert.deepEqual(app.forecasts.map(f=>f.predictedPrice),robustForecast(h.map(p=>p.avgPrice),4));
assert.equal(app.forecasts[0].date,offset(sample.dates[3],7));
assert.throws(()=>robustForecast([1,0],4));
assert.deepEqual(robustForecast(Array(26).fill(42),4),[42,42,42,42]);
