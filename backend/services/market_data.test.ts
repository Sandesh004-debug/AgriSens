import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildObservationId,
  MarketObservationLedger,
  normalizeCommodityKey,
  validateOfficialQuote,
  validatePublicationDate,
} from './market_sources';
import { computePriceVolatility, detectMarketAlerts } from './price_alerts';
import { MarketService } from './market_service';
import {
  analyzeSeriesContinuity,
  computeDampedHoltForecast,
  generateFourWeekForecast,
  runRollingOriginBacktest,
} from '../../ml/market_prediction/forecasting_engine';
import {
  CollectorRepository,
  DynamoObservationItem,
  runMarketCollection,
} from '../../aws/lambda/market-collector';
import type { CommodityPricePoint } from '../../frontend/src/types';

console.log('--- STARTING MARKET DATA, ALERTS, IMMUTABILITY & AWS TESTS ---');

const fixedNow = Date.parse('2026-12-27T06:00:00.000Z'); // 2026-12-27 11:45 NPT

// 1. Official publication date & quote validation
console.log('[1] Testing strict official quote & date validation...');
assert.equal(validatePublicationDate('2026-12-27', fixedNow).ok, true);
assert.equal(validatePublicationDate('2026-12-28', fixedNow).ok, false, 'Future date must be rejected');
assert.equal(validatePublicationDate('', fixedNow).ok, false, 'Empty date must be rejected');
assert.equal(validatePublicationDate('2026-02-30', fixedNow).ok, false, 'Invalid calendar date must be rejected');

assert.equal(
  validateOfficialQuote(
    { commodityname: 'Tomato Big(Nepali)', commodityunit: 'KG', minprice: 60, maxprice: 70, avgprice: 65 },
    '2026-12-27',
  ).ok,
  true,
);
assert.equal(
  validateOfficialQuote(
    { commodityname: 'Bad Min>Max', commodityunit: 'KG', minprice: 80, maxprice: 70, avgprice: 75 },
    '2026-12-27',
  ).ok,
  false,
);
assert.equal(
  validateOfficialQuote(
    { commodityname: 'Bad Avg', commodityunit: 'KG', minprice: 50, maxprice: 60, avgprice: 90 },
    '2026-12-27',
  ).ok,
  false,
);
assert.equal(
  validateOfficialQuote(
    { commodityname: 'Zero Price', commodityunit: 'KG', minprice: 0, maxprice: 10, avgprice: 5 },
    '2026-12-27',
  ).ok,
  false,
);
assert.equal(
  validateOfficialQuote(
    { commodityname: '', commodityunit: 'KG', minprice: 10, maxprice: 20, avgprice: 15 },
    '2026-12-27',
  ).ok,
  false,
);
assert.equal(normalizeCommodityKey('Potato Red (Indian)'), normalizeCommodityKey('Potato Red(Indian)'));
console.log('✓ [1] Passed: Strict official quote & date validation.');

