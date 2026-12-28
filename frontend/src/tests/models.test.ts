import assert from 'node:assert';
import { evaluateCropModel, recommendCrops } from '../../../ml/crop_recommendation/crop_recommender';
import {
  evaluateSellingAdvice,
  generateFourWeekForecast,
  runRollingOriginBacktest,
} from '../../../ml/market_prediction/forecasting_engine';
import { marketService } from '../../../backend/services/market_service';
import { getCropVisual } from '../data/crop_assets';
import { EVALUATION_BENCHMARK_DATA, ML4_BENCHMARK } from '../services/model_evaluator';
import { CommodityPricePoint, SoilAndClimateInputs } from '../types';

console.log('--- STARTING AGRISENSE TEST SUITE ---');

// Test 0: Crop picture matching
console.log('[Test 0] Testing exact crop visual matching and safe fallback...');
assert.strictEqual(getCropVisual('Apple(Fuji)').id, 'apple');
assert.strictEqual(getCropVisual('Cauli Terai').id, 'cauliflower');
assert.strictEqual(getCropVisual('Potato White').id, 'potato-white');
assert.strictEqual(getCropVisual('Potato Red').id, 'potato-red');
assert.notStrictEqual(getCropVisual('Potato White').imageUrl, getCropVisual('Potato Red').imageUrl);
assert.strictEqual(getCropVisual('Black Gram').id, 'blackgram', 'Black Gram has dedicated pulse visual asset');
assert.strictEqual(getCropVisual('Black Gram').emoji, '🫘');
assert.strictEqual(getCropVisual('UnknownCropQuery123').id, 'unmatched-crop', 'Unrecognized crops safely fall back');
console.log('✓ Test 0 Passed: Crop visuals match known names and unmatched crops use a relevant illustration.');

// Test 1: Crop recommendation with standard Terai input (Rice/Wheat belt)
console.log('[Test 1] Testing Crop Recommendation for Terai Kharif Season...');
const teraiInput: SoilAndClimateInputs = {
  nitrogen: 90,
  phosphorus: 50,
  potassium: 40,
  ph: 6.5,
  soilType: 'Alluvial',
  temperature: 28,
  humidity: 82,
  rainfall: 220,
  region: 'Terai',
  season: 'Kharif (Monsoon/Summer)',
  irrigation: 'Full Irrigation',
  district: 'Chitwan',
};

const teraiResult = recommendCrops(teraiInput);
assert.strictEqual(teraiResult.success, true);
assert(teraiResult.topRecommendations.length >= 3, 'Should return at least 3 crops');
const springRice = (irrigation:SoilAndClimateInputs['irrigation']) => recommendCrops({
  ...teraiInput, season:'Zaid (Spring/Pre-Monsoon)', irrigation,
}).topRecommendations.find(c=>c.cropName==='Rice')!;
const irrigated = springRice('Full Irrigation');
const rainfed = springRice('Rainfed Only');
assert.equal(irrigated.seasonalSuitability,'In Season');
assert.equal(rainfed.seasonalSuitability,'Off Season');
assert.equal(irrigated.neighborAgreement,rainfed.neighborAgreement);
assert.ok(irrigated.reasons.some(s=>s.includes('FAO/WFP')));
const topCropNames = teraiResult.topRecommendations.map((c) => c.cropName);
console.log(`Top recommended crops for Chitwan Terai Kharif: ${topCropNames.join(', ')}`);
assert(topCropNames.some((c) => c.includes('Rice')), 'Rice should be strongly recommended for Terai Kharif');
assert(!topCropNames.some((c) => c.includes('Apple')), 'Apple must NOT be recommended for Terai Kharif');
console.log('✓ Test 1 Passed: Regional ranking verified.');

// Test 2: High Mountain Input (Mustang / Apple belt)
console.log('[Test 2] Testing Crop Recommendation for Mountain Zone (Mustang)...');
const mountainInput: SoilAndClimateInputs = {
  nitrogen: 35,
  phosphorus: 130,
  potassium: 195,
  ph: 6.2,
  soilType: 'Sandy Loam',
  temperature: 15,
  humidity: 70,
  rainfall: 95,
  region: 'Mountains',
  season: 'Kharif (Monsoon/Summer)',
  irrigation: 'Partial / Rainfed',
  district: 'Mustang',
};

