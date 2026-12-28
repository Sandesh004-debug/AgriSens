import type { CommodityPricePoint } from '../../frontend/src/types';

const DAY = 86400000;
const NEPAL = 345 * 60000;
export const MIN_WEEKS = 20; // 12 initial + 4 selection + 4 independent test weeks

export function offset(date: string, days: number) {
  const time = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    throw new Error('Invalid market date ' + date);
  }
  return new Date(time + days * DAY).toISOString().slice(0, 10);
}

export function weekEnd(date: string) {
  return offset(date, (7 - new Date(date + 'T00:00:00Z').getUTCDay()) % 7);
}

export function lastClosedSunday(today: string) {
  return offset(weekEnd(today), -7);
}

export function knownByClose(date: string, timestamp?: string) {
  return !timestamp || Date.parse(timestamp) < Date.parse(offset(weekEnd(date), 1) + 'T00:00:00Z') - NEPAL;
}

export function unitKey(value: string) {
  const token = value.toLowerCase().trim().replace(/\s+/g, ' ');
  if (['kg', 'kilogram', 'per kg'].includes(token)) return 'KG';
  if (['doz', 'dozen', 'per dozen'].includes(token)) return 'Dozen';
  if (['1 pc', 'pc', 'piece', 'per piece'].includes(token)) return 'Piece';
  return value.trim();
}

export function sameSeries(a: CommodityPricePoint, b: CommodityPricePoint) {
  return a.sourceId === b.sourceId && a.marketLocation === b.marketLocation &&
    a.product === b.product && unitKey(a.unit ?? '') === unitKey(b.unit ?? '');
}

// Each week is frozen at its own close. Late revisions remain visible in the daily ledger.
export function closedWeeks(points: CommodityPricePoint[], today: string) {
  const days = new Map<string, CommodityPricePoint>();
  for (const p of points) {
    if (p.sourceId === 'wfp-hdx-nepal-food-prices' || p.frequency === 'monthly') throw new Error('Retail series cannot enter weekly forecasts.');
    if (weekEnd(p.date) >= today || !knownByClose(p.date, p.collectedAt)) continue;
    if (p.sourceType === 'official_live' && !p.collectedAt) continue;
    if (points[0] && !sameSeries(points[0], p)) throw new Error('Separate market series before aggregation.');
    const prior = days.get(p.date);
    if (!prior || Date.parse(p.collectedAt ?? '') >= Date.parse(prior.collectedAt ?? '')) days.set(p.date, p);
  }
  const weeks = new Map<string, CommodityPricePoint[]>();
  for (const p of days.values()) {
    const key = weekEnd(p.date);
    const group = weeks.get(key) ?? [];
    group.push(p);
    weeks.set(key, group);
  }
  return [...weeks].sort(([a], [b]) => a.localeCompare(b)).map(([date, group]) => ({
    ...group[0], date, frequency: 'weekly' as const,
    minPrice: Math.min(...group.map(p => p.minPrice)), maxPrice: Math.max(...group.map(p => p.maxPrice)),
    avgPrice: Number((group.reduce((s, p) => s + p.avgPrice, 0) / group.length).toFixed(2)),
    observationCount: group.length,
    collectedAt: group.map(p => p.collectedAt).filter(Boolean).sort().at(-1),
    observationIds: group.flatMap(p => p.observationIds ?? []),
  }));
}

export function weeklySegments(history: CommodityPricePoint[]) {
  const groups: CommodityPricePoint[][] = [];
  for (const p of history) {
    if (offset(p.date, 0) !== p.date || (p.frequency === 'weekly' && weekEnd(p.date) !== p.date) ||
        p.frequency === 'monthly' || p.frequency === 'daily' || p.sourceId === 'wfp-hdx-nepal-food-prices' ||
        !knownByClose(p.date, p.collectedAt) || (p.sourceType === 'official_live' && !p.collectedAt) ||
        !Number.isFinite(p.avgPrice) || p.avgPrice <= 0) throw new Error('Invalid weekly input or unavailable observation.');
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (last && (!sameSeries(last, p) || last.date >= p.date)) throw new Error('Expected a single ordered weekly series.');
    if (group && last && offset(last.date, 7) === p.date) group.push(p);
    else groups.push([p]);
  }
  return groups;
}

export function forecastPlan(history: CommodityPricePoint[], horizon = 4, minimum = 12) {
  const annual = history.length >= 52 + 2 * horizon;
  return { ...evaluationPlan(history, horizon, Math.max(annual ? 52 : 12, minimum)), annual };
}

export function evaluationPlan(history: CommodityPricePoint[], horizon = 4, minimum = 12) {
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 52 || !Number.isInteger(minimum) || minimum < 1)
    throw new Error('Invalid evaluation parameters.');
  const test = history.length - horizon;
  const last = test - horizon;
  const validation: number[] = [];
  if (weeklySegments(history).length !== 1 || last < minimum) return { validation, test: -1 };
  const step = Math.max(horizon, Math.floor((last - minimum) / 6));
  for (let origin = last; origin >= minimum; origin -= step) validation.unshift(origin);
  return { validation, test };
}

// A feature row is available after week t closes. Targets are separate and require complete future weeks.
export function featureRows(history: CommodityPricePoint[]) {
  return weeklySegments(history).flatMap(group => group.map((p, i) => {
    const lag = (n: number) => group[i - n]?.avgPrice ?? null;
    const mean = (n: number) => i < n ? null : group.slice(i - n, i).reduce((s, v) => s + v.avgPrice, 0) / n;
    return {
      date: p.date, price: p.avgPrice, lag1: lag(1), lag4: lag(4), lag52: lag(52),
      prior4Mean: mean(4), prior12Mean: mean(12),
      targets: i + 4 < group.length ? group.slice(i + 1, i + 5).map(t => t.avgPrice) : null,
    };
  }));
}
