import { check, data, group, load, mean, round, rows } from './common';
import { weeklySegments } from '../market_prediction/calendar';
import { robustForecast } from '../market_prediction/robust';
import type { CommodityPricePoint } from '../../frontend/src/types';
import assert from 'node:assert/strict';

import { retailRows, originalRetailPath } from '../../backend/services/retail_prices';

check('datasets/market-processed/archive-weekly.ndjson',load('market.json','ML5').weeklyHash);
const windows: {past:number[],future:number[]}[]=[];
for(const series of group(rows<CommodityPricePoint & {id:string}>('archive-weekly'),r=>r.id).values()){
  for(const seg of weeklySegments(series)){
    for(let i=12;i+8<=seg.length && seg[i+3].date<='2014-04-20';i+=4){
      windows.push({past:seg.slice(0,i).map(p=>p.avgPrice),future:seg.slice(i,i+4).map(p=>p.avgPrice)});
    }
  }
}
assert.equal(windows.length*4,1496);
const trials=[];
for(const m of [0,0.15,0.3]) for(const r of [0,0.04,0.08,0.12]) for(const d of [0,0.5,1,1.5]){
  const errors=windows.flatMap(({past,future})=>robustForecast(past,4,m,r,d).map((p,i)=>Math.abs(p/future[i]-1)));
  trials.push({m,r,d,mape:round(100*mean(errors))});
}
console.table(trials.sort((a,b)=>a.mape-b.mape).slice(0,8));

const best=trials[0];
assert.deepEqual([best.m,best.r,best.d],[0.15,0.04,1]);

// Separate transfer test at monthly frequency. Never substitute WFP retail
// for weekly wholesale, interpolate gaps or use later releases as features.
check('datasets/wfp_food_prices_npl.csv',data('market-processed/manifest.json').sha256['wfp_food_prices_npl.csv']);
const retail = retailRows(originalRetailPath);
const errors:number[]=[];
const naive:number[]=[];
const markets=new Set<string>();
for(const series of group(retail,p=>p.seriesId).values()){
  let past:number[]=[];
  let monthIndex=-1;
  for(const quote of series.sort((a,b)=>a.month.localeCompare(b.month))){
    const [year,month]=quote.month.split('-').map(Number);
    if (year*12+month!==monthIndex+1) past=[];
    monthIndex=year*12+month;
    if (quote.month>='2022-01' && quote.month<='2026-11' && past.length>=12){
      const pred=robustForecast(past,1)[0];
      errors.push(100*Math.abs(pred/quote.price-1));
      naive.push(100*Math.abs(past.at(-1)!/quote.price-1));
      markets.add(quote.marketId);
    }
    past.push(quote.price);
  }
}
console.log('WFP Nepal, separate one-month retail check', {rows:retail.length,markets:markets.size,
  targets:errors.length,robustMAPE:round(mean(errors)),lastMAPE:round(mean(naive))});