const mountainResult = recommendCrops(mountainInput);
const mountainTopNames = mountainResult.topRecommendations.map((c) => c.cropName);
console.log(`Top recommended crops for Mustang Mountain: ${mountainTopNames.join(', ')}`);
assert(mountainTopNames.some((c) => c.includes('Apple')), 'Apple should be top recommended for Mountain zone');
assert(!mountainTopNames.some((c) => c.includes('Banana')), 'Banana must NOT be recommended for Mountain zone');
console.log('✓ Test 2 Passed: Mountain region ranking verified.');

// Test 3: Crop model holdout accuracy
console.log('[Test 3] Evaluating adaptive Naive Bayes on a deterministic held-out dataset split...');
teraiResult.topRecommendations.forEach((rec) => {
  assert(rec.neighborAgreement >= 0 && rec.neighborAgreement <= 1, 'Neighbor agreement must be between 0 and 1');
  assert(rec.suitabilityScore >= 0 && rec.suitabilityScore <= 100, 'Suitability score must be 0-100%');
});
assert.strictEqual(teraiResult.evaluatedCandidatesCount, 102, 'Should evaluate all dataset crop classes');
assert(teraiResult.modelVersion.includes('Adaptive-NaiveBayes'), 'Should identify the ML-6 ranker');
const cropAccuracy = evaluateCropModel();
console.log(`Held-out crop accuracy: 102-variety=${cropAccuracy.accuracy}% | 74-group Top-5=${cropAccuracy.groupedTop5Accuracy}% | Core-30 Top-1=${cropAccuracy.core30Accuracy}% (${cropAccuracy.core30Correct}/${cropAccuracy.core30Total})`);
assert(cropAccuracy.accuracy >= 0 && cropAccuracy.accuracy <= 100, 'Held-out accuracy must be a percentage');
assert(cropAccuracy.correct <= cropAccuracy.total, 'Correct holdout predictions cannot exceed test samples');
assert(cropAccuracy.core30Accuracy >= 85, 'Core 30 distinct Nepal crops must achieve >= 85% Top-1 holdout accuracy');
assert(cropAccuracy.groupedTop5Accuracy >= 85, '74 reporting groups must achieve >= 85% Top-5 holdout accuracy');
assert(teraiResult.validationNotice.includes(`${cropAccuracy.accuracy}%`), 'Recommendation should disclose measured held-out accuracy');
assert(teraiResult.validationNotice.includes(`${cropAccuracy.core30Accuracy}%`), 'Recommendation should disclose Core 30 Top-1 accuracy');
assert.strictEqual(cropAccuracy.accuracy, EVALUATION_BENCHMARK_DATA.cropRecommendation.validationAccuracy);
assert.strictEqual(cropAccuracy.total, EVALUATION_BENCHMARK_DATA.cropRecommendation.validationSamples);
assert.strictEqual(cropAccuracy.core30Accuracy, EVALUATION_BENCHMARK_DATA.cropRecommendation.core30Accuracy);
assert.strictEqual(cropAccuracy.familyCount, 74);
assert.strictEqual(cropAccuracy.groupedTop5Accuracy, EVALUATION_BENCHMARK_DATA.cropRecommendation.familyTop5Accuracy);
assert.strictEqual(cropAccuracy.ppfRequirementMet, cropAccuracy.correct / cropAccuracy.total >= 0.85);
assert(cropAccuracy.groupedTop1Accuracy <= cropAccuracy.groupedTop3Accuracy);
assert(cropAccuracy.groupedTop3Accuracy <= cropAccuracy.groupedTop5Accuracy);
assert(teraiResult.validationNotice.includes(`${cropAccuracy.groupedTop5Accuracy}%`));
const core30Result = recommendCrops({ ...teraiInput, mode: 'core30' });
assert.strictEqual(core30Result.evaluatedCandidatesCount, 30, 'Core 30 mode must evaluate 30 distinct core Nepal crops');
assert(core30Result.topRecommendations.some((c) => c.cropName === 'Rice'), 'Core 30 Terai Kharif should recommend Rice');
assert(core30Result.validationNotice.includes(`${cropAccuracy.core30Accuracy}%`), 'Core 30 notice must report exact Top-1 accuracy');
console.log('✓ Test 3 Passed: Core 30 (>=85% Top-1), 74-group (>=85% Top-5), and 102-variety metrics are measured and disclosed.');

// Test 4: Time-Series Forecasting & Backtesting
console.log('[Test 4] Testing Rolling-Origin Backtester vs Baseline...');
const mockHistory: CommodityPricePoint[] = [];
const base = 50;
for (let i = 0; i < 24; i++) {
  const d = new Date(2026, 0, 1 + i * 7);
  const p = Math.round(base + 10 * Math.sin(i / 2) + i * 0.5);
  mockHistory.push({
    date: d.toISOString().split('T')[0],
    minPrice: p - 5,
    maxPrice: p + 5,
    avgPrice: p,
  });
}

