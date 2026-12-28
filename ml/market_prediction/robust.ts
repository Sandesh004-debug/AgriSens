// One price channel and one contiguous frequency per call. The median anchors
// the level. A bounded recent change captures momentum without extending spikes.
export function robustForecast(series: number[], horizon: number, momentum = 0.15, reversion = 0.04, discount = 1) {
  const recent = series.slice(-26);
  if (recent.length < 2 || recent.some(p => !Number.isFinite(p) || p <= 0)) throw new Error('Expected positive prices');
  const logs = recent.map(p => Math.log(p));
  const last = logs.at(-1)!;
  const median = (a: number[]) => {
    a.sort((a,b) => a-b);
    return (a[Math.floor((a.length-1)/2)] + a[Math.floor(a.length/2)]) / 2;
  };
  const step = logs.slice(1).map((v,i) => Math.abs(v-logs[i]));
  const scale = Math.min(0.35, 1.4826 * median(step));
  const delta = Math.max(-2*scale, Math.min(2*scale, last-logs.at(-2)!));
  const anchor = median(logs.slice(-12));
  return Array.from({length:horizon}, (_,i) => {
    const h = i+1;
    const pull = (1 - Math.exp(-reversion*h)) * (anchor-last);
    // For a lognormal random walk, percentage loss favours a discount
    // proportional to the variance of the return at this horizon.
    const adjustment = momentum*delta + pull - discount*scale**2*h;
    return Math.max(0.01, +(recent.at(-1)! * Math.exp(adjustment)).toFixed(2));
  });
}
