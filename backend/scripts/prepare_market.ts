// Offline, deterministic transformations. No network requests or model calls.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { marketService } from '../services/market_service';
import { activeRetailPath, retailRows } from '../services/retail_prices';
import { getNepalTodayIso, KALIMATI_SOURCE_ID, WFP_HDX_SOURCE_ID } from '../services/market_sources';
import { marketView, wholesaleSeries } from '../services/market_series';
import { featureRows, forecastPlan, lastClosedSunday, MIN_WEEKS, offset, weeklySegments } from '../../ml/market_prediction/calendar';
import type { CommodityPricePoint, ImmutableMarketObservation } from '../../frontend/src/types';

const data = path.resolve(import.meta.dirname, '../../datasets');
const output = path.join(data, 'market-processed');
const asOf = Date.now();
const today = getNepalTodayIso(asOf);
const lastClosed = lastClosedSunday(today);
const inputs = marketService.getMarketInputs();
const retailFile = activeRetailPath();
const retail = retailRows(retailFile);
const ledger: ImmutableMarketObservation[] = fs.readFileSync(path.join(data, 'market_observations_log.ndjson'), 'utf8')
  .split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
const archiveWeeks: object[] = [];
const features: object[] = [];
const targets: object[] = [];
const splits: object[] = [];
const gaps: object[] = [];

function prepare(id: string, weeks: CommodityPricePoint[]) {
  const segments = weeklySegments(weeks);
  for (const [index, group] of segments.entries()) {
    const prev = segments[index-1]?.at(-1);
    if (prev) gaps.push({ id, previousWeek: prev.date, followingWeek: group[0].date,
      missingWeeks: (Date.parse(group[0].date) - Date.parse(prev.date)) / 604800000 - 1 });
    const plan = forecastPlan(group);
    const window = (origin: number) => ({ historyThrough: group[origin-1].date,
      latestCompleteLabelOrigin: group[origin-5].date,
      firstTarget: group[origin].date, lastTarget: group[origin+3].date });
    const segment = group[0].date;
    splits.push({ id, segment, end: group.at(-1)!.date, weeks: group.length,
      validation: plan.validation.map(window), test: plan.test < 0 ? null : window(plan.test),
      annualCandidate: plan.annual });
    for (const { targets: values, ...row } of featureRows(group)) {
      features.push({ id, segment, ...row });
      if (values) targets.push({ id, segment, date: row.date, targetThrough: offset(row.date, 28), values });
    }
  }
}

const dictionary = inputs.archive.map(({id, history}) => {
  const { weekly } = marketView(history, [], asOf);
  for (const p of weekly) archiveWeeks.push({ id: 'archive/' + id, ...p });
  prepare('archive/' + id, weekly);
  return { id: 'archive/' + id, commodityId: id, product: history[0].product, unit: history[0].unit, sourceId: history[0].sourceId,
    dailyRows: history.reduce((s,p) => s + (p.observationCount ?? 0), 0), weeks: weekly.length };
});

const wholesale = wholesaleSeries(inputs.wholesale, asOf);
const daily: object[] = [];
const closed: object[] = [];
for (const group of wholesale) {
  const id = 'kalimati/' + JSON.stringify([group.commodityId, group.latest.product, group.latest.unit]);
  const identified = group.identified;
  for (const p of group.daily) daily.push({ id, identified, ...p });
  for (const p of group.weekly) closed.push({ id, identified, ...p });
  if (identified) prepare(id, group.weekly);
}