const backtest = runRollingOriginBacktest(mockHistory, 4, 10);
console.log(`Backtest Model MAE: ${backtest.modelMetrics.mae}, Baseline MAE: ${backtest.baselineMetrics.mae}`);
assert(backtest.modelMetrics.modelName.includes('ARIMA-LSTM'), 'Backtest should evaluate the hybrid ARIMA-LSTM model');
assert(backtest.modelMetrics.mae >= 0, 'MAE must be non-negative');
assert(backtest.modelMetrics.rmse >= 0, 'RMSE must be non-negative');

const { forecasts, evaluation } = generateFourWeekForecast(mockHistory, mockHistory[mockHistory.length - 1].date);
assert.strictEqual(forecasts.length, 4, 'Must produce exactly 4 weekly forecasts');
assert.strictEqual(evaluation.evaluationAvailable, true, 'Sufficient history should produce backtest metrics');
assert.strictEqual(
  evaluation.modelMAPE,
  backtest.selectedMetrics.mape,
  'Reported MAPE must belong to the candidate selected by walk-forward validation',
);
assert.strictEqual(
  evaluation.modelMAE,
  backtest.selectedMetrics.mae,
  'Reported MAE must belong to the candidate selected by walk-forward validation',
);
forecasts.forEach((f, idx) => {
  assert.strictEqual(f.weekNumber, idx + 1);
  assert(f.confidenceLower80 <= f.predictedPrice, '80% Lower bound must be <= predicted price');
  assert(f.confidenceUpper80 >= f.predictedPrice, '80% Upper bound must be >= predicted price');
  assert(f.confidenceLower95 <= f.confidenceLower80, '95% Lower bound must be <= 80% lower bound');
  assert(f.confidenceUpper95 >= f.confidenceUpper80, '95% Upper bound must be >= 80% upper bound');
});
console.log('✓ Test 4 Passed: 4-week forecast generated with correct hierarchical uncertainty intervals.');

const annualSeasonalHistory: CommodityPricePoint[] = Array.from({ length: 120 }, (_, index) => {
  const price = 100 + 30 * Math.sin(((index % 52) / 52) * 2 * Math.PI);
  return {
    date: new Date(Date.UTC(2020, 0, 1 + index * 7)).toISOString().slice(0, 10),
    minPrice: price - 5,
    maxPrice: price + 5,
    avgPrice: price,
  };
});
const seasonalBacktest = runRollingOriginBacktest(annualSeasonalHistory, 4, 10);
assert(
  seasonalBacktest.seasonalNaiveMetrics.mape < seasonalBacktest.baselineMetrics.mape,
  'Seasonal baseline should compare with the same week in the previous year',
);
assert.strictEqual(
  seasonalBacktest.selectedMetrics.modelName,
  seasonalBacktest.seasonalNaiveMetrics.modelName,
  'Walk-forward selection should choose the best MAPE candidate',
);
console.log('✓ Test 4a Passed: Annual seasonality is evaluated and selected using prior-year prices.');

const shortHistory = mockHistory.slice(0, 12);
const shortForecast = generateFourWeekForecast(shortHistory, shortHistory.at(-1)!.date);
assert.strictEqual(shortForecast.evaluation.evaluationAvailable, false, 'Short histories must not report fabricated model metrics');
assert(
  shortForecast.modelUsed.includes('Baseline'),
  'Short histories should use the conservative last-observed-price baseline',
);
const shortHistoryAdvice = evaluateSellingAdvice(50, shortForecast.forecasts, 1, shortForecast.evaluation, {
  maxDays: 60,
  conditions: 'Dry store',
  spoilageRisk: 'Low',
  canStore: true,
});
assert.strictEqual(shortHistoryAdvice.state, 'INSUFFICIENT_EVIDENCE');
console.log('✓ Test 4b Passed: Insufficient history selects the baseline and suspends unvalidated advice.');

// Test 5: Selling Timing Logic (Stale Data Protection)
console.log('[Test 5] Testing Selling Timing with Stale Data (> 7 days)...');
const staleAdvice = evaluateSellingAdvice(50, forecasts, 14, evaluation, {
  maxDays: 60,
  conditions: 'Dry store',
  spoilageRisk: 'Low',
  canStore: true,
});
assert.strictEqual(staleAdvice.state, 'INSUFFICIENT_EVIDENCE', 'Stale data (>7 days) must suspend advice');
console.log('✓ Test 5 Passed: Stale data guard successfully triggered.');

