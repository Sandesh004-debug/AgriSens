import assert from 'node:assert/strict';
import { check, data, group, load, mean, round } from './common';
import { loadCropData, type CropRow } from '../crop_recommendation/crop_dataset';
import { fitCropRanker, rankCrops, evaluateCropModel, MODEL_VERSION } from '../crop_recommendation/crop_recommender';

import { ML6_COMPARISON } from '../../frontend/src/services/model_evaluator';

const base=load('crop.json','ML5');
const split=data('crop-processed/holdouts.json').full;
check('datasets/'+data('crop-processed/manifest.json').source,base.sha256);
check('datasets/crop-processed/holdouts.json',base.splitHash);
const samples=loadCropData().samples;
const lookup=new Map(samples.map(s=>[s.sourceRow,s]));
const train:CropRow[]=split.train.map((i:number)=>lookup.get(i)!);
const trials=[0.5,1,2,4].map(tail=>({tail,loss:[] as number[],correct:0}));
for(let i=0;i<5;i++){
  const valid=train.filter((_,j)=>j%5===i);
  for(const trial of trials){
    const model=fitCropRanker(train.filter((_,j)=>j%5!==i),trial.tail);
    for(const r of valid){
      const ranks=rankCrops(model,r.features,r.region);
      trial.correct+=Number(ranks[0].label===r.label);
      trial.loss.push(-Math.log(Math.max(1e-15,ranks.find(x=>x.label===r.label)?.score??0)));
    }
  }
}
console.table(trials.map(t=>({tail:t.tail,logLoss:mean(t.loss),top1:round(100*t.correct/train.length)})));
type Entry={row:number;fold:number;actual:string;region:string;ml5:string[]};
const prior:{held:Entry[];cv:Entry[]}=load('full-predictions.json.gz','ML5');
function compare(training:CropRow[],test:Entry[]){
  const blocked=new Set(training.map(r=>r.sourceRow));
  assert.equal(blocked.size+test.length,samples.length);
  const model=fitCropRanker(training);
  return test.map(e=>{
    const row=lookup.get(e.row)!;
    assert.ok(!blocked.has(e.row));
    assert.deepEqual([e.actual,e.region],[row.label,row.region]);
    const ranked=rankCrops(model,row.features,row.region);
    assert.ok(Math.abs(ranked.reduce((s,c)=>s+c.score,0)-1)<1e-9);
    return {...e,ml6:ranked.slice(0,5).map(c=>c.label)};
  });
}
assert.deepEqual(prior.held.map(e=>e.row),split.test);
const held=compare(train,prior.held);
const cv=[...group(prior.cv,r=>String(r.fold)).values()].flatMap(test=>{
  const set=new Set(test.map(e=>e.row));
  return compare(samples.filter(r=>!set.has(r.sourceRow)),test);
});
assert.equal(new Set(cv.map(e=>e.row)).size,samples.length);
function metrics(set:typeof held,version:'ml5'|'ml6'){
  const hits=(k:number)=>set.filter(r=>r[version].slice(0,k).includes(r.actual)).length;
  const pct=(n:number)=>round(100*n/set.length);
  const f1=[...group(set,r=>r.actual)].map(([label,items])=>{
    const tp=items.filter(r=>r[version][0]===label).length;
    return 2*tp/(items.length+set.filter(r=>r[version][0]===label).length);
  });
  return {correct:hits(1),top1:pct(hits(1)),top3:pct(hits(3)),top5:pct(hits(5)),macroF1:round(100*mean(f1))};
}
assert.deepEqual(metrics(held,'ml5'),base.holdout.ml5);
assert.deepEqual(metrics(cv,'ml5'),base.fiveFold.ml5);
const current=metrics(held,'ml6');
const folds=metrics(cv,'ml6');
console.table({ml5:base.holdout.ml5,ml6:current,cv5:base.fiveFold.ml5,cv6:folds});
console.table([...group(held,r=>r.region)].map(([region,a])=>({region,prev:metrics(a,'ml5').top1,...metrics(a,'ml6')})));
assert.equal(evaluateCropModel().accuracy,current.top1);
assert.equal(evaluateCropModel().top5Accuracy,current.top5);
assert.equal(folds.top1,ML6_COMPARISON.fiveFoldTop1);
assert.equal(current.top3,ML6_COMPARISON.fullTop3);
console.log(MODEL_VERSION);
