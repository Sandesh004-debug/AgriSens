import { marketView } from './market_series';
import { unitKey } from '../../ml/market_prediction/calendar';
import fs from 'node:fs';
import path from 'node:path';
import { CommodityRecord, SEED_COMMODITIES } from '../models/market_seed';
import {
  CommodityComparisonRow,
  CommodityPricePoint,
  ForecastResponse,
  ImmutableMarketObservation,
  MarketAlertBasis,
  MarketFluctuationAlert,
  MarketSourceRecord,
} from '../../frontend/src/types';
import {
  evaluateSellingAdvice,
  generateFourWeekForecast,
  MIN_WEEKLY_HISTORY_FOR_FORECAST,
} from '../../ml/market_prediction/forecasting_engine';
import { readDatasetCsv } from '../../ml/csv_dataset';
import {
  DEFAULT_OFFICIAL_SOURCES,
  getNepalTodayIso,
  HISTORICAL_DATASET_MARKET_LOCATION,
  HISTORICAL_DATASET_SOURCE_ID,
  HISTORICAL_DATASET_SOURCE_NAME,
  KALIMATI_API_URL,
  KALIMATI_MARKET_LOCATION,
  KALIMATI_SOURCE_ID,
  KALIMATI_SOURCE_NAME,
  MarketObservationLedger,
  normalizeCommodityKey,
  RawOfficialPriceItem,
  signedDayDifference,
  validateOfficialQuote,
  validatePublicationDate,
} from './market_sources';
import { computePriceVolatility, detectMarketAlerts } from './price_alerts';

const DATA_DIR = path.resolve(import.meta.dirname, '../../datasets');
const STORE_PATH = path.join(DATA_DIR, 'market-runtime', 'market_store.json');
const LEDGER_PATH = path.join(DATA_DIR, 'market-runtime', 'kalimati.ndjson');
const MARKET_DATASET = 'Nepal_Market_Price_Prediction.csv';

export interface KalimatiApiItem {
  commodityname: string;
  commodityunit: string;
  minprice: number;
  maxprice: number;
  avgprice: number;
}

export interface KalimatiApiResponse {
  status: number;
  date: string;
  prices: KalimatiApiItem[];
}

export interface MarketSyncLogEntry {
  retrievedAt: string;
  date: string;
  recordsCount: number;
  rejectedCount?: number;
  revisionsCount?: number;
  unmatchedCount?: number;
  sourceId?: string;
  status: string;
}

export interface MarketStoreData {
  lastUpdated: string;
  lastObservationDate: string;
  dataSource: string;
  commodities: Record<string, CommodityRecord>;
  rawObservationsLog: MarketSyncLogEntry[];
  sourceHealth?: Record<
    string,
    {
      status: MarketSourceRecord['status'];
      lastCheckedAt?: string;
      lastSuccessAt?: string;
      lastPublicationDate?: string;
      lastError?: string;
      recordsIngested?: number;
    }
  >;
}

const DEFAULT_COMPARISON_IDS = ['tomato-big', 'potato-red', 'onion-green', 'cauli-local', 'rice', 'maize'];

function displayName(c: CommodityRecord, point?: CommodityPricePoint) {
  if (point?.frequency !== 'daily' || !point.product) return c.name;
  if (!point.product.startsWith('legacy-')) {
    return normalizeCommodityKey(point.product) === normalizeCommodityKey(c.name) ? c.name : point.product;
  }
  if (c.id === 'apple') return 'Apple (variety unverified)';
  if (c.id === 'chilli-green-2') return 'Green chilli (variety unverified)';
  return c.name;
}

export class MarketService {
  private store: MarketStoreData;
  private ledger: MarketObservationLedger;
  private isIngesting = false;
  private liveObservedCommodityIds = new Set<string>();
  private liveMetaByCommodity = new Map<string, ImmutableMarketObservation>();
  private readonly storePath: string;
  private readonly datasetFile: string;
  private datasetLatestDate = '2021-05-12';

  constructor(options?: {
    storePath?: string;
    ledgerPath?: string;
    datasetFile?: string;
    skipDatasetLoad?: boolean;
  }) {
    this.storePath = options?.storePath ?? STORE_PATH;
    this.datasetFile = options?.datasetFile ?? MARKET_DATASET;
    this.ledger = new MarketObservationLedger(options?.ledgerPath ?? LEDGER_PATH,
      options?.ledgerPath ? undefined : path.join(DATA_DIR, 'market_observations_log.ndjson'), KALIMATI_SOURCE_ID);
    this.store = this.loadStore();
    if (!options?.skipDatasetLoad) {
      this.loadMarketDataset();
    } else {
      this.syncLiveIndexesFromLedger();
    }
  }

  private syncLiveIndexesFromLedger() {
    this.liveObservedCommodityIds.clear();
    this.liveMetaByCommodity.clear();
    const canonical = this.ledger.getCanonicalLiveSeriesByCommodity();
    for (const [commodityId, obsList] of canonical) {
      const latest = obsList.filter(r => r.rawProduct || r.commodityId !== 'cabbage' ||
        normalizeCommodityKey(r.commodityName) !== 'cabbagelocal').at(-1);
      if (latest) {
        this.liveObservedCommodityIds.add(commodityId);
        this.liveMetaByCommodity.set(commodityId, latest);
      }
    }
  }