// Test 6: Selling Timing Logic (Perishable produce protection)
console.log('[Test 6] Testing Selling Timing with Highly Perishable Produce (Tomatoes, max 6 days)...');
const perishableAdvice = evaluateSellingAdvice(50, forecasts, 1, evaluation, {
  maxDays: 6,
  conditions: 'Ambient',
  spoilageRisk: 'High',
  canStore: false,
});
assert.strictEqual(perishableAdvice.state, 'CONSIDER_SELLING_NOW', 'Perishable crop must recommend selling now');
console.log('✓ Test 6 Passed: High-spoilage protection prevented unrealistic holding advice.');

// Test 7: Market Ingestion and Commodities Retrieval
console.log('[Test 7] Verifying Commodity Store & Ingestion Pipeline...');
const commodities = marketService.getCommodityList();
assert.strictEqual(commodities.length, 102, 'Should include each supplied market dataset commodity');
const tomatoForecast = marketService.getForecast('tomato-big');
assert.strictEqual(tomatoForecast.commodityName, 'Tomato Big (Nepali)');
assert(tomatoForecast.latestObservation.price > 0, 'Latest price must be positive');
if (tomatoForecast.latestObservation.source.includes('Nepal Market Price Prediction dataset')) {
  assert(tomatoForecast.latestObservation.date < '2022-01-01', 'Historical observations should use the dataset date');
} else {
  assert(
    tomatoForecast.latestObservation.source.includes('Kalimati'),
    'Post-dataset observations should identify their live market source',
  );
}
if (tomatoForecast.forecastAvailability === 'insufficient_recent_data') {
  assert.strictEqual(
    tomatoForecast.forecasts.length,
    0,
    'Live forecast must be withheld across multi-year data gaps instead of fabricated',
  );
  assert.strictEqual(
    tomatoForecast.dataGapDetected,
    true,
    'Gap flag must be set when isolated live quotes follow a multi-year gap',
  );
} else {
  assert(tomatoForecast.forecasts.length === 4, 'Contiguous series must return 4-week forecast');
}
const riceForecast = marketService.getForecast('rice');
assert(
  riceForecast.forecastAvailability === 'historical_only' ||
    riceForecast.forecastAvailability === 'available_live',
  'Continuous rice series must produce a validated forecast',
);
assert.strictEqual(riceForecast.forecasts.length, 4, 'Contiguous rice series must return 4-week projection');
assert.throws(
  () => marketService.getForecast('unsupported-commodity'),
  /Unsupported market commodity/,
  'Unsupported commodities must not silently fall back to another crop',
);
console.log('✓ Test 7 Passed: Market service successfully orchestrated forecasts and observations.');

// Test 8: Dataset-backed model metadata
console.log('[Test 8] Checking dataset model metadata...');
assert.strictEqual(EVALUATION_BENCHMARK_DATA.cropRecommendation.datasetSize, 10200);
assert.strictEqual(EVALUATION_BENCHMARK_DATA.cropRecommendation.classesCount, 102);
assert.strictEqual(ML4_BENCHMARK.cropRecommendation.treeCount, 75);
assert.strictEqual(EVALUATION_BENCHMARK_DATA.cropRecommendation.treeCount, 0);
assert.strictEqual(teraiResult.modelVersion, EVALUATION_BENCHMARK_DATA.cropRecommendation.modelVersion);
assert.strictEqual(cropAccuracy.top5Accuracy, EVALUATION_BENCHMARK_DATA.cropRecommendation.rankedListTop5Accuracy);
assert.strictEqual(EVALUATION_BENCHMARK_DATA.cropRecommendation.validationAccuracy, cropAccuracy.accuracy);
assert.strictEqual(EVALUATION_BENCHMARK_DATA.marketForecasting.datasetSize, 181176);
assert.strictEqual(EVALUATION_BENCHMARK_DATA.marketForecasting.observationEndDate, '2021-05-12');
assert(EVALUATION_BENCHMARK_DATA.cropRecommendation.modelVersion.includes('Adaptive-NaiveBayes'));
assert(EVALUATION_BENCHMARK_DATA.marketForecasting.predictionMethod.includes('ARIMA'));
console.log('✓ Test 8 Passed: Dataset size and historical cutoff are accurately reported.');

console.log('\n=============================================');
console.log('ALL 8 TESTS PASSED SUCCESSFULLY! ✓');
console.log('=============================================\n');
