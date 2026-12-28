import assert from 'node:assert/strict';
import { check, data, group, load, mean, round, save, csv } from './common';
import { loadCropData, type CropRow } from '../crop_recommendation/crop_dataset';
import { fitML5Ranker as fitCropRanker, rankCrops, ML5_MODEL_VERSION as MODEL_VERSION } from '../crop_recommendation/crop_recommender';
import { CROP_FEATURES, CROP_SCHEMA } from '../../frontend/src/data/crop_contract';

const baseline=load('crop.json');
check('datasets/'+data('crop-processed/manifest.json').source,baseline.sha256);
check('datasets/crop-processed/holdouts.json',baseline.splitHash);
const prior=load('full-predictions.json.gz');
const rows=loadCropData().samples;
const byRow=new Map(rows.map(r=>[r.sourceRow,r]));
const split=data('crop-processed/holdouts.json').full;
type Prior={row:number;fold:number;actual:string;rankings:{ensemble:string[]}};
function run(train:CropRow[],test:Prior[],fold:number){
  const ids=new Set(train.map(x=>x.sourceRow));
  assert.equal(ids.size+test.length,rows.length);
  const model=fitCropRanker(train);
  const rank=(m:typeof model,r:CropRow)=>rankCrops(m,r.features,r.region).slice(0,5).map(x=>x.label);
  const predictions=test.map(x=>{
    const r=byRow.get(x.row)!;
    assert.equal(x.actual,r.label);
    assert.ok(!ids.has(x.row));
    return {row:x.row,region:r.region,actual:r.label,fold,ml4:x.rankings.ensemble,ml5:rank(model,r)};
  });
  if(!fold){
    save('full-fit.json.gz',{version:MODEL_VERSION,schema:CROP_SCHEMA,order:CROP_FEATURES.map(f=>f.key),source:baseline.sha256,
      train:[...ids],model},'ML5');
    const saved=load('full-fit.json.gz','ML5');
    predictions.forEach(p=>assert.deepEqual(rank(saved.model,byRow.get(p.row)!),p.ml5));
  }
  return predictions;
}
assert.deepEqual(prior.held.map((x:Prior)=>x.row),split.test);
const held=run(split.train.map((i:number)=>byRow.get(i)!),prior.held,0);
const cv=Array.from({length:5},(_,i)=>{
  const test=prior.cv.filter((x:Prior)=>x.fold===i+1);
  const ids=new Set(test.map((x:Prior)=>x.row));
  return run(rows.filter(r=>!ids.has(r.sourceRow)),test,i+1);
}).flat();
assert.equal(new Set(cv.map(r=>r.row)).size,rows.length);
assert.equal(cv.length,rows.length);
function comparison(ps:typeof held){
  const metric=(key:'ml4'|'ml5')=>{
    const correct=(n:number)=>ps.filter(r=>r[key].slice(0,n).includes(r.actual)).length;
    const f1=[...group(ps,r=>r.actual)].map(([label,rs])=>{
      const tp=rs.filter(r=>r[key][0]===label).length;
      return 2*tp/(rs.length+ps.filter(r=>r[key][0]===label).length);
    });
    const pct=(n:number)=>round(100*correct(n)/ps.length);
    return {correct:correct(1),top1:pct(1),top3:pct(3),top5:pct(5),macroF1:round(100*mean(f1))};
  };
  return {n:ps.length,ml4:metric('ml4'),ml5:metric('ml5'),
    wins:ps.filter(p=>p.ml5[0]===p.actual&&p.ml4[0]!==p.actual).length,
    losses:ps.filter(p=>p.ml4[0]===p.actual&&p.ml5[0]!==p.actual).length};
}
const result={version:MODEL_VERSION,sha256:baseline.sha256,splitHash:baseline.splitHash,holdout:comparison(held),fiveFold:comparison(cv),
  regions:Object.fromEntries([...group(held,r=>r.region)].map(([region,a])=>[region,comparison(a)])),
  folds:[1,2,3,4,5].map(f=>comparison(cv.filter(r=>r.fold===f)))};
assert.equal(result.holdout.ml4.top1,baseline.full.holdout.ensemble.top1);
assert.equal(result.fiveFold.ml4.top1,baseline.full.fiveFold.ensemble.top1);
save('crop.json',result,'ML5');
save('full-predictions.json.gz',{held,cv},'ML5');
save('crop-comparison.csv',csv([['crop','n','ML4_correct','ML5_correct','ML4_top5','ML5_top5'],
 ...[...group(cv,r=>r.actual)].map(([label,rs])=>{
   const m=comparison(rs);return [label,m.n,m.ml4.correct,m.ml5.correct,m.ml4.top5,m.ml5.top5];
 })]),'ML5');
console.log(JSON.stringify(result));
