import assert from 'node:assert/strict';
import { check, data, group, load, mean, round, rows } from './common';
import { loadCropData } from '../crop_recommendation/crop_dataset';
import { fitML5Ranker as fitCropRanker, ML5_MODEL_VERSION as MODEL_VERSION, rankCrops } from '../crop_recommendation/crop_recommender';
import { generateFourWeekForecast, runRollingOriginBacktest } from '../market_prediction/forecasting_engine';
import { levelForecast } from '../market_prediction/level';
import { offset, weeklySegments } from '../market_prediction/calendar';
import type { CommodityPricePoint } from '../../frontend/src/types';
import { ML5_BENCHMARK as EVALUATION_BENCHMARK_DATA, ML5_COMPARISON } from '../../frontend/src/services/model_evaluator';

const crop=load('crop.json','ML5');
const prior=load('full-predictions.json.gz');
const current=load('full-predictions.json.gz','ML5');
const fit=load('full-fit.json.gz','ML5');
const split=data('crop-processed/holdouts.json').full;
check('datasets/crop-processed/holdouts.json',crop.splitHash);
check('datasets/'+data('crop-processed/manifest.json').source,crop.sha256);
assert.equal(fit.source,crop.sha256);
assert.equal(fit.version,MODEL_VERSION);
assert.deepEqual(fit.train,split.train);
const samples=loadCropData().samples;
const lookup=new Map(samples.map(r=>[r.sourceRow,r]));
assert.deepEqual(fit.model,fitCropRanker(split.train.map((i:number)=>lookup.get(i)!)));
const hits=(k:number)=>round(100*current.held.filter((r:Row)=>r.ml5.slice(0,k).includes(r.actual)).length/current.held.length);
const metrics={accuracy:hits(1),top3Accuracy:hits(3),top5Accuracy:hits(5)};
assert.equal(metrics.accuracy,crop.holdout.ml5.top1);
assert.equal(metrics.top5Accuracy,crop.holdout.ml5.top5);
assert.equal(metrics.top3Accuracy,ML5_COMPARISON.fullTop3);
assert.equal(metrics.accuracy,EVALUATION_BENCHMARK_DATA.cropRecommendation.validationAccuracy);
assert.equal(metrics.top5Accuracy,EVALUATION_BENCHMARK_DATA.cropRecommendation.rankedListTop5Accuracy);
assert.equal(crop.fiveFold.ml5.top1,ML5_COMPARISON.fiveFoldTop1);
assert.equal(crop.fiveFold.ml4.top1,ML5_COMPARISON.previousFiveFoldTop1);
type Row = {row:number;fold:number;actual:string;region:string;ml5:string[];ml4:string[]};
for(const key of ['held','cv']){
  const records:Row[]=current[key];
  const scores=key==='held'?crop.holdout:crop.fiveFold;
  assert.equal(new Set(records.map(r=>r.row)).size,records.length);
  assert.equal(records.length,prior[key].length);
  for (const [fold,test] of group(records,r=>String(r.fold))) {
    const blocked=new Set(test.map(r=>r.row));
    const train=samples.filter(r=>!blocked.has(r.sourceRow));
    const model=key==='held'?fit.model:fitCropRanker(train);
    const trainingVectors=new Set(train.map(r=>JSON.stringify([r.region,...r.features])));
    for(const r of test){
      const source=lookup.get(r.row)!;
      assert.equal(r.actual,source.label);
      assert.equal(r.region,source.region);
      assert.ok(!trainingVectors.has(JSON.stringify([source.region,...source.features])));
      assert.deepEqual(rankCrops(model,source.features,source.region).slice(0,5).map(x=>x.label),r.ml5);
    }
    assert.ok(key==='held'?fold==='0':Number(fold)>=1&&Number(fold)<=5);
  }
  records.forEach((r,i)=>{
    const base=prior[key][i];
    assert.deepEqual([r.row,r.fold,r.ml4],[base.row,base.fold,base.rankings.ensemble]);
  });
  for(const v of ['ml4','ml5'] as const) for(const n of [1,3,5]){
    const hits=records.filter(r=>r[v].slice(0,n).includes(r.actual)).length;
    assert.equal(round(100*hits/records.length),scores[v]['top'+n]);
  }
}
console.log('Replayed the saved crop fit and five excluded folds on matched ML-4 rows.');

