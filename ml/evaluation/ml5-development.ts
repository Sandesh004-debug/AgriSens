// Crop diagnostics use the training portion of the full ML-3 split only.
import { predictGaussianProbabilities, regularizeGaussian, trainPooledGaussianModel } from '../crop_recommendation/crop_recommender';
import { loadCropData, stratify } from '../crop_recommendation/crop_dataset';
import { mean, round, group, rows, save } from './common';
import { levelForecast } from '../market_prediction/level';
import { weeklySegments } from '../market_prediction/calendar';
import type { CommodityPricePoint } from '../../frontend/src/types';

const {train} = stratify(loadCropData().samples,r=>r.label);
const trials = [0,0.25,0.5,0.75,1].map(strength=>({strength,loss:[] as number[],rank:[] as number[]}));
for(let fold=0;fold<5;fold++) {
  const base = trainPooledGaussianModel(train.filter((_,i)=>i%5!==fold));
  const valid = train.filter((_,i)=>i%5===fold);
  for(const t of trials){
    const model=regularizeGaussian(base,t.strength);
    for(const r of valid){
      const p=predictGaussianProbabilities(model,r.features,r.region);
      t.loss.push(-Math.log(Math.max(1e-15,p.get(r.label)??0)));
      t.rank.push([...p].sort((a,b)=>b[1]-a[1]).findIndex(([l])=>l===r.label)+1 || 999);
    }
  }
}
const crop=trials.map(t=>({strength:t.strength,logLoss:+mean(t.loss).toFixed(5),
  top1:round(100*t.rank.filter(x=>x===1).length/train.length),top5:round(100*t.rank.filter(x=>x<=5).length/train.length)}));
console.table(crop);

// Use early rolling windows only. Skip the last four prices in EVERY
// segment, even where the archive segment ends before the cut-off.
const rates = [Infinity,12,6,3,1].map(halfLife=>({halfLife,errors:[] as number[]}));
const all=rows<CommodityPricePoint & {id:string}>('archive-weekly');
for(const series of group(all,r=>r.id).values()){
  for(const seg of weeklySegments(series)){
    for(let i=12;i+8<=seg.length && seg[i+3].date<='2014-04-20';i+=4){
      const prices=seg.slice(0,i).map(p=>p.avgPrice);
      for(const r of rates){
        const pred=levelForecast(prices,4,r.halfLife);
        pred.forEach((v,j)=>r.errors.push(Math.abs(v/seg[i+j].avgPrice-1)));
      }
    }
  }
}
const market=rates.map(r=>({halfLife:Number.isFinite(r.halfLife)?r.halfLife:'last price',n:r.errors.length,mape:round(mean(r.errors)*100)}));
console.table(market);
save('development.json',{crop,market},'ML5');