// 2. Append-only immutable ledger (never overwrites; preserves revisions)
console.log('[2] Testing immutable append-only MarketObservationLedger...');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agrisense-market-test-'));
try {
  const ledgerPath = path.join(tmpDir, 'observations.ndjson');
  const ledger = new MarketObservationLedger(ledgerPath);
  const baseInput = {
    commodityId: 'tomato-big',
    commodityName: 'Tomato Big (Nepali)',
    nepaliName: 'गोलभेंडा ठूलो',
    marketLocation: 'Kalimati Wholesale Market, Kathmandu',
    unit: 'KG',
    minPrice: 60,
    maxPrice: 70,
    avgPrice: 65,
    publicationDate: '2026-12-27',
    collectedAt: '2026-12-27T02:00:00.000Z',
    sourceId: 'kalimati-official-api',
    sourceName: 'Kalimati Board',
    sourceUrl: 'https://kalimatimarket.gov.np/api/daily-prices/en',
    sourceType: 'official_live' as const,
  };

  const first = ledger.append(baseInput);
  assert.equal(first.inserted, true);
  assert.equal(first.isRevision, false);

  // Exact duplicate is idempotent (not duplicated)
  const dup = ledger.append(baseInput);
  assert.equal(dup.inserted, false);
  assert.equal(ledger.getTotalCount(), 1);

  // Revised price on same date appends a NEW revision WITHOUT overwriting original!
  const revision = ledger.append({
    ...baseInput,
    minPrice: 62,
    maxPrice: 74,
    avgPrice: 68,
    collectedAt: '2026-12-27T08:00:00.000Z',
  });
  assert.equal(revision.inserted, true);
  assert.equal(revision.isRevision, true);
  assert.equal(revision.record.revisionOf, first.record.observationId);
  assert.equal(ledger.getTotalCount(), 2);
  assert.equal(ledger.getRevisionCount('tomato-big'), 1);

  // Reload from disk verifies persistence & immutability
  const reloaded = new MarketObservationLedger(ledgerPath);
  assert.equal(reloaded.getTotalCount(), 2);
  assert.equal(reloaded.getByCommodity('tomato-big')[0].avgPrice, 68);
  assert.equal(reloaded.getByCommodity('tomato-big')[1].avgPrice, 65);
  assert.equal(buildObservationId(baseInput), first.record.observationId);
  console.log('✓ [2] Passed: Append-only immutable ledger preserves originals and revisions.');

  // 3. Mocked Kalimati ingestion (valid, invalid rows, failure fallback, no overwrite)
  console.log('[3] Testing MarketService mocked live ingestion & failure fallback...');
  const storePath = path.join(tmpDir, 'store.json');
  const svcLedgerPath = path.join(tmpDir, 'svc-ledger.ndjson');
  const svc = new MarketService({
    storePath,
    ledgerPath: svcLedgerPath,
    skipDatasetLoad: true,
  });

  const okFetch = async () =>
    new Response(
      JSON.stringify({
        status: 200,
        date: '2026-12-27',
        prices: [
          { commodityname: 'Tomato Big(Nepali)', commodityunit: 'KG', minprice: 55, maxprice: 65, avgprice: 60 },
          { commodityname: 'Potato Red (Indian)', commodityunit: 'KG', minprice: 40, maxprice: 50, avgprice: 45 },
          { commodityname: 'Broken Item', commodityunit: 'KG', minprice: -5, maxprice: 10, avgprice: 5 },
          { commodityname: 'Unknown Exotic Fruit', commodityunit: 'KG', minprice: 100, maxprice: 120, avgprice: 110 },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const okRes = await svc.ingestFromKalimati({ fetchImpl: okFetch as typeof fetch, nowMs: fixedNow });
  assert.equal(okRes.success, true);
  assert.equal(okRes.updatedCount, 2, 'Should match Tomato Big and Potato Red with normalized names');
  assert.equal(okRes.rejectedCount, 1, 'Negative price row must be rejected');
  assert.equal(okRes.unmatchedCount, 1, 'Unmatched official quote must be counted');

  // Missing publication date must fail safely without defaulting to today
  const badDateFetch = async () =>
    new Response(JSON.stringify({ status: 200, prices: [] }), { status: 200 });
  const badDateRes = await svc.ingestFromKalimati({ fetchImpl: badDateFetch as typeof fetch, nowMs: fixedNow });
  assert.equal(badDateRes.success, false);

  // Network failure must preserve previously verified prices
  const failingFetch = async () => {
    throw new Error('Network unreachable');
  };
  const failRes = await svc.ingestFromKalimati({ fetchImpl: failingFetch as typeof fetch, nowMs: fixedNow });
  assert.equal(failRes.success, false);
  const tomato = svc.getForecast('tomato-big', undefined, fixedNow);
  assert.equal(tomato.latestObservation.price, 60, 'Verified price must survive failed sync');
  assert.equal(tomato.latestObservation.isFresh, true);
  console.log('✓ [3] Passed: Mocked live collection validates, preserves on error, and rejects missing dates.');

  // 4. Smart alerts & volatility detection (actual vs AI prediction vs data quality)
  console.log('[4] Testing smart price alerts, volatility & basis tagging...');
  const stableSeries: CommodityPricePoint[] = Array.from({ length: 12 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 9, 1 + i * 7)).toISOString().slice(0, 10),
    minPrice: 48,
    maxPrice: 52,
    avgPrice: 50 + (i % 2 === 0 ? 1 : -1),
  }));
  // Inject a sharp spike + wide spread on latest observation
  stableSeries.push({
    date: '2026-12-27',
    minPrice: 55,
    maxPrice: 95,
    avgPrice: 75,
  });
  const vol = computePriceVolatility(stableSeries);
  assert(vol.changeVsPrevPct !== null && vol.changeVsPrevPct > 40, 'Should detect large step jump');
  assert(vol.spreadPct > 50, 'Should detect wide intraday spread');
  assert(vol.zScore !== null && vol.zScore > 2, 'Should flag statistical z-score anomaly');

  const alerts = detectMarketAlerts({
    commodityId: 'tomato-big',
    commodityName: 'Tomato Big (Nepali)',
    nepaliName: 'गोलभेंडा ठूलो',
    unit: 'KG',
    marketLocation: 'Kalimati Wholesale Market, Kathmandu',
    series: stableSeries,
    forecasts: [
      {
        date: '2027-01-24',
        weekNumber: 4,
        predictedPrice: 90,
        confidenceLower80: 82,
        confidenceUpper80: 98,
        confidenceLower95: 78,
        confidenceUpper95: 102,
        trend: 'UP',
        pctChangeFromLatest: 20,
      },
    ],
    forecastAvailability: 'available_live',
    sourceName: 'Kalimati Board',
    isFresh: true,
    daysSinceObservation: 0,
    volatility: vol,
    nowIso: '2026-12-27T06:00:00.000Z',
  });
  assert(alerts.some((a) => a.type === 'significant_increase' && a.basis === 'actual_market_price'));
  assert(alerts.some((a) => a.type === 'unusual_volatility' && a.basis === 'actual_market_price'));
  assert(alerts.some((a) => a.type === 'wide_price_spread' && a.basis === 'actual_market_price'));
  assert(alerts.some((a) => a.type === 'forecast_surge' && a.basis === 'ai_prediction'));
  assert(!alerts.some((a) => a.type === 'stale_data'));
  console.log('✓ [4] Passed: Smart alerts tag actual market prices separately from AI predictions.');

  // 5. Forecasting engine: Damped Holt ETS + Gap-aware gating
  console.log('[5] Testing Damped Holt ETS, candidate comparison & multi-year gap gating...');
  const trendSeries = Array.from({ length: 30 }, (_, i) => 50 + i * 1.5);
  const holt = computeDampedHoltForecast(trendSeries, 4);
  assert.equal(holt.length, 4);
  assert(holt[0] > trendSeries.at(-1)! && holt[3] >= holt[0], 'Damped Holt should track upward trend smoothly');

  // Create a 20-week 2021 block + 2 isolated 2026 points
  const gappedHistory: CommodityPricePoint[] = Array.from({ length: 20 }, (_, i) => ({
    date: new Date(Date.UTC(2021, 0, 1 + i * 7)).toISOString().slice(0, 10),
    minPrice: 40,
    maxPrice: 50,
    avgPrice: 45 + (i % 4),
  }));
  gappedHistory.push(
    { date: '2026-11-05', minPrice: 55, maxPrice: 65, avgPrice: 60 },
    { date: '2026-12-27', minPrice: 60, maxPrice: 70, avgPrice: 65 },
  );
  const continuity = analyzeSeriesContinuity(gappedHistory);
  assert.equal(continuity.dataGapDetected, true);
  assert.equal(continuity.latestSegment.length, 1);
  assert.equal(continuity.evaluationSegment.length, 20);

  const gapForecast = generateFourWeekForecast(gappedHistory, '2026-12-27', {
    isLatestObservationFresh: true,
  });
  assert.equal(gapForecast.forecastAvailability, 'insufficient_recent_data');
  assert.equal(gapForecast.forecasts.length, 0, 'Must NOT extrapolate live forecast across 5-year gap');
  assert.equal(gapForecast.evaluation.evaluationAvailable, true, 'Historical contiguous block remains benchmarked');
  assert.equal(gapForecast.evaluation.candidateMetrics?.length, 3, 'Annual baseline requires a full year');

  const bt = runRollingOriginBacktest(gappedHistory.slice(0, 20), 4, 10);
  assert.equal(bt.candidateMetrics.length, 3);
  assert(bt.candidateMetrics.some((c) => c.modelName === 'Damped Holt ETS'));
  assert(bt.candidateMetrics.some((c) => c.modelName === 'Hybrid ARIMA-LSTM'));
  console.log('✓ [5] Passed: Damped Holt ETS, eligible candidate backtest & gap gating verified.');

  // 6. AWS Free Tier Lambda collector contract test (idempotent, no overwrite, stale SNS alert)
  console.log('[6] Testing AWS Lambda Free Tier collector contract...');
  const storedItems = new Map<string, DynamoObservationItem>();
  const repo: CollectorRepository = {
    async putImmutable(item) {
      const key = `${item.pk}::${item.sk}`;
      if (storedItems.has(key)) return false;
      storedItems.set(key, item);
      return true;
    },
  };
  const notices: Array<{ subject: string; message: string }> = [];
  const notifier = {
    async publish(subject: string, message: string) {
      notices.push({ subject, message });
    },
  };
  const mockAwsFetch = async () =>
    new Response(
      JSON.stringify({
        date: '2026-12-10', // 17 days old relative to fixedNow -> triggers stale warning!
        prices: [
          { commodityname: 'Tomato Big(Nepali)', commodityunit: 'KG', minprice: 60, maxprice: 70, avgprice: 65 },
          { commodityname: 'Bad Quote', commodityunit: 'KG', minprice: 100, maxprice: 50, avgprice: 75 },
        ],
      }),
      { status: 200 },
    );

  const lambdaRes1 = await runMarketCollection(
    {
      tableName: 'agrisense-market-observations',
      marketApiUrl: 'https://kalimatimarket.gov.np/api/daily-prices/en',
      marketLocation: 'Kalimati Wholesale Market, Kathmandu',
      sourceId: 'kalimati-official-api',
    },
    { fetchImpl: mockAwsFetch as typeof fetch, repository: repo, notifier, nowMs: fixedNow },
  );
  assert.equal(lambdaRes1.insertedCount, 1);
  assert.equal(lambdaRes1.rejectedCount, 1);
  assert.equal(lambdaRes1.staleWarning, true);
  assert.equal(notices.length, 1, 'Stale official date should trigger SNS warning');

  // Second identical run must be idempotent (0 inserted, 1 duplicate skipped)
  const lambdaRes2 = await runMarketCollection(
    {
      tableName: 'agrisense-market-observations',
      marketApiUrl: 'https://kalimatimarket.gov.np/api/daily-prices/en',
      marketLocation: 'Kalimati Wholesale Market, Kathmandu',
      sourceId: 'kalimati-official-api',
    },
    { fetchImpl: mockAwsFetch as typeof fetch, repository: repo, notifier, nowMs: fixedNow },
  );
  assert.equal(lambdaRes2.insertedCount, 0);
  assert.equal(lambdaRes2.duplicateCount, 1);
  assert.equal(storedItems.size, 1);
  console.log('✓ [6] Passed: AWS Lambda collector is idempotent, immutable, and alerts on stale data.');

  console.log('\n==================================================');
  console.log('ALL 6 MARKET DATA & AWS TESTS PASSED! ✓');
  console.log('==================================================\n');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
