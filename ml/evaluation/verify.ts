// Re-score the saved predictions independently without starting the server.
import assert from 'node:assert/strict';
import { check, data, load, mean, round, rows } from './common';
import { ML4_BENCHMARK, ML4_COMPARISON } from '../../frontend/src/services/model_evaluator';
import { getCropFamily, loadCropData, CORE_30_SET } from '../crop_recommendation/crop_dataset';
import { predictGaussianProbabilities, predictForestProbabilities, predictEnsembleRanked, ML4_MODEL_VERSION } from '../crop_recommendation/crop_recommender';
import { readDatasetCsv } from '../csv_dataset';
import { unitKey, weekEnd, offset } from '../market_prediction/calendar';
import { predictHybrid } from '../market_prediction/arima_lstm';
import { runRollingOriginBacktest } from '../market_prediction/forecasting_engine';

const market=load('market.json');
check('datasets/market-processed/archive-weekly.ndjson', market.weeklyHash);
check('datasets/market-processed/evaluation-windows.ndjson',market.planHash);
const source=market.source.source;
check('datasets/'+source, data('market-processed/manifest.json').sha256[source]);
// Rebuild prices from the raw daily columns, ignoring supplied rolling and target fields.
const raw = new Map<string,number[]>();
for(const p of readDatasetCsv(source)){
  const [m,d,y]=p.Date.split('/');
  const sunday=weekEnd(y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'));
  const k=[p.t.trim(),unitKey(p.Unit),sunday].join('|');
  if(!raw.has(k))raw.set(k,[]);
  raw.get(k)!.push(+p.Average);
}
const prices=new Map<string,number>();
for(const w of rows<any>('archive-weekly')){
  const key=[w.product,w.unit,w.date].join('|');
  const days=raw.get(key)!;
  assert.equal(days.length,w.observationCount);
  assert.equal(round(mean(days)),w.avgPrice);
  prices.set(w.id+'@'+w.date,w.avgPrice);
  raw.delete(key);
}
assert.equal(raw.size,0);
const {results,excluded}=load('market-tests.json');
const states=load('market-hybrid.json.gz');
assert.equal(results.length+excluded.length,market.segments);
const tests=new Set<string>();
for(const r of results){
  const state=states.get(r.id+'@'+r.segment);
  assert.equal(state.arima.price,prices.get(r.id+'@'+r.through));
  assert.deepEqual(predictHybrid(state,4),r.predictions['Hybrid ARIMA-LSTM']);
  assert.equal(r.dates.length,4);
  for(let h=0;h<4;h++){
    const key=r.id+'@'+r.dates[h];
    assert.ok(!tests.has(key));
    tests.add(key);
    assert.equal(r.dates[h],offset(r.through,7*(h+1)));
    assert.equal(r.actual[h],prices.get(key));
    assert.equal(r.predictions['Last-Observed-Price Baseline'][h],state.arima.price);
  }
}
for (const score of market.primary){
  const errors:number[]=[];
  for(const r of results.filter((x:any)=>x.primary)){
    const pred=r.predictions[score.model==='Validation selection'?r.selected:score.model];
    if(!pred)continue;
    for(let i=0;i<4;i++)errors.push(100*Math.abs(pred[i]/r.actual[i]-1));
  }
  assert.equal(score.points,errors.length);
  assert.equal(score.mape,round(mean(errors)));
}
// A change only to test prices must not affect the selected candidate or its validation scores.
const fixture=Array.from({length:64},(_,i)=>({date:offset('2023-01-01',i*7),avgPrice:30+i%7,minPrice:20,maxPrice:200}));
const before=runRollingOriginBacktest(fixture,4,12,'ML4');
const after=runRollingOriginBacktest(fixture.map((p,i)=>i<60?p:{...p,avgPrice:190}),4,12,'ML4');
assert.deepEqual(before.candidateMetrics,after.candidateMetrics);
assert.notEqual(before.selectedMetrics.mape,after.selectedMetrics.mape);
console.log('Market checks passed for',prices.size,'weekly means and',tests.size,'distinct test points.');
const crop=load('crop.json');
assert.equal(crop.version,ML4_MODEL_VERSION);
check('datasets/'+data('crop-processed/manifest.json').source,crop.sha256);
check('datasets/crop-processed/holdouts.json',crop.splitHash);
const all=loadCropData().samples;
for(const task of ['full','grouped','core30']){
  const rows=all.filter(x=>task!=='core30'||CORE_30_SET.has(getCropFamily(x.label)));
  const source=new Map(rows.map(x=>[x.sourceRow,x]));
  const {held,cv}=load(task+'-predictions.json.gz');
  const split=data('crop-processed/holdouts.json')[task];
  const fitted=load(task+'-fit.json.gz');
  assert.deepEqual(fitted.train,split.train);
  assert.deepEqual(held.map((x:any)=>x.row),split.test);
  assert.deepEqual(new Set(cv.map((x:any)=>x.row)),new Set(source.keys()));
  assert.equal(cv.length,rows.length);
  assert.equal(fitted.model.gaussian.totalSamples,split.train.length);
  for (const p of [...held,...cv]){
    const row=source.get(p.row)!;
    assert.equal(p.actual,task==='full'?row.label:getCropFamily(row.label));
    assert.equal(p.region,row.region);
    if(p.fold===0){
      const g=predictGaussianProbabilities(fitted.model.gaussian,row.features,row.region);
      const rank=task==='full'?predictEnsembleRanked(predictForestProbabilities(fitted.model.forests.get(row.region),row.features),g).map(x=>x.label):
        [...g].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
      assert.deepEqual(rank.slice(0,5),p.rankings[task==='full'?'ensemble':'gaussian']);
    }else assert.ok(p.fold>=1&&p.fold<=5);
  }
  for(const [k,set] of [['holdout',held],['fiveFold',cv]] as const){
    for(const name of Object.keys(crop[task][k])){
      for(const n of [1,3,5]){
        const total=set.filter((x:any)=>x.rankings[name].slice(0,n).includes(x.actual)).length;
        assert.equal(crop[task][k][name]['top'+n],round(total/set.length*100));
      }
    }
  }
  console.log(task,'prediction checks passed',held.length,cv.length);
}
const ui=ML4_BENCHMARK.cropRecommendation;
assert.equal(ui.modelVersion,crop.version);
assert.equal(ui.datasetSize,all.length);
assert.equal(ui.validationSamples,crop.full.test);
assert.equal(ui.validationAccuracy,crop.full.holdout.ensemble.top1);
assert.equal(ui.rankedListTop5Accuracy,crop.full.holdout.ensemble.top5);
assert.equal(ui.familyTop5Accuracy,crop.grouped.holdout.gaussian.top5);
assert.equal(ui.core30Accuracy,crop.core30.holdout.gaussian.top1);
assert.equal(ui.core30Samples,crop.core30.test);
const errorFor=(name:string)=>market.primary.find((x:any)=>x.model===name).mape;
assert.deepEqual(ML4_COMPARISON,{
  fullTop3:crop.full.holdout.ensemble.top3,forestTop1:crop.full.holdout.forest.top1,
  gaussianTop1:crop.full.holdout.gaussian.top1,products:market.productsTested,
  selectedMAPE:errorFor('Validation selection'),lastPriceMAPE:errorFor('Last-Observed-Price Baseline'),
  hybridMAPE:errorFor('Hybrid ARIMA-LSTM'),belowTen:market.underTen,
},'The reviewed dashboard snapshot differs from these results.');
console.log('Saved evaluation matches the dashboard snapshot.');