  private loadMarketDataset() {
    const records = readDatasetCsv(this.datasetFile);
    const weeklyObservations = new Map<
      string,
      Map<string, { date: string; min: number; max: number; total: number; count: number }>
    >();
    const unitsByCommodity = new Map<string, Map<string, number>>();
    const dateToIso = (value: string): string => {
      const parts = value.split('/').map(Number);
      if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part))) {
        throw new Error(`Invalid market observation date in ${this.datasetFile}: ${value}`);
      }
      const [month, day, year] = parts;
      const date = new Date(Date.UTC(year, month - 1, day));
      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
      ) {
        throw new Error(`Invalid market observation date in ${this.datasetFile}: ${value}`);
      }
      return date.toISOString().slice(0, 10);
    };

    const seen = new Set<string>();
    for (const [index, row] of records.entries()) {
      const name = row.t.trim();
      const date = dateToIso(row.Date);
      const minimum = Number(row.Minimum);
      const maximum = Number(row.Maximum);
      const average = Number(row.Average);
      const key = JSON.stringify([name, date]);
      if (seen.has(key)) throw new Error('Duplicate commodity and date in historical market data.');
      seen.add(key);
      if (!name || !row.Unit?.trim() || ![minimum, maximum, average].every(Number.isFinite)
          || minimum <= 0 || minimum > average || maximum < average) {
        throw new Error(`Invalid market price at row ${index + 2} in ${this.datasetFile}`);
      }

      const observationDate = new Date(`${date}T00:00:00Z`);
      const weekStart = new Date(observationDate);
      weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7));
      const weekKey = weekStart.toISOString().slice(0, 10);
      let commodityWeeks = weeklyObservations.get(name);
      if (!commodityWeeks) {
        commodityWeeks = new Map();
        weeklyObservations.set(name, commodityWeeks);
      }
      const existing = commodityWeeks.get(weekKey);
      if (existing) {
        existing.min = Math.min(existing.min, minimum);
        existing.max = Math.max(existing.max, maximum);
        existing.total += average;
        existing.count++;
        if (date > existing.date) existing.date = date;
      } else {
        commodityWeeks.set(weekKey, {
          date,
          min: minimum,
          max: maximum,
          total: average,
          count: 1,
        });
      }

      let unitCounts = unitsByCommodity.get(name);
      if (!unitCounts) {
        unitCounts = new Map();
        unitsByCommodity.set(name, unitCounts);
      }
      const unit = unitKey(row.Unit);
      unitCounts.set(unit, (unitCounts.get(unit) ?? 0) + 1);
    }

    const seedByAlias = new Map<string, CommodityRecord>();
    for (const seed of SEED_COMMODITIES) {
      for (const alias of [seed.name, ...seed.kalimatiQueryNames]) {
        seedByAlias.set(normalizeCommodityKey(alias), seed);
      }
    }

    const commodities: Record<string, CommodityRecord> = {};
    const usedSeedIds = new Set<string>();
    let maxDatasetDate = '';

    for (const [name, weeks] of weeklyObservations) {
      const seedMatch = seedByAlias.get(normalizeCommodityKey(name));
      const seed = seedMatch && !usedSeedIds.has(seedMatch.id) ? seedMatch : undefined;
      if (seed) usedSeedIds.add(seed.id);
      const unitCounts = unitsByCommodity.get(name) ?? new Map<string, number>();
      if (unitCounts.size !== 1) throw new Error('Mixed units for ' + name);
      const unit = [...unitCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'KG';
      const unitLabel = unit.toLowerCase() === 'kg' ? 'KG' : unit;

      const history: CommodityPricePoint[] = [...weeks.entries()]
        .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
        .map(([, week]) => ({
          date: week.date, product: name, frequency: 'weekly', observationCount: week.count,
          minPrice: week.min,
          maxPrice: week.max,
          avgPrice: Number((week.total / week.count).toFixed(2)),
          sourceId: HISTORICAL_DATASET_SOURCE_ID,
          sourceName: HISTORICAL_DATASET_SOURCE_NAME,
          sourceUrl: `datasets/${this.datasetFile}`,
          sourceType: 'verified_historical_dataset',
          marketLocation: HISTORICAL_DATASET_MARKET_LOCATION,
          unit: unitLabel,
        }));

      const datasetEnd = history.at(-1)?.date ?? '';
      if (datasetEnd > maxDatasetDate) maxDatasetDate = datasetEnd;

      const baseId = seed?.id ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      let id = baseId;
      let suffix = 2;
      while (commodities[id]) id = `${baseId}-${suffix++}`;

      // Match the precise historical label. The reviewed red potato alias is
      // displayed with its original product, isolated from generic legacy data.
      const queryNames = [name];
      if (id === 'potato-red') queryNames.push('Potato Red (Indian)', 'Potato Red(Local)');
      const commodityName = id === 'tomato-big' ? 'Tomato Big (Nepali)' : name;
      const neutralNames: Record<string,string> = {
        cabbage: 'बन्दाकोबी', apple: 'स्याउ', 'chilli-green-2': 'हरियो खुर्सानी', banana: 'केरा',
      };
      const nepaliName = neutralNames[id] ?? seed?.nepaliName ?? name;

      commodities[id] = {
        id,
        name: commodityName,
        nepaliName,
        unit: unitLabel,
        kalimatiQueryNames: queryNames,
        historicalSeries: history,
        storageSpecs: seed?.storageSpecs ?? {
          maxDays: 0,
          conditions: 'Storage guidance is not included in the supplied price dataset; verify locally.',
          spoilageRisk: 'Moderate',
          canStore: false,
        },
      };
    }

    this.datasetLatestDate = maxDatasetDate || '2021-05-12';

    // Keep source archives independent. Build daily and closed-week views at query time.
    this.syncLiveIndexesFromLedger();

    const latestObservationDate = Object.values(commodities)
      .map((commodity) => this.liveMetaByCommodity.get(commodity.id)?.publicationDate ?? commodity.historicalSeries.at(-1)?.date ?? '')
      .sort()
      .at(-1);
    if (!latestObservationDate || Object.keys(commodities).length === 0) {
      throw new Error(`No valid price observations found in ${this.datasetFile}`);
    }

    const hasLive = this.liveObservedCommodityIds.size > 0;
    this.store.commodities = commodities;
    this.store.lastObservationDate = latestObservationDate;
    this.store.lastUpdated = hasLive
      ? [...this.liveMetaByCommodity.values()].map(r => r.collectedAt).sort().at(-1) ?? this.store.lastUpdated
      : `${latestObservationDate}T00:00:00.000Z`;
    this.store.dataSource = hasLive
      ? `${HISTORICAL_DATASET_SOURCE_NAME}; live Kalimati observations also available`
      : HISTORICAL_DATASET_SOURCE_NAME;

    if (!this.store.sourceHealth?.[HISTORICAL_DATASET_SOURCE_ID]) {
      const latestLiveLog = this.store.rawObservationsLog.find((l) =>
        l.status.startsWith('Live Kalimati ingestion:'),
      );
      this.store.sourceHealth = {
        [KALIMATI_SOURCE_ID]: {
          status: hasLive ? 'active' : 'unavailable',
          lastCheckedAt: latestLiveLog?.retrievedAt,
          lastSuccessAt: latestLiveLog?.retrievedAt,
          lastPublicationDate: latestLiveLog?.date,
          recordsIngested: latestLiveLog?.recordsCount ?? 0,
        },
        [HISTORICAL_DATASET_SOURCE_ID]: {
          status: 'active',
          lastCheckedAt: `${this.datasetLatestDate}T00:00:00.000Z`,
          lastSuccessAt: `${this.datasetLatestDate}T00:00:00.000Z`,
          lastPublicationDate: this.datasetLatestDate,
          recordsIngested: records.length,
        },
      };
    }

    if (!hasLive) {
      this.store.rawObservationsLog = [
        {
          retrievedAt: this.store.lastUpdated,
          date: latestObservationDate,
          recordsCount: records.length,
          sourceId: HISTORICAL_DATASET_SOURCE_ID,
          status: `Loaded ${records.length.toLocaleString()} historical records for ${Object.keys(commodities).length} commodities from the supplied dataset.`,
        },
      ];
    }
  }

  private loadStore(): MarketStoreData {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.commodities && Object.keys(parsed.commodities).length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[MarketService] Failed to load store, initializing with seeds:', err);
    }

    const commodityMap: Record<string, CommodityRecord> = {};
    for (const item of SEED_COMMODITIES) {
      commodityMap[item.id] = { ...item };
    }

    return {
      lastUpdated: '2021-05-12T00:00:00.000Z',
      lastObservationDate: '2021-05-12',
      dataSource: HISTORICAL_DATASET_SOURCE_NAME,
      commodities: commodityMap,
      rawObservationsLog: [
        {
          retrievedAt: new Date().toISOString(),
          date: '2021-05-12',
          recordsCount: SEED_COMMODITIES.length,
          sourceId: HISTORICAL_DATASET_SOURCE_ID,
          status: 'Waiting for initialization from the supplied market dataset',
        },
      ],
      sourceHealth: {},
    };
  }

  private saveStore(data: MarketStoreData) {
    try {
      const dir = path.dirname(this.storePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const temporary = this.storePath + '.' + process.pid + '.tmp';
      fs.writeFileSync(temporary, JSON.stringify(data), 'utf-8');
      fs.renameSync(temporary, this.storePath);
      this.store = data;
    } catch (err) {
      console.error('[MarketService] Failed to save store:', err);
    }
  }

  private getObservationFreshness(dateStr: string, nowMs = Date.now()): {
    daysSince: number;
    isFresh: boolean;
    isFutureDate: boolean;
  } {
    const todayNpt = getNepalTodayIso(nowMs);
    const diff = signedDayDifference(dateStr, todayNpt);
    if (diff === null) {
      return { daysSince: 9999, isFresh: false, isFutureDate: false };
    }
    if (diff < 0) {
      return { daysSince: diff, isFresh: false, isFutureDate: true };
    }
    return {
      daysSince: diff,
      isFresh: diff <= 7,
      isFutureDate: false,
    };
  }

  private getCommoditySourceMeta(commodityId: string, latest?: CommodityPricePoint) {
    if (latest?.sourceType === 'official_live') {
      return {
        sourceId: latest.sourceId ?? KALIMATI_SOURCE_ID,
        sourceName: latest.sourceName ?? KALIMATI_SOURCE_NAME,
        sourceUrl: latest.sourceUrl ?? KALIMATI_API_URL,
        sourceType: 'official_live' as const,
        marketLocation: latest.marketLocation ?? KALIMATI_MARKET_LOCATION,
        collectedAt: latest.collectedAt ?? this.store.lastUpdated,
      };
    }
    return {
      sourceId: HISTORICAL_DATASET_SOURCE_ID,
      sourceName: HISTORICAL_DATASET_SOURCE_NAME,
      sourceUrl: `datasets/${this.datasetFile}`,
      sourceType: 'verified_historical_dataset' as const,
      marketLocation: HISTORICAL_DATASET_MARKET_LOCATION,
      collectedAt: '',
    };
  }

  private view(commodity: CommodityRecord, nowMs: number) {
    const records = this.ledger.getByCommodity(commodity.id, Number.MAX_SAFE_INTEGER);
    return marketView(commodity.historicalSeries, records, nowMs);
  }

  public getMarketInputs() {
    return {
      archive: Object.values(this.store.commodities).map(({ id, name, historicalSeries }) =>
        ({ id, name, history: historicalSeries.map(p => ({ ...p })) })),
      wholesale: this.ledger.getAll().map(r => ({ ...r })),
    };
  }

  public getCommodityList(nowMs = Date.now()) {
    return Object.values(this.store.commodities).map((c) => {
      const { latest } = this.view(c, nowMs);
      const sourceMeta = this.getCommoditySourceMeta(c.id, latest);
      const freshness = latest
        ? this.getObservationFreshness(latest.date, nowMs)
        : { daysSince: 9999, isFresh: false, isFutureDate: false };
      return {
        id: c.id,
        name: displayName(c, latest),
        nepaliName: c.nepaliName,
        unit: latest?.unit ?? c.unit,
        latestPrice: latest?.avgPrice ?? 0,
        minPrice: latest?.minPrice ?? 0,
        maxPrice: latest?.maxPrice ?? 0,
        latestDate: latest?.date ?? 'Unavailable',
        sourceName: sourceMeta.sourceName,
        sourceType: sourceMeta.sourceType,
        marketLocation: sourceMeta.marketLocation,
        isFresh: freshness.isFresh,
        daysSinceObservation: freshness.daysSince,
        storageType: c.storageSpecs.canStore ? 'Storable' : 'Perishable',
        spoilageRisk: c.storageSpecs.spoilageRisk,
      };
    });
  }

  public async ingestFromKalimati(options?: {
    fetchImpl?: typeof fetch;
    nowMs?: number;
  }): Promise<{
    success: boolean;
    date: string;
    updatedCount: number;
    rejectedCount: number;
    revisionsCount: number;
    unmatchedCount: number;
    message: string;
  }> {
    if (this.isIngesting) {
      return {
        success: false,
        date: this.store.lastObservationDate,
        updatedCount: 0,
        rejectedCount: 0,
        revisionsCount: 0,
        unmatchedCount: 0,
        message: 'Ingestion pipeline already running.',
      };
    }

    const fetchFn = options?.fetchImpl ?? fetch;
    let collectedAt = new Date(options?.nowMs ?? Date.now()).toISOString();

    this.isIngesting = true;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9000);

      let resp: Response;
      try {
        resp = await fetchFn(KALIMATI_API_URL, {
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (AgriSense Nepalese Farming Assistant; AgriSense/2.0; Data Ingestion)',
            Accept: 'application/json, text/plain, */*',
          },
        });
      } finally {
        clearTimeout(timeoutId);
      }

      if (!resp.ok) {
        throw new Error(`Kalimati HTTP error: ${resp.status} ${resp.statusText}`);
      }

      const json = (await resp.json()) as Partial<KalimatiApiResponse>;
      // A request can straddle midnight. The quote was knowable only on receipt.
      const nowMs = options?.nowMs ?? Date.now();
      collectedAt = new Date(nowMs).toISOString();

      if (!json || !Array.isArray(json.prices)) {
        throw new Error('Kalimati API returned invalid data structure.');
      }

      // NEVER default missing publication date to today!
      const dateCheck = validatePublicationDate(json.date, nowMs);
      if (!dateCheck.ok) {
        throw new Error(dateCheck.reason);
      }
      const obsDate = dateCheck.date;

      // Validate every raw row strictly before matching
      const validatedByNormalizedName = new Map<string, ReturnType<typeof validateOfficialQuote> & { ok: true }>();
      const validQuotes = [];
      let rejectedCount = 0;

      for (const rawItem of json.prices as RawOfficialPriceItem[]) {
        const result = validateOfficialQuote(rawItem, obsDate);
        if (!result.ok) {
          rejectedCount++;
          continue;
        }
        validQuotes.push(result.quote);
        const key = normalizeCommodityKey(result.quote.commodityName);
        if (!validatedByNormalizedName.has(key)) {
          validatedByNormalizedName.set(key, result);
        }
      }

      if (validQuotes.length === 0) {
        throw new Error(`Kalimati API returned 0 valid quotes (${rejectedCount} rejected).`);
      }

      let updatedCount = 0;
      let revisionsCount = 0;
      const matchedNormalizedNames = new Set<string>();

      for (const commodity of Object.values(this.store.commodities)) {
        let matchedQuote;
        for (const queryName of commodity.kalimatiQueryNames) {
          const hit = validatedByNormalizedName.get(normalizeCommodityKey(queryName));
          if (hit && !matchedNormalizedNames.has(normalizeCommodityKey(hit.quote.commodityName))
              && unitKey(commodity.unit) === unitKey(hit.quote.unit)) {
            matchedQuote = hit.quote;
            matchedNormalizedNames.add(normalizeCommodityKey(hit.quote.commodityName));
            break;
          }
        }

        if (!matchedQuote) continue;

        // Append immutably — NEVER overwrite previous records or revisions!
        const appendResult = this.ledger.append({
          commodityId: commodity.id,
          commodityName: matchedQuote.commodityName,
          rawProduct: matchedQuote.commodityName,
          nepaliName: commodity.nepaliName,
          marketLocation: KALIMATI_MARKET_LOCATION,
          unit: matchedQuote.unit,
          minPrice: matchedQuote.minPrice,
          maxPrice: matchedQuote.maxPrice,
          avgPrice: matchedQuote.avgPrice,
          publicationDate: obsDate,
          collectedAt,
          sourceId: KALIMATI_SOURCE_ID,
          sourceName: KALIMATI_SOURCE_NAME,
          sourceUrl: KALIMATI_API_URL,
          sourceType: 'official_live',
        });

        if (appendResult.inserted && appendResult.isRevision) {
          revisionsCount++;
        }

        updatedCount++;
      }

      this.syncLiveIndexesFromLedger();
      const unmatchedCount = Math.max(0, validatedByNormalizedName.size - matchedNormalizedNames.size);

      // Never regress lastObservationDate backwards
      if (obsDate >= this.store.lastObservationDate) {
        this.store.lastObservationDate = obsDate;
      }
      this.store.lastUpdated = collectedAt;
      this.store.dataSource = `${HISTORICAL_DATASET_SOURCE_NAME}; live Kalimati observations also available`;
      this.store.sourceHealth = {
        ...(this.store.sourceHealth ?? {}),
        [KALIMATI_SOURCE_ID]: {
          status: 'active',
          lastCheckedAt: collectedAt,
          lastSuccessAt: collectedAt,
          lastPublicationDate: obsDate,
          recordsIngested: updatedCount,
        },
      };

      this.store.rawObservationsLog.unshift({
        retrievedAt: collectedAt,
        date: obsDate,
        recordsCount: updatedCount,
        rejectedCount,
        revisionsCount,
        unmatchedCount,
        sourceId: KALIMATI_SOURCE_ID,
        status: `Live Kalimati ingestion: Successfully retrieved ${json.prices.length} items; updated ${updatedCount} key crops (${revisionsCount} revisions preserved, ${rejectedCount} invalid rejected, ${unmatchedCount} unmatched).`,
      });
      if (this.store.rawObservationsLog.length > 25) {
        this.store.rawObservationsLog = this.store.rawObservationsLog.slice(0, 25);
      }

      this.saveStore(this.store);

      return {
        success: true,
        date: obsDate,
        updatedCount,
        rejectedCount,
        revisionsCount,
        unmatchedCount,
        message: `Updated ${updatedCount} commodity series with official Kalimati quotes for ${obsDate} (${revisionsCount} revision(s) archived, ${rejectedCount} invalid skipped).`,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error('[MarketService] Ingestion failed:', errMsg);

      this.store.sourceHealth = {
        ...(this.store.sourceHealth ?? {}),
        [KALIMATI_SOURCE_ID]: {
          ...(this.store.sourceHealth?.[KALIMATI_SOURCE_ID] ?? {}),
          status: this.liveObservedCommodityIds.size > 0 ? 'degraded' : 'unavailable',
          lastCheckedAt: collectedAt,
          lastError: errMsg,
        },
      };

      this.store.rawObservationsLog.unshift({
        retrievedAt: collectedAt,
        date: this.store.lastObservationDate,
        recordsCount: 0,
        sourceId: KALIMATI_SOURCE_ID,
        status: `Ingestion failed: ${errMsg}. Preserving cached verified observations.`,
      });
      if (this.store.rawObservationsLog.length > 25) {
        this.store.rawObservationsLog = this.store.rawObservationsLog.slice(0, 25);
      }
      this.saveStore(this.store);

      return {
        success: false,
        date: this.store.lastObservationDate,
        updatedCount: 0,
        rejectedCount: 0,
        revisionsCount: 0,
        unmatchedCount: 0,
        message: `Failed to fetch live prices (${errMsg}). Existing verified observations preserved without fabricated estimates.`,
      };
    } finally {
      this.isIngesting = false;
    }
  }

  public getForecast(commodityId: string, marketName?: string, nowMs = Date.now()): ForecastResponse {
    const commodity = this.store.commodities[commodityId];
    if (!commodity) {
      throw new Error(`Unsupported market commodity: ${commodityId}`);
    }

    const view = this.view(commodity, nowMs);
    const { latest, weekly, display: history } = view;
    const sourceMeta = this.getCommoditySourceMeta(commodityId, latest);
    const resolvedMarketName = sourceMeta.marketLocation;

    if (!latest) {
      const missingAlerts = detectMarketAlerts({
        commodityId: commodity.id,
        commodityName: displayName(commodity, latest),
        nepaliName: commodity.nepaliName,
        unit: commodity.unit,
        marketLocation: sourceMeta.marketLocation,
        series: [],
        forecasts: [],
        forecastAvailability: 'insufficient_history',
        sourceName: sourceMeta.sourceName,
        isFresh: false,
        daysSinceObservation: 9999,
      });

      return {
        commodityName: displayName(commodity, latest),
        nepaliName: commodity.nepaliName,
        unit: commodity.unit,
        marketName: resolvedMarketName,
        marketLocation: sourceMeta.marketLocation,
        latestObservation: {
          date: 'Unavailable',
          price: 0,
          minPrice: 0,
          maxPrice: 0,
          source: sourceMeta.sourceName,
          sourceUrl: sourceMeta.sourceUrl,
          sourceType: sourceMeta.sourceType,
          retrievedAt: sourceMeta.collectedAt,
          isFresh: false,
          daysSinceObservation: 9999,
          isMissing: true,
        },
        historicalTrend: [],
        forecasts: [],
        forecastAvailability: 'insufficient_history',
        forecastStatusReason: 'No valid market price observations exist for this commodity.',
        recentLiveCount: 0,
        dataGapDetected: false,
        alerts: missingAlerts,
        historyRecordsCount: 0,
        revisionCount: 0,
        sellingAdvice: {
          state: 'INSUFFICIENT_EVIDENCE',
          headline: 'Market Data Unavailable',
          suggestedAction: 'Check local mandi or official Kalimati Board rates directly.',
          reasons: ['No verified observations are stored for this commodity.'],
          riskWarnings: ['AgriSense does not substitute fabricated price estimates.'],
          storageAdvice: {
            canStore: commodity.storageSpecs.canStore,
            maxDays: commodity.storageSpecs.maxDays,
            recommendedConditions: commodity.storageSpecs.conditions,
            spoilageRisk: commodity.storageSpecs.spoilageRisk,
          },
          disclaimer:
            'Financial Disclaimer: Market data is unavailable for this commodity. No statistical forecast can be produced.',
        },
        modelEvaluation: {
          modelName: 'Unavailable (No data)',
          baselineName: 'Last-Observed-Price Baseline',
          evaluationAvailable: false,
          testedWeeks: 0,
          modelMAE: 0,
          modelRMSE: 0,
          modelMAPE: 0,
          baselineMAE: 0,
          baselineRMSE: 0,
          baselineMAPE: 0,
          outperformsBaseline: false,
          sampleSize: 0,
        },
        lastTrainedDate: 'Unavailable',
      };
    }

    const freshness = this.getObservationFreshness(latest.date, nowMs);
    const forecastPack = generateFourWeekForecast(weekly, weekly.at(-1)?.date ?? view.lastClosed, {
      isLatestObservationFresh: view.current && freshness.isFresh,
    });
    if (view.live && view.availability !== 'available_live') {
      forecastPack.forecasts = [];
      forecastPack.forecastAvailability = 'insufficient_recent_data';
      forecastPack.recentLiveCount = view.current ? view.tail.length : 0;
      forecastPack.dataGapDetected = true;
      forecastPack.forecastStatusReason = (latest.product?.startsWith('legacy-')
        ? 'Legacy quote only. The original product match was not saved. '
        : 'Daily quote only. ') + 'Weekly projections require ' +
        MIN_WEEKLY_HISTORY_FOR_FORECAST + ' consecutive closed weeks from this product and market through ' +
        view.lastClosed + '. Late imports and an open week cannot fill missing weeks.';
    }
    const volatilityMetrics = computePriceVolatility(history);
    const alerts = detectMarketAlerts({
      commodityId: commodity.id,
      commodityName: displayName(commodity, latest),
      nepaliName: commodity.nepaliName,
      unit: latest?.unit ?? commodity.unit,
      marketLocation: sourceMeta.marketLocation,
      series: history,
      forecasts: forecastPack.forecasts,
      forecastAvailability: forecastPack.forecastAvailability,
      sourceName: sourceMeta.sourceName,
      isFresh: freshness.isFresh,
      daysSinceObservation: freshness.daysSince,
      volatility: volatilityMetrics,
      nowIso: new Date(nowMs).toISOString(),
    });

    const sellingAdvice = evaluateSellingAdvice(
      latest.avgPrice,
      forecastPack.forecastAvailability === 'available_live' ? forecastPack.forecasts : [],
      freshness.daysSince,
      forecastPack.evaluation,
      commodity.storageSpecs,
    );

    const known = this.ledger.getByCommodity(commodityId, Number.MAX_SAFE_INTEGER)
      .filter(r => Date.parse(r.collectedAt) <= nowMs && r.publicationDate <= getNepalTodayIso(nowMs));
    const revisionCount = known.filter(r => r.isRevision).length;
    const historicalTrend = view.live && !forecastPack.forecasts.length ? history.slice(-24) : view.tail.slice(-24);

    return {
      commodityName: displayName(commodity, latest),
      nepaliName: commodity.nepaliName,
      unit: latest?.unit ?? commodity.unit,
      marketName: resolvedMarketName,
      marketLocation: sourceMeta.marketLocation,
      latestObservation: {
        date: latest.date,
        price: latest.avgPrice,
        minPrice: latest.minPrice,
        maxPrice: latest.maxPrice,
        source: sourceMeta.sourceName,
        sourceUrl: sourceMeta.sourceUrl,
        sourceType: sourceMeta.sourceType,
        retrievedAt: sourceMeta.collectedAt,
        isFresh: freshness.isFresh,
        daysSinceObservation: freshness.daysSince,
        isFutureDate: freshness.isFutureDate,
      },
      historicalTrend,
      forecasts: forecastPack.forecasts,
      forecastAvailability: forecastPack.forecastAvailability,
      forecastStatusReason: forecastPack.forecastStatusReason,
      recentLiveCount: forecastPack.recentLiveCount,
      dataGapDetected: forecastPack.dataGapDetected,
      gapSummary: forecastPack.gapSummary,
      volatilityMetrics,
      alerts,
      historyRecordsCount: history.length,
      revisionCount,
      sellingAdvice,
      modelEvaluation: forecastPack.evaluation,
      lastTrainedDate: forecastPack.forecasts.length ? weekly.at(-1)!.date : 'Unavailable',
    };
  }

  public getSources(): MarketSourceRecord[] {
    return DEFAULT_OFFICIAL_SOURCES.map((source) => {
      const health = this.store.sourceHealth?.[source.id];
      if (!health) return { ...source };
      return {
        ...source,
        status: health.status ?? source.status,
        lastCheckedAt: health.lastCheckedAt,
        lastSuccessAt: health.lastSuccessAt,
        lastPublicationDate: health.lastPublicationDate,
        lastError: health.lastError,
        recordsIngested: health.recordsIngested,
      };
    });
  }

  public getComparison(commodityIds?: string[], nowMs = Date.now()): CommodityComparisonRow[] {
    const requestedIds =
      commodityIds && commodityIds.length > 0
        ? commodityIds.filter((id) => Boolean(this.store.commodities[id])).slice(0, 8)
        : DEFAULT_COMPARISON_IDS.filter((id) => Boolean(this.store.commodities[id]));

    return requestedIds.map((id) => {
      const commodity = this.store.commodities[id];
      const { latest, display, availability: forecastAvailability } = this.view(commodity, nowMs);
      const sourceMeta = this.getCommoditySourceMeta(commodity.id, latest);
      const freshness = latest
        ? this.getObservationFreshness(latest.date, nowMs)
        : { daysSince: 9999, isFresh: false, isFutureDate: false };
      const vol = computePriceVolatility(display);

      const alerts = detectMarketAlerts({
        commodityId: id,
        commodityName: displayName(commodity, latest),
        nepaliName: commodity.nepaliName,
        unit: latest?.unit ?? commodity.unit,
        marketLocation: sourceMeta.marketLocation,
        series: display,
        forecasts: [],
        forecastAvailability,
        sourceName: sourceMeta.sourceName,
        isFresh: freshness.isFresh,
        daysSinceObservation: freshness.daysSince,
        volatility: vol,
        nowIso: new Date(nowMs).toISOString(),
      });

      return {
        id,
        name: displayName(commodity, latest),
        nepaliName: commodity.nepaliName,
        unit: latest?.unit ?? commodity.unit,
        marketLocation: sourceMeta.marketLocation,
        latestPrice: latest?.avgPrice ?? 0,
        minPrice: latest?.minPrice ?? 0,
        maxPrice: latest?.maxPrice ?? 0,
        spreadPct: vol.spreadPct,
        latestDate: latest?.date ?? 'Unavailable',
        collectedAt: sourceMeta.collectedAt,
        sourceName: sourceMeta.sourceName,
        sourceUrl: sourceMeta.sourceUrl,
        sourceType: sourceMeta.sourceType,
        isFresh: freshness.isFresh,
        daysSinceObservation: freshness.daysSince,
        changeVsPrevPct: vol.changeVsPrevPct,
        changeVs4WkPct: vol.changeVs4WkPct,
        rollingStdDev: vol.rollingStdDev,
        zScore: vol.zScore,
        forecastAvailability,
        alertCount: alerts.length,
      };
    });
  }

  public getMarketAlerts(options?: {
    limit?: number;
    basis?: MarketAlertBasis;
    commodityId?: string;
    nowMs?: number;
  }): MarketFluctuationAlert[] {
    const nowMs = options?.nowMs ?? Date.now();
    const limit = Math.min(Math.max(options?.limit ?? 40, 1), 150);
    const commodities = options?.commodityId
      ? [this.store.commodities[options.commodityId]].filter(Boolean)
      : Object.values(this.store.commodities);

    const collected: MarketFluctuationAlert[] = [];
    for (const commodity of commodities) {
      const { latest, display, availability: forecastAvailability } = this.view(commodity, nowMs);
      const sourceMeta = this.getCommoditySourceMeta(commodity.id, latest);
      const freshness = latest
        ? this.getObservationFreshness(latest.date, nowMs)
        : { daysSince: 9999, isFresh: false, isFutureDate: false };
      const vol = computePriceVolatility(display);

      const alerts = detectMarketAlerts({
        commodityId: commodity.id,
        commodityName: displayName(commodity, latest),
        nepaliName: commodity.nepaliName,
        unit: latest?.unit ?? commodity.unit,
        marketLocation: sourceMeta.marketLocation,
        series: display,
        forecasts: [],
        forecastAvailability,
        sourceName: sourceMeta.sourceName,
        isFresh: freshness.isFresh,
        daysSinceObservation: freshness.daysSince,
        volatility: vol,
        nowIso: new Date(nowMs).toISOString(),
      });

      for (const alert of alerts) {
        if (options?.basis && alert.basis !== options.basis) continue;
        collected.push(alert);
      }
    }

    const severityRank = { critical: 0, warning: 1, info: 2 };
    const basisRank = { actual_market_price: 0, ai_prediction: 1, data_quality: 2 };

    return collected
      .sort((a, b) => {
        if (severityRank[a.severity] !== severityRank[b.severity]) {
          return severityRank[a.severity] - severityRank[b.severity];
        }
        if (basisRank[a.basis] !== basisRank[b.basis]) {
          return basisRank[a.basis] - basisRank[b.basis];
        }
        return (b.observationDate ?? '').localeCompare(a.observationDate ?? '');
      })
      .slice(0, limit);
  }

  public getObservationHistory(commodityId: string, limit = 50): {
    commodityId: string;
    commodityName: string;
    nepaliName: string;
    unit: string;
    liveImmutableRecords: ImmutableMarketObservation[];
    historicalSummary: {
      totalWeeklyPoints: number;
      earliestDate: string | null;
      latestDate: string | null;
      liveCount: number;
      revisionCount: number;
      recentWeeklyTail: CommodityPricePoint[];
    };
  } {
    const commodity = this.store.commodities[commodityId];
    if (!commodity) {
      throw new Error(`Unsupported market commodity: ${commodityId}`);
    }
    const liveRecords = this.ledger.getByCommodity(commodityId, Number.MAX_SAFE_INTEGER)
      .filter(r => Date.parse(r.collectedAt) <= Date.now() && r.publicationDate <= getNepalTodayIso()).slice(0, limit);
    const series = marketView(commodity.historicalSeries, [], Date.now()).weekly;
    const latest = this.view(commodity, Date.now()).latest;
    return {
      commodityId: commodity.id,
      commodityName: displayName(commodity, latest),
      nepaliName: commodity.nepaliName,
      unit: latest?.unit ?? commodity.unit,
      liveImmutableRecords: liveRecords,
      historicalSummary: {
        totalWeeklyPoints: series.length,
        earliestDate: series[0]?.date ?? null,
        latestDate: series.at(-1)?.date ?? null,
        liveCount: liveRecords.length,
        revisionCount: this.ledger.getRevisionCount(commodityId),
        recentWeeklyTail: series.slice(-20).reverse(),
      },
    };
  }

  public getAwsIntegrationStatus() {
    return {
      mode: 'local_storage_with_free_tier_templates',
      liveAwsDeployed: false,
      budgetPolicy: 'Zero-NPR / AWS Free Plan (Always Free services only — no paid resources created)',
      templatePath: 'aws/template.yaml',
      lambdaHandlerPath: 'aws/lambda/market-collector.ts',
      guidePath: 'aws/README.md',
      services: [
        { name: 'Amazon DynamoDB', tier: 'Always Free (25 GB, 25 RCU/WCU)', usage: '2 RCU / 2 WCU Provisioned — immutable append-only market quotes' },
        { name: 'AWS Lambda', tier: 'Always Free (1M req/mo)', usage: '~60 invocations/mo (128 MB, Node 22.x)' },
        { name: 'Amazon EventBridge Scheduler', tier: 'Always Free (14M req/mo)', usage: 'Daily scheduled collection (~07:45 NPT & 13:45 NPT)' },
        { name: 'Amazon CloudWatch', tier: 'Always Free (5 GB logs, 10 alarms)', usage: '7-day log retention + 2 error/stale-data alarms' },
        { name: 'Amazon SNS (Email only)', tier: 'Always Free (1,000 emails/mo)', usage: 'Failure & anomaly alerts (no paid SMS)' },
        { name: 'AWS Budgets', tier: 'Free (2 budgets)', usage: '$1.00 zero-spend email alert guardrail' },
      ],
    };
  }

  public getStatus() {
    return {
      dataSource: this.store.dataSource,
      lastUpdated: this.store.lastUpdated,
      lastObservationDate: this.store.lastObservationDate,
      totalCommoditiesTracked: Object.keys(this.store.commodities).length,
      liveCommoditiesCount: this.liveObservedCommodityIds.size,
      immutableRecordsCount: this.ledger.getTotalCount(),
      revisionsCount: this.ledger.getRevisionCount(),
      datasetLatestDate: this.datasetLatestDate,
      recentLogs: this.store.rawObservationsLog.slice(0, 8),
    };
  }
}

export const marketService = new MarketService();
