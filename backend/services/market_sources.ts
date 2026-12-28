import { unitKey } from '../../ml/market_prediction/calendar';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ImmutableMarketObservation, MarketSourceRecord } from '../../frontend/src/types';

export const KALIMATI_SOURCE_ID = 'kalimati-official-api';
export const KALIMATI_API_URL = 'https://kalimatimarket.gov.np/api/daily-prices/en';
export const KALIMATI_PORTAL_URL = 'https://kalimatimarket.gov.np/';
export const KALIMATI_SOURCE_NAME =
  'Kalimati Fruits and Vegetable Market Development Board (Official Wholesale)';
export const KALIMATI_MARKET_LOCATION = 'Kalimati Wholesale Market, Kathmandu';

export const HISTORICAL_DATASET_SOURCE_ID = 'nepal-historical-dataset-2013-2021';
export const HISTORICAL_DATASET_SOURCE_NAME =
  'Nepal Market Price Prediction dataset (daily observations, 2013-2021)';
export const HISTORICAL_DATASET_MARKET_LOCATION = 'Nepal historical dataset (market unverified)';

export const WFP_HDX_SOURCE_ID = 'wfp-hdx-nepal-food-prices';
export const WFP_HDX_CSV_URL =
  'https://data.humdata.org/dataset/0e8b1b84-8e55-4aec-bc45-0c7d2c92d32e/resource/10bae3d7-82bf-4caf-a216-5fb4a8ff6e43/download/wfp_food_prices_npl.csv';
export const WFP_HDX_SOURCE_NAME = 'WFP Nepal Food Prices (HDX / NeKSAP)';

export const DEFAULT_OFFICIAL_SOURCES: MarketSourceRecord[] = [
  {
    id: KALIMATI_SOURCE_ID,
    name: KALIMATI_SOURCE_NAME,
    shortName: 'Kalimati Board',
    organization: 'Kalimati Fruits and Vegetable Market Development Board (KFVMDB)',
    url: KALIMATI_API_URL,
    type: 'official_api',
    priority: 1,
    status: 'active',
    notes:
      'Primary live wholesale price feed for Kathmandu (vegetables, fruits, spices, and fish). Grain staples such as rice, maize, and wheat are not published in this feed.',
  },
  {
    id: WFP_HDX_SOURCE_ID,
    name: WFP_HDX_SOURCE_NAME,
    shortName: 'WFP / HDX Nepal',
    organization: 'World Food Programme (WFP) / NeKSAP via Humanitarian Data Exchange',
    url: WFP_HDX_CSV_URL,
    type: 'verified_historical_dataset',
    priority: 2,
    status: 'active',
    notes:
      'Monthly retail prices by product and market. Kept separate from wholesale forecasting.',
  },
  {
    id: 'doa-ampis-portal',
    name: 'Department of Agriculture — AMPIS (Agriculture Market Price Information System)',
    shortName: 'DoA AMPIS',
    organization: 'Department of Agriculture (DoA), Government of Nepal',
    url: 'https://ampis.gov.np',
    type: 'official_portal',
    priority: 3,
    status: 'reference_only',
    notes:
      'Official multi-market federal agricultural price portal. No public documented REST API is exposed; referenced for transparency and cross-verification rather than falsely polled.',
  },
  {
    id: 'moald-portal',
    name: 'Ministry of Agriculture and Livestock Development (MoALD)',
    shortName: 'MoALD Nepal',
    organization: 'Ministry of Agriculture and Livestock Development, Government of Nepal',
    url: 'https://moald.gov.np',
    type: 'official_portal',
    priority: 4,
    status: 'reference_only',
    notes:
      'Official ministry portal publishing national statistical bulletins and crop price reports. No automated public JSON API is available.',
  },
  {
    id: HISTORICAL_DATASET_SOURCE_ID,
    name: HISTORICAL_DATASET_SOURCE_NAME,
    shortName: 'Historical CSV (2013–2021)',
    organization: 'AgriSense supplied Nepal Market Price dataset (181,176 daily rows)',
    url: 'datasets/Nepal_Market_Price_Prediction.csv',
    type: 'verified_historical_dataset',
    priority: 5,
    status: 'active',
    notes:
      'Used strictly for historical trend analysis and walk-forward backtesting. Always flagged as historical (ending 2021) — never presented as live prices.',
  },
];

export interface RawOfficialPriceItem {
  commodityname?: unknown;
  commodityunit?: unknown;
  minprice?: unknown;
  maxprice?: unknown;
  avgprice?: unknown;
}

export interface ValidatedQuote {
  commodityName: string;
  unit: string;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  publicationDate: string;
}

/**
 * Returns today's date in Nepal Standard Time (UTC+5:45) as YYYY-MM-DD.
 */
export function getNepalTodayIso(nowMs = Date.now()): string {
  const nptOffsetMs = (5 * 60 + 45) * 60 * 1000;
  return new Date(nowMs + nptOffsetMs).toISOString().slice(0, 10);
}