// Retain every legacy observation and link successive versions, even when the
// original importer did not flag a revision. Never infer actual publication times.
const previous = new Map<string, string>();
const lineage = ledger.map((row, i) => {
  // Old WFP labels embed changing market counts. Track conflicts by the
  // original aggregate slot without treating either average as a market price.
  const market = row.sourceId === WFP_HDX_SOURCE_ID ? 'legacy-aggregate' : row.marketLocation;
  const key = JSON.stringify([row.sourceId, row.commodityId, market, row.unit, row.publicationDate]);
  const prior = previous.get(key);
  previous.set(key, row.observationId);
  return { sourceRow: i + 1, observationId: row.observationId, source: row.sourceId,
    commodityId: row.commodityId, originalMarket: row.marketLocation, unit: row.unit,
    publicationDate: row.publicationDate, collectedAt: row.collectedAt, previousInFile: prior ?? null,
    markedRevision: row.isRevision, originalRevisionOf: row.revisionOf ?? null };
});
const files = ['Nepal_Market_Price_Prediction.csv', 'market_store.json', 'market_observations_log.ndjson',
  'wfp_food_prices_npl.csv', 'market-runtime/kalimati.ndjson', 'market-runtime/wfp-retail.csv']
  .filter(f => fs.existsSync(path.join(data, f)));
const manifest = {
  asOf: new Date(asOf).toISOString(), lastClosedSundayNPT: lastClosed, minimumConsecutiveWeeks: MIN_WEEKS,
  sha256: Object.fromEntries(files.map(f => [f, createHash('sha256').update(fs.readFileSync(path.join(data,f))).digest('hex')])),
  archive: { source: 'Nepal_Market_Price_Prediction.csv', use: 'Retrospective only. Origin, price channel and collection timestamps unverified.',
    inputColumns: ['t','Date','Unit','Minimum','Maximum','Average'], products: dictionary.length,
    rows: dictionary.reduce((n,r) => n + r.dailyRows, 0), weeks: archiveWeeks.length, gaps: gaps.length },
  retail: { source: path.relative(data,retailFile), rows: retail.length, markets: new Set(retail.map(r=>r.marketId)).size,
    products: new Set(retail.map(r=>r.productId)).size, use: 'WFP monthly retail reference only. Source dates are month labels.' },
  legacy: { rows: ledger.length, excludedWfpAggregates: ledger.filter(r=>r.sourceId === WFP_HDX_SOURCE_ID).length,
    kalimati: ledger.filter(r=>r.sourceId === KALIMATI_SOURCE_ID).length,
    unmarkedRepeatedSlots: lineage.filter(r => r.previousInFile && !r.markedRevision).length,
    use: 'Preserved for audit. Mixed store excluded. Legacy Kalimati product aliases are quote-only. Duplicate local cabbage alias suppressed.' },
  wholesale: { daily: daily.length, closedWeeks: closed.length,
    eligibleLiveSeries: wholesale.filter(g=>g.identified && g.latest.date >= offset(today, -7) && g.weekly.at(-1)?.date === lastClosed &&
      (weeklySegments(g.weekly).at(-1)?.length ?? 0) >= MIN_WEEKS).length },
  features: features.length, completeTargets: targets.length,
  protocol: 'Monday to Sunday NPT. Freeze each live week at close. Mean of observed daily averages. Never fill gaps. For each origin use labels ending by historyThrough. Select on validation only. Reserve the last four weeks for testing.',
};
fs.mkdirSync(output, { recursive: true });
function publish(name: string, content: string) {
  const destination = path.join(output, name);
  const temporary = destination + '.' + process.pid + '.tmp';
  fs.writeFileSync(temporary, content, { flag: 'wx' });
  fs.renameSync(temporary, destination);
}
for (const [name, rows] of Object.entries({
  'archive-weekly': archiveWeeks, 'wfp-retail-monthly': retail, 'kalimati-wholesale-daily': daily,
  'kalimati-wholesale-closed-weeks': closed, 'weekly-features': features, 'four-week-targets': targets,
  'evaluation-windows': splits, 'calendar-gaps': gaps, 'legacy-lineage': lineage, 'archive-products': dictionary,
})) publish(name + '.ndjson', rows.map(row=>JSON.stringify(row) + '\n').join(''));
publish('manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(manifest);
