import type { ForecastAvailability, CommodityPricePoint, ImmutableMarketObservation } from '../../frontend/src/types';
import { offset, closedWeeks, lastClosedSunday, unitKey, weekEnd, weeklySegments, MIN_WEEKS } from '../../ml/market_prediction/calendar';
import { getNepalTodayIso, isValidIsoDate, KALIMATI_SOURCE_ID, KALIMATI_MARKET_LOCATION, normalizeCommodityKey } from './market_sources';

// The old importer discarded the matched variety. Preserve its quotes separately
// and never silently join them to a newly identified product.
export function wholesaleSeries(records: ImmutableMarketObservation[], nowMs: number) {
  const today = getNepalTodayIso(nowMs);
  const groups = new Map<string, {commodityId: string; versions: CommodityPricePoint[]}>();
  for (const r of records) {
    // Legacy import matched the same Local quote to both Cabbage and Cabbage(Local).
    if (!r.rawProduct && r.commodityId === 'cabbage' && normalizeCommodityKey(r.commodityName) === 'cabbagelocal') continue;
    const collected = Date.parse(r.collectedAt);
    if (r.sourceId !== KALIMATI_SOURCE_ID || r.marketLocation !== KALIMATI_MARKET_LOCATION ||
        !isValidIsoDate(r.publicationDate) || !r.unit?.trim() ||
        ![r.minPrice,r.avgPrice,r.maxPrice].every(Number.isFinite) ||
        !Number.isFinite(collected) || collected > nowMs || r.publicationDate > today ||
        r.publicationDate > getNepalTodayIso(collected) || !(0 < r.minPrice && r.minPrice <= r.avgPrice && r.avgPrice <= r.maxPrice)) continue;
    const unit = unitKey(r.unit);
    const product = r.rawProduct ?? 'legacy-' + r.commodityId;
    const key = JSON.stringify([r.commodityId, product, unit]);
    const group = groups.get(key) ?? { commodityId: r.commodityId, versions: [] };
    group.versions.push({
      date: r.publicationDate, minPrice: r.minPrice, maxPrice: r.maxPrice, avgPrice: r.avgPrice,
      sourceId: r.sourceId, sourceName: r.sourceName, sourceType: 'official_live', sourceUrl: r.sourceUrl,
      product, marketLocation: r.marketLocation, unit, collectedAt: r.collectedAt, frequency: 'daily',
      observationIds: [r.observationId], isRevision: r.isRevision,
    });
    groups.set(key, group);
  }
  return [...groups.values()].map(({commodityId, versions}) => {
    const byDate = new Map<string, CommodityPricePoint>();
    for (const p of versions) {
      const prior = byDate.get(p.date);
      if (!prior || Date.parse(p.collectedAt!) >= Date.parse(prior.collectedAt!)) byDate.set(p.date, p);
    }
    const daily = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    const weekly = closedWeeks(versions, today);
    const identified = !daily[0].product?.startsWith('legacy-');
    return { commodityId, daily, weekly, identified, latest: daily.at(-1)! };
  }).sort((a, b) => b.latest.date.localeCompare(a.latest.date) ||
    Date.parse(b.latest.collectedAt!) - Date.parse(a.latest.collectedAt!));
}

export function marketView(archive: CommodityPricePoint[], records: ImmutableMarketObservation[], nowMs: number) {
  const today = getNepalTodayIso(nowMs);
  const lastClosed = lastClosedSunday(today);
  const live = wholesaleSeries(records, nowMs)[0];
  const historical = archive.filter(p => weekEnd(p.date) <= lastClosed);
  const archiveWeeks = historical.map(p => ({ ...p, date: weekEnd(p.date) }));
  const weekly = live ? (live.identified ? live.weekly : []) : archiveWeeks;
  const display = live?.daily ?? archiveWeeks;
  const latest = display.at(-1);
  const tail = weeklySegments(weekly).at(-1) ?? [];
  const current = !!live && tail.at(-1)?.date === lastClosed && live.latest.date >= offset(today, -7);
  const availability: ForecastAvailability = live
    ? current && tail.length >= MIN_WEEKS ? 'available_live' : 'insufficient_recent_data'
    : tail.length >= MIN_WEEKS ? 'historical_only' : 'insufficient_history';
  return { weekly, display, latest, tail, current, availability, live: !!live, lastClosed };
}