/**
 * Strict calendar YYYY-MM-DD validation.
 */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Returns signed calendar day difference: (laterDate - earlierDate).
 * Positive when laterDate is after earlierDate; negative when laterDate is in the past.
 */
export function signedDayDifference(earlierDate: string, laterDate: string): number | null {
  if (!isValidIsoDate(earlierDate) || !isValidIsoDate(laterDate)) return null;
  const start = Date.parse(`${earlierDate}T00:00:00.000Z`);
  const end = Date.parse(`${laterDate}T00:00:00.000Z`);
  return Math.round((end - start) / 86_400_000);
}

/**
 * Rejects future publication dates (beyond today in Nepal time).
 */
export function validatePublicationDate(value: unknown, nowMs = Date.now()): {
  ok: true;
  date: string;
} | {
  ok: false;
  reason: string;
} {
  if (!isValidIsoDate(value)) {
    return { ok: false, reason: `Missing or invalid publication date: ${String(value)}` };
  }
  const todayNpt = getNepalTodayIso(nowMs);
  const futureDiff = signedDayDifference(todayNpt, value);
  if (futureDiff !== null && futureDiff > 0) {
    return { ok: false, reason: `Publication date ${value} is in the future (today NPT: ${todayNpt}).` };
  }
  return { ok: true, date: value };
}

/**
 * Strictly validates a single price item from Kalimati or another official Nepalese API.
 * Never fabricates or coerces missing prices into estimates.
 */
export function validateOfficialQuote(
  item: RawOfficialPriceItem,
  publicationDate: string,
): { ok: true; quote: ValidatedQuote } | { ok: false; reason: string } {
  if (!isValidIsoDate(publicationDate)) {
    return { ok: false, reason: `Invalid publication date: ${publicationDate}` };
  }
  const commodityName = typeof item.commodityname === 'string' ? item.commodityname.trim() : '';
  const unitRaw = typeof item.commodityunit === 'string' ? item.commodityunit.trim() : '';
  if (!commodityName) {
    return { ok: false, reason: 'Missing commodity name.' };
  }
  if (!unitRaw) {
    return { ok: false, reason: `Missing unit for "${commodityName}".` };
  }

  const minPrice = Number(item.minprice);
  const maxPrice = Number(item.maxprice);
  const avgPrice = Number(item.avgprice);

  if (
    !Number.isFinite(minPrice) ||
    !Number.isFinite(maxPrice) ||
    !Number.isFinite(avgPrice)
  ) {
    return { ok: false, reason: `Non-numeric price for "${commodityName}".` };
  }
  if (minPrice <= 0 || maxPrice <= 0 || avgPrice <= 0) {
    return { ok: false, reason: `Non-positive price for "${commodityName}".` };
  }
  if (maxPrice < minPrice) {
    return { ok: false, reason: `maxPrice (${maxPrice}) < minPrice (${minPrice}) for "${commodityName}".` };
  }
  if (avgPrice < minPrice || avgPrice > maxPrice) {
    return {
      ok: false,
      reason: `avgPrice (${avgPrice}) outside [${minPrice}, ${maxPrice}] for "${commodityName}".`,
    };
  }

  const unit = unitKey(unitRaw);
  return {
    ok: true,
    quote: {
      commodityName,
      unit,
      minPrice: Number(minPrice.toFixed(2)),
      maxPrice: Number(maxPrice.toFixed(2)),
      avgPrice: Number(avgPrice.toFixed(2)),
      publicationDate,
    },
  };
}

/**
 * Deterministic ID for an observation so identical records are idempotent
 * while changed prices for the same date are preserved as distinct revisions.
 */
export function buildObservationId(input: {
  rawProduct?: string;
  commodityId: string;
  marketLocation: string;
  publicationDate: string;
  sourceId: string;
  unit: string;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
}): string {
  const payload = [
    ...(input.rawProduct ? [normalizeCommodityKey(input.rawProduct)] : []),
    input.commodityId.toLowerCase(),
    input.marketLocation.toLowerCase().trim(),
    input.publicationDate,
    input.sourceId,
    input.unit.toLowerCase().trim(),
    input.minPrice.toFixed(2),
    input.maxPrice.toFixed(2),
    input.avgPrice.toFixed(2),
  ].join('|');
  const hash = crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
  return `obs_${input.publicationDate}_${hash}`;
}

export function normalizeCommodityKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Append-only immutable observation ledger (NDJSON / JSON Lines).
 * Records are never overwritten or deleted; revisions are appended with `isRevision: true`.
 */
export class MarketObservationLedger {
  private readonly filePath: string;
  private readonly sourceFilter?: string;
  private records: ImmutableMarketObservation[] = [];
  private idSet = new Set<string>();
  private latestByCommodityDateSource = new Map<string, ImmutableMarketObservation>();

  constructor(filePath: string, original?: string, sourceFilter?: string) {
    this.filePath = filePath;
    this.sourceFilter = sourceFilter;
    if (original) this.load(original);
    this.load(filePath);
  }