const market=load('market.json','ML5');
const base=load('market-tests.json').results;
check('datasets/market-processed/archive-weekly.ndjson',market.weeklyHash);
check('datasets/market-processed/evaluation-windows.ndjson',market.planHash);
type Test={id:string;segment:string;through:string;primary:boolean;dates:string[];actual:number[];
  pred:number[];selected:string;previous:string;ml4:number[];ml5:number[];last:number[]};
const currentTests:Test[]=load('market-tests.json.gz','ML5');
assert.equal(currentTests.length,base.length);
const series=group(rows<CommodityPricePoint & {id:string}>('archive-weekly'),w=>w.id);
const level='Weighted median reversion';
const last='Last-Observed-Price Baseline';
for(const [i,r] of currentTests.entries()){
  const old=base[i];
  for (const k of ['id','segment','through','primary','actual','dates'] as const) assert.deepEqual(r[k],old[k]);
  assert.equal(r.previous,old.selected);
  const history=weeklySegments(series.get(r.id)!).find(s=>s[0].date===r.segment)!;
  const pred = r.selected===level ? levelForecast(history.slice(0,-4).map(p=>p.avgPrice),4) : old.predictions[r.selected];
  assert.deepEqual(pred,r.pred);
  for(const [name,prices] of [['ml5',pred],['ml4',old.predictions[old.selected]],['last',old.predictions[last]]] as const){
    assert.deepEqual(r[name],r.actual.map((v,h)=>100*Math.abs(prices[h]-v)/v));
  }
}
for(const [key,rs] of [['primary',currentTests.filter(r=>r.primary)],['all',currentTests]] as const){
  const m=market[key];
  assert.equal(m.n,rs.length);
  for(const v of ['ml4','ml5','last'] as const){
    assert.equal(round(mean(rs.flatMap(r=>r[v]))),m[v].mape);
    assert.equal(rs.filter(r=>mean(r[v])<10).length,m[v].underTen);
    assert.deepEqual([0,1,2,3].map(h=>round(mean(rs.map(r=>r[v][h])))),m[v].horizon);
  }
}
assert.equal(market.primary.n,ML5_COMPARISON.products);
assert.equal(market.primary.ml5.mape,ML5_COMPARISON.selectedMAPE);
assert.equal(market.primary.last.mape,ML5_COMPARISON.lastPriceMAPE);
assert.equal(market.primary.ml5.underTen,ML5_COMPARISON.belowTen);
assert.deepEqual(levelForecast(Array(20).fill(40),4),[40,40,40,40]);
assert.throws(()=>levelForecast([5,0],4));
const sample=currentTests.find(r=>r.selected===level)!;
const history=weeklySegments(series.get(sample.id)!).find(s=>s[0].date===sample.segment)!;
const bt=runRollingOriginBacktest(history,4,12,'ML5');
assert.equal(bt.selectedMetrics.modelName,level);
const changed=history.map((p,i)=>i<history.length-4?p:{...p,avgPrice:10000});
assert.deepEqual(runRollingOriginBacktest(changed,4,12,'ML5').candidateMetrics,bt.candidateMetrics);
const livePath=generateFourWeekForecast(history,history.at(-1)!.date,undefined,'ML5');
assert.equal(livePath.forecastAvailability,'historical_only');
assert.equal(livePath.modelUsed,level);
assert.deepEqual(livePath.forecasts.map(f=>f.predictedPrice),levelForecast(history.map(p=>p.avgPrice),4));
assert.equal(livePath.forecasts[0].date,offset(sample.dates[3],7));
console.log('Verified 245 matched market windows, future-price isolation, historical forecast path and dashboard values.');
