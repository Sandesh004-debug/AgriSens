import assert from 'node:assert/strict';
import { check, csv, data, digest, group, load, mean, round, save } from './common';
import { CROP_FEATURES, CROP_SCHEMA } from '../../frontend/src/data/crop_contract';
import { CORE_30_SET, getCropFamily, loadCropData, seededRandom, stratify, type CropRow } from '../crop_recommendation/crop_dataset';
import { ML4_MODEL_VERSION, trainForest, trainPooledGaussianModel, predictForestProbabilities,
  predictGaussianProbabilities, predictEnsembleRanked } from '../crop_recommendation/crop_recommender';

const manifest = data('crop-processed/manifest.json');
check('datasets/'+manifest.source,manifest.sha256);
const assignments = data('crop-processed/holdouts.json');
const {samples} = loadCropData();
assert.equal(samples.length,manifest.rows);
const tasks = ['full','grouped','core30'] as const;
type Task = typeof tasks[number];
type Prediction = {row:number; region:string; actual:string; fold:number; rankings:Record<string,string[]>};

function fit(train:CropRow[],task:Task){
  const forests = new Map<string, ReturnType<typeof trainForest>['trees']>();
  const priors = new Map<string,string[]>();
  for(const [region,local] of group(train,r=>r.region)){
    const byClass=group(local,r=>r.label);
    priors.set(region,[...byClass.keys()].sort((a,b)=>byClass.get(b)!.length-byClass.get(a)!.length || a.localeCompare(b,'en')));
    if(task==='full'){
      const seed=region.split('').reduce((n,c)=>n+c.charCodeAt(0),17);
      forests.set(region,trainForest(local,seed).trees);
    }
  }
  return {forests,priors,gaussian:trainPooledGaussianModel(train)};
}
function predict(model:ReturnType<typeof fit>,features:number[],region:string) {
  const ranked = (p:Map<string,number>)=>[...p].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k])=>k);
  const gnb=predictGaussianProbabilities(model.gaussian,features,region);
  const rankings:Record<string,string[]>={regionOnly:model.priors.get(region)!.slice(0,5),gaussian:ranked(gnb)};
  if(model.forests.size){
    const forest=predictForestProbabilities(model.forests.get(region)!,features);
    rankings.forest=ranked(forest);
    rankings.ensemble=predictEnsembleRanked(forest,gnb).slice(0,5).map(x=>x.label);
  }
  return rankings;
}
function evaluate(train:CropRow[],test:CropRow[],task:Task,fold=0) {
  const ids=new Set(train.map(r=>r.sourceRow));
  const key=(r:CropRow)=>JSON.stringify([r.region,...r.features]);
  const vectors=new Set(train.map(key));
  assert.ok(test.every(r=>!ids.has(r.sourceRow)&&!vectors.has(key(r))));
  const model=fit(train,task);
  const result=test.map(r=>({row:r.sourceRow,region:r.region,actual:r.label,fold,rankings:predict(model,r.features,r.region)}));
  if(fold===0){
    const file=task+'-fit.json.gz';
    save(file,{version:ML4_MODEL_VERSION,task,schema:CROP_SCHEMA,order:CROP_FEATURES.map(f=>f.key),
      source:manifest.sha256,train:[...ids],model});
    const replay=load(file);
    test.forEach((r,i)=>assert.deepEqual(predict(replay.model,r.features,r.region),result[i].rankings));
  }
  return result;
}
function scores(rows:Prediction[],name:string){
  const hit=(k:number)=>rows.filter(r=>r.rankings[name].slice(0,k).includes(r.actual)).length;
  const pct=(n:number)=>round(100*n/rows.length);
  const actual=group(rows,r=>r.actual);
  const guessed=group(rows,r=>r.rankings[name][0]);
  const classes=[...actual].map(([label,subset])=>{
    const tp=subset.filter(r=>r.rankings[name][0]===label).length;
    const n=guessed.get(label)?.length??0;
    return {label,support:subset.length,correct:tp,predicted:n,
      precision:n?tp/n:0,recall:tp/subset.length,f1:2*tp/(subset.length+n)};
  });
  const correct=hit(1);
  return {n:rows.length,correct,top1:pct(correct),top3:pct(hit(3)),top5:pct(hit(5)),
    macroF1:round(mean(classes.map(c=>c.f1))*100),classes};
}
function summary(rows:Prediction[],name:string) {
  const {classes,...metrics}=scores(rows,name);
  return metrics;
}
function compare(rows:Prediction[]) {
  return Object.fromEntries(Object.keys(rows[0].rankings).map(name=>[name,summary(rows,name)]));
}
// A different fixed shuffle from ML-3. Offset strata so tiny strata do not
// all land in fold 1. Every row has exactly one out-of-fold prediction.
function folds(rows:CropRow[]){
  const random=seededRandom(481516);
  const fold=new Map<number,number>();
  let cursor=0;
  for(const subset of group(rows,r=>r.region+'|'+r.label).values()){
    for(let i=subset.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1));
      [subset[i],subset[j]]=[subset[j],subset[i]];
    }
    for(const row of subset)fold.set(row.sourceRow,cursor++%5);
  }
  return fold;
}

function run(task:Task){
  const rows=samples.filter(r=>task!=='core30'||CORE_30_SET.has(getCropFamily(r.label)))
    .map(r=>({...r,label:task==='full'?r.label:getCropFamily(r.label)}));
  const {train,test}=stratify(rows,r=>r.label);
  assert.deepEqual({train:train.map(r=>r.sourceRow),test:test.map(r=>r.sourceRow)},assignments[task]);
  const held=evaluate(train,test,task);
  const model=task==='full'?'ensemble':'gaussian';
  const byRegion=Object.fromEntries([...group(held,r=>r.region)].map(([region,rs])=>[region,summary(rs,model)]));
  console.log(task,'holdout',compare(held));
  const fold=folds(rows);
  const cv:Prediction[]=[];
  const foldScores=[];
  for(let k=0;k<5;k++){
    const inside=(r:CropRow)=>fold.get(r.sourceRow)===k;
    const pred=evaluate(rows.filter(r=>!inside(r)),rows.filter(inside),task,k+1);
    cv.push(...pred);
    foldScores.push(compare(pred));
    console.log(task,'fold',k+1,summary(pred,model).top1);
  }
  assert.equal(new Set(cv.map(p=>p.row)).size,rows.length);
  assert.equal(cv.length,rows.length);
  save(task+'-predictions.json.gz',{held,cv});
  save(task+'-class-metrics.csv',csv([['split','model','class','support','correct','predicted','precision','recall','f1'],
    ...[held,cv].flatMap((set,i)=>Object.keys(set[0].rankings).flatMap(name=>scores(set,name).classes.map(c=>
      [i?'five-fold':'holdout',name,c.label,c.support,c.correct,c.predicted,c.precision,c.recall,c.f1])))]));
  return {labels:new Set(rows.map(r=>r.label)).size,train:train.length,test:test.length,byRegion,
    holdout:compare(held),fiveFold:compare(cv),foldScores};
}
const report={version:ML4_MODEL_VERSION,sha256:manifest.sha256,splitHash:digest('datasets/crop-processed/holdouts.json'),
  full:run('full'),grouped:run('grouped'),core30:run('core30')};
save('crop.json',report);