  private slotKey(r: Pick<ImmutableMarketObservation, 'commodityId' | 'publicationDate' | 'sourceId' | 'marketLocation' | 'unit' | 'rawProduct'>): string {
    return JSON.stringify([r.commodityId, r.publicationDate, r.sourceId, r.marketLocation.toLowerCase(),
      unitKey(r.unit), normalizeCommodityKey(r.rawProduct ?? '')]);
  }

  private load(inputPath: string) {
    try {
      if (!fs.existsSync(inputPath)) return;
      const raw = fs.readFileSync(inputPath, 'utf-8');
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as ImmutableMarketObservation;
          if (!parsed?.observationId || !parsed?.commodityId || !isValidIsoDate(parsed.publicationDate)) {
            continue;
          }
          if (this.sourceFilter && parsed.sourceId !== this.sourceFilter) continue;
          if (!Number.isFinite(Date.parse(parsed.collectedAt)) || this.idSet.has(parsed.observationId)) continue;
          this.idSet.add(parsed.observationId);
          this.records.push(parsed);
          const slot = this.slotKey(parsed);
          const previous = this.latestByCommodityDateSource.get(slot);
          if (!previous || Date.parse(parsed.collectedAt) >= Date.parse(previous.collectedAt)) {
            this.latestByCommodityDateSource.set(slot, parsed);
          }
        } catch {
          // Skip corrupted line without losing valid immutable records.
        }
      }
    } catch (err) {
      console.warn('[MarketObservationLedger] Could not read ledger:', err);
    }
  }

  public append(input: Omit<ImmutableMarketObservation, 'observationId' | 'isRevision' | 'revisionOf'>): {
    inserted: boolean;
    isRevision: boolean;
    record: ImmutableMarketObservation;
  } {
    if (this.sourceFilter && input.sourceId !== this.sourceFilter) throw new Error('Wrong market ledger.');
    const slot = this.slotKey(input);
    const previous = this.latestByCommodityDateSource.get(slot);
    const previousId = previous?.observationId;
    const collected = Date.parse(input.collectedAt);
    if (!Number.isFinite(collected) || !validatePublicationDate(input.publicationDate, collected).ok) {
      throw new Error('Invalid collection or publication time.');
    }
    const priceId = buildObservationId(input);
    if (previous && (buildObservationId(previous) === priceId || collected < Date.parse(previous.collectedAt))) {
      return { inserted: false, isRevision: previous.isRevision, record: previous };
    }
    // A revision may return to an earlier price. It still needs its own ID so
    // a query between the two changes can recover the intervening price.
    const observationId = this.idSet.has(priceId)
      ? priceId + '_' + crypto.createHash('sha256').update(previousId + input.collectedAt).digest('hex').slice(0,16)
      : priceId;
    const record: ImmutableMarketObservation = {
      ...input,
      observationId,
      isRevision: Boolean(previousId),
      ...(previousId ? { revisionOf: previousId } : {}),
    };

    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.appendFileSync(this.filePath, `${JSON.stringify(record)}\n`, 'utf-8');

    this.idSet.add(observationId);
    this.records.push(record);
    this.latestByCommodityDateSource.set(slot, record);

    return { inserted: true, isRevision: record.isRevision, record };
  }

  public getAll(): ImmutableMarketObservation[] {
    return [...this.records];
  }

  public getByCommodity(commodityId: string, limit = 100): ImmutableMarketObservation[] {
    return this.records
      .filter((r) => r.commodityId === commodityId)
      .sort((a, b) =>
        b.publicationDate.localeCompare(a.publicationDate) ||
        b.collectedAt.localeCompare(a.collectedAt),
      )
      .slice(0, limit);
  }

  public getRevisionCount(commodityId?: string): number {
    return this.records.filter(
      (r) => r.isRevision && (!commodityId || r.commodityId === commodityId),
    ).length;
  }

  public getTotalCount(): number {
    return this.records.length;
  }

  /**
   * Returns deduplicated latest available records per product, unit, location, source and date
   * while keeping every prior revision intact inside the underlying NDJSON file.
   */
  public getCanonicalLiveSeriesByCommodity(asOfMs = Date.now()): Map<string, ImmutableMarketObservation[]> {
    const bySlot = new Map<string, ImmutableMarketObservation>();
    for (const record of this.records) {
      if (Date.parse(record.collectedAt) > asOfMs || record.publicationDate > getNepalTodayIso(asOfMs)) continue;
      const slot = this.slotKey(record);
      const existing = bySlot.get(slot);
      if (!existing || Date.parse(record.collectedAt) >= Date.parse(existing.collectedAt)) {
        bySlot.set(slot, record);
      }
    }

    const result = new Map<string, ImmutableMarketObservation[]>();
    for (const record of bySlot.values()) {
      const list = result.get(record.commodityId) ?? [];
      list.push(record);
      result.set(record.commodityId, list);
    }
    for (const list of result.values()) {
      list.sort((a, b) => a.publicationDate.localeCompare(b.publicationDate));
    }
    return result;
  }
}
