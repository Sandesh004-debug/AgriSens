import fs from 'node:fs';
import path from 'node:path';
import { readDatasetCsv } from '../../ml/csv_dataset';
import { offset, unitKey } from '../../ml/market_prediction/calendar';
import { getNepalTodayIso, WFP_HDX_SOURCE_ID } from './market_sources';

const data = path.resolve(import.meta.dirname, '../../datasets');
export const originalRetailPath = path.join(data, 'wfp_food_prices_npl.csv');
export const runtimeRetailPath = path.join(data, 'market-runtime', 'wfp-retail.csv');
export function activeRetailPath() {
  return fs.existsSync(runtimeRetailPath) ? runtimeRetailPath : originalRetailPath;
}

// One explicit WFP product and unit per market-month. Reject conflicting batches
// before publishing them. A source date is a monthly label, not a collection time.
export function retailRows(file = activeRetailPath()) {
  const seen = new Set<string>();
  const rows = readDatasetCsv(file);
  if (!rows.length) throw new Error('Empty WFP dataset');
  return rows.map((r, i) => {
    const date = offset(r.date, 0);
    const price = Number(r.price);
    const unit = unitKey(r.unit);
    const seriesId = JSON.stringify([r.market_id, r.commodity_id, unit]);
    const month = date.slice(0, 7);
    const key = seriesId + month;
    if (r.pricetype !== 'Retail' || r.priceflag !== 'actual' || r.currency !== 'NPR' ||
        !r.market_id?.trim() || !r.commodity_id?.trim() || !r.market?.trim() || !r.commodity?.trim() ||
        !unit || !Number.isFinite(price) || price <= 0 || seen.has(key)) {
      throw new Error('Invalid or duplicate WFP retail observation at row ' + (i + 2));
    }
    seen.add(key);
    return { seriesId, sourceId: WFP_HDX_SOURCE_ID, sourceRow: i + 2, month, date,
      marketId: r.market_id, market: r.market, district: r.admin2, province: r.admin1,
      productId: r.commodity_id, product: r.commodity, unit, price, currency: 'NPR',
      priceType: 'Retail', frequency: 'monthly' };
  });
}

export function latestRetail(rows: ReturnType<typeof retailRows>, today = getNepalTodayIso()) {
  const latest = new Map<string, typeof rows[number]>();
  for (const row of rows) {
    if (row.month >= today.slice(0, 7)) continue;
    const old = latest.get(row.seriesId);
    if (!old || old.date < row.date) latest.set(row.seriesId, row);
  }
  return [...latest.values()].sort((a,b) => a.product.localeCompare(b.product) || a.market.localeCompare(b.market));
}

let cache: { key: string; quotes: ReturnType<typeof latestRetail> } | undefined;
export function retailOverview() {
  const file = activeRetailPath();
  const today = getNepalTodayIso();
  const key = [file, fs.statSync(file).mtimeMs, today.slice(0, 7)].join('|');
  if (cache?.key !== key) cache = { key, quotes: latestRetail(retailRows(file), today) };
  return cache.quotes;
}
