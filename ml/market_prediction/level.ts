// Inverse-price weights give the median that minimizes average absolute
// percentage error for a constant price. Approach it gradually from the
// latest observation, limiting the influence of isolated historical lows.
export function levelForecast(series: number[], horizon: number, halfLife=12) {
  const last=series.at(-1)!;
  const sorted=series.slice(-26).sort((a,b)=>a-b);
  if (!sorted.length || sorted.some(v=>!(v>0 && Number.isFinite(v)))) throw new Error('Expected positive prices');
  const median=sorted[Math.floor(sorted.length/2)];
  const weight=(v:number)=>1/Math.max(v,median/2);
  let remaining=sorted.reduce((s,v)=>s+weight(v),0)/2;
  const center=sorted.find(v=>(remaining-=weight(v))<=0)!;
  return Array.from({length:horizon},(_,i)=>{
    const mix=1-Math.pow(0.5,(i+1)/halfLife);
    return +(last+mix*(center-last)).toFixed(2);
  });
}
