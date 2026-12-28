import assert from 'node:assert/strict';
import { check, csv, group, load, mean, round, rows, save } from './common';
import { weeklySegments } from '../market_prediction/calendar';
import { levelForecast } from '../market_prediction/level';
import { runRollingOriginBacktest } from '../market_prediction/forecasting_engine';
import type { CommodityPricePoint } from '../../frontend/src/types';

type Prior = {id:string;product:string;unit:string;segment:string;through:string;primary:boolean;
  dates:string[];actual:number[];selected:string;predictions:Record<string,number[]>};
const ml4=load('market.json');
check('datasets/market-processed/archive-weekly.ndjson',ml4.weeklyHash);
check('datasets/market-processed/evaluation-windows.ndjson',ml4.planHash);
const prior:Prior[]=load('market-tests.json').results;
const byId = group(rows<CommodityPricePoint & {id:string}>('archive-weekly'),p=>p.id);
const last='Last-Observed-Price Baseline';
const reports=prior.map((r,i)=>{
  const seg=weeklySegments(byId.get(r.id)!).find(s=>s[0].date===r.segment)!;
  const train=seg.slice(0,-4);
  assert.equal(train.at(-1)!.date,r.through);
  assert.deepEqual(seg.slice(-4).map(p=>p.date),r.dates);
  assert.deepEqual(seg.slice(-4).map(p=>p.avgPrice),r.actual);
  const bt=runRollingOriginBacktest(seg,4,12,'ML5');
  const selected=bt.selectedMetrics.modelName;
  const pred=selected===bt.levelMetrics?.modelName ? levelForecast(train.map(p=>p.avgPrice),4) : r.predictions[selected];
  // For unchanged candidates require exact agreement with a fresh app backtest.
  const errors=pred.map((v,j)=>v-r.actual[j]);
  const ape=(p:number[])=>p.map((v,j)=>100*Math.abs(v-r.actual[j])/r.actual[j]);
  const ml5=ape(pred);
  assert.equal(round(mean(ml5)),bt.selectedMetrics.mape);
  assert.equal(round(mean(errors.map(Math.abs))),bt.selectedMetrics.mae);
  if(i%50===0) console.log('ML-5 market segment',i+1);
  return {id:r.id,product:r.product,unit:r.unit,segment:r.segment,through:r.through,primary:r.primary,
    dates:r.dates,actual:r.actual,pred,selected,previous:r.selected,validation:bt.candidateMetrics,
    ml5,ml4:ape(r.predictions[r.selected]),last:ape(r.predictions[last]),errors};
});
function summary(rs:typeof reports){
  const err=rs.flatMap(r=>r.errors);
  const pct=(model:'ml4'|'ml5'|'last')=>{
    const all=rs.flatMap(r=>r[model]);
    return {mape:round(mean(all)),horizon:[0,1,2,3].map(j=>round(mean(rs.map(r=>r[model][j])))),
      underTen:rs.filter(r=>mean(r[model])<10).length};
  };
  const diff=rs.map(r=>mean(r.ml5)-mean(r.ml4));
  return {n:rs.length,points:err.length,ml5:pct('ml5'),ml4:pct('ml4'),last:pct('last'),
    wins:diff.filter(x=>x<0).length,losses:diff.filter(x=>x>0).length,
    counts:Object.fromEntries([...group(rs,r=>r.selected)].map(([k,v])=>[k,v.length])),
    errorsByUnit:Object.fromEntries([...group(rs,r=>r.unit)].map(([unit,a])=>{
      const e=a.flatMap(r=>r.errors);
      return [unit,{mae:round(mean(e.map(Math.abs))),rmse:round(Math.sqrt(mean(e.map(x=>x*x))))}];
    }))};
}
const primary=reports.filter(r=>r.primary);
assert.equal(primary.length,ml4.productsTested);
const result={asOf:ml4.asOf,weeklyHash:ml4.weeklyHash,planHash:ml4.planHash,primary:summary(primary),
  all:summary(reports),afterDevelopment:summary(reports.filter(r=>r.through>='2014-04-20')),
  focus:primary.filter(r=>ml4.focus.some((x:Prior)=>x.id===r.id)).map(r=>({
    product:r.product,through:r.through,selected:r.selected,ml4:round(mean(r.ml4)),ml5:round(mean(r.ml5)),last:round(mean(r.last))}))};
assert.equal(result.primary.ml4.mape,ml4.primary[0].mape);
save('market.json',result,'ML5');
save('market-tests.json.gz',reports,'ML5');
save('market-comparison.csv',csv([['id','unit','primary','start','through','test_end','ML4','ML5','ML4_MAPE','ML5_MAPE','last_MAPE'],
 ...reports.map(r=>[r.id,r.unit,String(r.primary),r.segment,r.through,r.dates[3],r.previous,r.selected,round(mean(r.ml4)),round(mean(r.ml5)),round(mean(r.last))])]),'ML5');
console.log(result);
