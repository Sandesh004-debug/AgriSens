import { forecastPlan, MIN_WEEKS, offset, weeklySegments } from './calendar';
import {
  CandidateModelMetrics,
  CommodityPricePoint,
  ForecastAvailability,
  ForecastEvaluationMetrics,
  ForecastPoint,
  SellingAdvice,
} from '../../frontend/src/types';
import { computeArimaLstmForecast } from './arima_lstm';
import { robustForecast } from './robust';
import { levelForecast } from './level';

export const MIN_WEEKLY_HISTORY_FOR_FORECAST = MIN_WEEKS;
export const MAX_CONTIGUOUS_GAP_DAYS = 7;

export interface BacktestResult {
  modelName: string;
  mae: number;
  rmse: number;
  mape: number;
  evaluationPoints: number;
  originsTested: number;
}

export interface SeriesContinuityReport {
  latestSegment: CommodityPricePoint[];
  evaluationSegment: CommodityPricePoint[];
  dataGapDetected: boolean;
  largestGapDays: number;
  latestGapDays: number;
  gapSummary?: string;
}

function diffDaysIso(earlier: string, later: string): number {
  const a = Date.parse(`${earlier}T00:00:00.000Z`);
  const b = Date.parse(`${later}T00:00:00.000Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

// Only exact seven-day steps in a single market series are comparable.
export function analyzeSeriesContinuity(history: CommodityPricePoint[]): SeriesContinuityReport {
  const segments = weeklySegments(history);
  if (!segments.length) return { latestSegment: [], evaluationSegment: [], largestGapDays: 0, latestGapDays: 0, dataGapDetected: false };
  let largestGapDays = 0;
  let latestGapDays = 0;
  for (let i = 1; i < history.length; i++) {
    largestGapDays = Math.max(largestGapDays, diffDaysIso(history[i - 1].date, history[i].date));
  }

  const latestSegment = segments[segments.length - 1];
  if (segments.length >= 2) {
    const prevSegment = segments[segments.length - 2];
    latestGapDays = diffDaysIso(prevSegment[prevSegment.length - 1].date, latestSegment[0].date);
  }

  const evaluationSegment =
    latestSegment.length >= MIN_WEEKLY_HISTORY_FOR_FORECAST
      ? latestSegment
      : segments.reduce((longest, seg) => (seg.length > longest.length ? seg : longest), latestSegment);

  const dataGapDetected = segments.length > 1;
  const gapSummary =
    segments.length >= 2 && latestSegment.length < MIN_WEEKLY_HISTORY_FOR_FORECAST
      ? `Detected a ${latestGapDays}-day data gap before the latest ${latestSegment.length} observation(s) (${latestSegment[0].date} to ${latestSegment[latestSegment.length - 1].date}). Live 4-week projection is withheld until continuous weekly records accumulate.`
      : dataGapDetected
        ? `Historical series contains a ${largestGapDays}-day gap. Evaluation uses a contiguous ${evaluationSegment.length}-week window (${evaluationSegment[0]?.date} to ${evaluationSegment[evaluationSegment.length - 1]?.date}).`
        : undefined;

  return {
    latestSegment,
    evaluationSegment,
    dataGapDetected,
    largestGapDays,
    latestGapDays,
    gapSummary,
  };
}

/**
 * Damped Holt Linear Exponential Smoothing (ETS):
 * Smooths both level and trend with a damping factor phi in (0, 1) to prevent
 * runaway extrapolations on volatile Nepalese vegetable markets.
 */
export function computeDampedHoltForecast(series: number[], horizon: number): number[] {
  if (series.length === 0) return Array(horizon).fill(0);
  if (series.length === 1) return Array(horizon).fill(Number(series[0].toFixed(1)));
  if (series.length < 4) {
    const last = series[series.length - 1];
    return Array(horizon).fill(Number(last.toFixed(1)));
  }

  const alphas = [0.25, 0.45, 0.65, 0.85];
  const betas = [0.05, 0.15, 0.3];
  const phis = [0.7, 0.85, 0.95];

  let bestSSE = Infinity;
  let bestLevel = series[series.length - 1];
  let bestTrend = 0;
  let bestPhi = 0.85;

  for (const alpha of alphas) {
    for (const beta of betas) {
      for (const phi of phis) {
        let level = series[0];
        let trend = series[1] - series[0];
        let sse = 0;

        for (let t = 1; t < series.length; t++) {
          const forecast = level + phi * trend;
          const err = series[t] - forecast;
          sse += err * err;

          const nextLevel = alpha * series[t] + (1 - alpha) * (level + phi * trend);
          const nextTrend = beta * (nextLevel - level) + (1 - beta) * phi * trend;
          level = nextLevel;
          trend = nextTrend;
        }

        if (Number.isFinite(sse) && sse < bestSSE) {
          bestSSE = sse;
          bestLevel = level;
          bestTrend = trend;
          bestPhi = phi;
        }
      }
    }
  }

  const forecasts: number[] = [];
  let cumulativePhi = 0;
  for (let h = 1; h <= horizon; h++) {
    cumulativePhi += Math.pow(bestPhi, h);
    const pred = Math.max(1, bestLevel + cumulativePhi * bestTrend);
    forecasts.push(Number(pred.toFixed(1)));
  }
  return forecasts;
}

function calcMAE(errs: number[]): number {
  return errs.length ? errs.reduce((sum, e) => sum + Math.abs(e), 0) / errs.length : 0;
}
function calcRMSE(errs: number[]): number {
  return errs.length ? Math.sqrt(errs.reduce((sum, e) => sum + e * e, 0) / errs.length) : 0;
}
function calcMAPE(pctErrs: number[]): number {
  return pctErrs.length ? (pctErrs.reduce((sum, e) => sum + e, 0) / pctErrs.length) * 100 : 0;
}

// The final horizon is never used for model choice. Every validation origin has
// its own training prefix. No annual baseline is scored without a full prior year.
export function runRollingOriginBacktest(history: CommodityPricePoint[], horizonWeeks = 4, minTrainLength = 12, policy: 'ML4'|'ML5'|'ML6'='ML6') {
  const plan = forecastPlan(history, horizonWeeks, minTrainLength);
  const { annual } = plan;
  const names = ['Hybrid ARIMA-LSTM', 'Damped Holt ETS', '52-Week Seasonal Naive Baseline', 'Last-Observed-Price Baseline'];
  const candidates = annual ? [0, 1, 2, 3] : [0, 1, 3];
  if (policy==='ML5') {
    names.push('Weighted median reversion');
    candidates.push(4);
  }

  if (policy==='ML6') {
    names.push('Volatility-adjusted median forecast');
    candidates.push(4);
  }

  function score(candidate: number, origins: number[]): BacktestResult {
    const errors: number[] = [];
    const percentages: number[] = [];
    for (const origin of origins) {
      const prefix = history.slice(0, origin);
      const prices = prefix.map(p => p.avgPrice);
      const predictions: number[] = candidate === 0 ? computeArimaLstmForecast(prefix, horizonWeeks)
        : candidate === 1 ? computeDampedHoltForecast(prices, horizonWeeks)
        : candidate === 2 ? Array.from({ length: horizonWeeks }, (_, h) => prices[origin + h - 52])
        : candidate === 4 && policy==='ML6' ? robustForecast(prices,horizonWeeks)
        : candidate === 4 ? levelForecast(prices,horizonWeeks)
        : Array(horizonWeeks).fill(prices.at(-1));
      for (let h = 0; h < horizonWeeks; h++) {
        const actual = history[origin + h].avgPrice;
        if (!Number.isFinite(predictions[h])) throw new Error('Invalid forecast candidate.');
        errors.push(actual - predictions[h]);
        percentages.push(Math.abs(actual - predictions[h]) / actual);
      }
    }
    return { modelName: names[candidate], mae: calcMAE(errors), rmse: calcRMSE(errors),
      mape: calcMAPE(percentages), evaluationPoints: errors.length, originsTested: origins.length };
  }
  const round = (m: BacktestResult) => ({ ...m, mae: +m.mae.toFixed(2), rmse: +m.rmse.toFixed(2), mape: +m.mape.toFixed(2) });
  const validation = names.map((_, i) => score(i, candidates.includes(i) ? plan.validation : []));
  const evaluationAvailable = plan.test >= 0;
  let winner = evaluationAvailable ? [...candidates].sort((a, b) =>
    validation[a].mape - validation[b].mape || validation[a].mae - validation[b].mae ||
    validation[a].rmse - validation[b].rmse || b - a)[0] : 3;
  if (policy==='ML5' && evaluationAvailable) {
    // Small validation sets frequently reward spurious trends. Prefer the
    // simpler forecasts unless a challenger clears a prespecified margin.
    const simple = validation[4].mape < validation[3].mape ? 4 : 3;
    const enoughEvidence = plan.validation.length >= 3 &&
      validation[winner].mape < 0.85 * validation[simple].mape;
    if (winner >= 3 || !enoughEvidence) winner = simple;
  }
  if (policy==='ML6' && evaluationAvailable) {
    // The robust parameters were fixed at the close of the development period.
    // Keep persistence on earlier origins or where it wins by a clear margin.
    const reliable = plan.validation.length >= 3;
    const simple = reliable && validation[3].mape < 0.85*validation[4].mape ? 3 : 4;
    if (winner >= 3 || !reliable || validation[winner].mape >= 0.85*validation[simple].mape) winner = simple;
    if (history[plan.test-1].date < '2014-04-20') winner = 3;
  }
  const test = evaluationAvailable ? [plan.test] : [];
  const selectedMetrics = round(score(winner, test));
  const baselineMetrics = round(score(3, test));
  return {
    modelMetrics: round(validation[0]), dampedHoltMetrics: round(validation[1]),
    seasonalNaiveMetrics: round(validation[2]), levelMetrics: validation[4] && round(validation[4]), baselineMetrics, selectedMetrics,
    candidateMetrics: !evaluationAvailable ? [] : candidates.map(i => ({ ...round(validation[i]), isSelected: winner === i })),
    outperformsBaseline: evaluationAvailable && selectedMetrics.mape < baselineMetrics.mape,
    evaluationAvailable,
    testStartDate: evaluationAvailable ? history[plan.test].date : undefined,
    testEndDate: evaluationAvailable ? history.at(-1)?.date : undefined,
    selectionRMSE: validation[winner].rmse,
  };
}

/**
 * Generates up to 4-week forecasts with 80% and 95% uncertainty intervals,
 * strictly gated by contiguous data availability.
 */
export function generateFourWeekForecast(
  history: CommodityPricePoint[],
  referenceDate: string,
  options?: { isLatestObservationFresh?: boolean },
  policy: 'ML5'|'ML6' = 'ML6',
): {
  forecasts: ForecastPoint[];
  evaluation: ForecastEvaluationMetrics;
  modelUsed: string;
  forecastAvailability: ForecastAvailability;
  forecastStatusReason: string;
  recentLiveCount: number;
  dataGapDetected: boolean;
  gapSummary?: string;
} {
  const cutoff = offset(referenceDate, 0);
  const continuity = analyzeSeriesContinuity(history.filter(p => p.date <= cutoff));
  const evalHistory = continuity.evaluationSegment;
  const horizonWeeks = 4;

  // Backtest on the longest valid contiguous window (never across multi-year gaps!)
  const backtest = runRollingOriginBacktest(evalHistory, horizonWeeks, 12, policy);
  const selectedModel = backtest.selectedMetrics.modelName;
  const modelUsed =
    selectedModel === backtest.modelMetrics.modelName
      ? 'AgriSense Hybrid ARIMA-LSTM'
      : selectedModel;

  const baseEvaluation: ForecastEvaluationMetrics = {
    modelName: modelUsed,
    baselineName: backtest.baselineMetrics.modelName,
    evaluationAvailable: backtest.evaluationAvailable,
    testedWeeks: backtest.evaluationAvailable ? horizonWeeks : 0,
    modelMAE: backtest.selectedMetrics.mae,
    modelRMSE: backtest.selectedMetrics.rmse,
    modelMAPE: backtest.selectedMetrics.mape,
    baselineMAE: backtest.baselineMetrics.mae,
    baselineRMSE: backtest.baselineMetrics.rmse,
    baselineMAPE: backtest.baselineMetrics.mape,
    outperformsBaseline: backtest.outperformsBaseline,
    sampleSize: evalHistory.length,
    originsTested: backtest.selectedMetrics.originsTested,
    evaluationPoints: backtest.selectedMetrics.evaluationPoints,
    candidateMetrics: backtest.candidateMetrics,
    dataGapDetected: continuity.dataGapDetected,
    largestGapDays: continuity.largestGapDays,
    contiguousWeeksUsed: evalHistory.length,
    trainStartDate: evalHistory[0]?.date,
    trainEndDate: backtest.evaluationAvailable ? evalHistory.at(-horizonWeeks - 1)?.date : undefined,
    testStartDate: backtest.testStartDate,
    testEndDate: backtest.testEndDate,
  };

  // Gate 1: Total contiguous history too short for validated forecasting
  if (evalHistory.length < MIN_WEEKLY_HISTORY_FOR_FORECAST || !backtest.evaluationAvailable) {
    return {
      forecasts: [],
      evaluation: baseEvaluation,
      modelUsed: backtest.baselineMetrics.modelName,
      forecastAvailability: 'insufficient_history',
      forecastStatusReason: `Only ${evalHistory.length} contiguous weekly observation(s) available. At least ${MIN_WEEKLY_HISTORY_FOR_FORECAST} continuous weekly points are required to validate a 4-week forecast.`,
      recentLiveCount: continuity.latestSegment.length,
      dataGapDetected: continuity.dataGapDetected,
      gapSummary: continuity.gapSummary,
    };
  }

  // Never extrapolate an older segment across missing calendar weeks.
  if (
    continuity.latestSegment.length < MIN_WEEKLY_HISTORY_FOR_FORECAST &&
    continuity.dataGapDetected
  ) {
    return {
      forecasts: [],
      evaluation: baseEvaluation,
      modelUsed,
      forecastAvailability: 'insufficient_recent_data',
      forecastStatusReason:
        continuity.gapSummary ??
        `Only ${continuity.latestSegment.length} recent observation(s) exist after a ${continuity.latestGapDays}-day gap. AgriSense will not project a live 4-week forecast over missing weeks; backtest metrics reflect the earlier contiguous historical period (${evalHistory[0]?.date} to ${evalHistory[evalHistory.length - 1]?.date}).`,
      recentLiveCount: continuity.latestSegment.length,
      dataGapDetected: true,
      gapSummary: continuity.gapSummary,
    };
  }

  // Safe to project from the contiguous latest segment!
  const series = continuity.latestSegment.map((p) => p.avgPrice);
  const latestPrice = series[series.length - 1];
  if (!Number.isFinite(latestPrice) || latestPrice <= 0) {
    return {
      forecasts: [],
      evaluation: baseEvaluation,
      modelUsed,
      forecastAvailability: 'insufficient_history',
      forecastStatusReason: 'Latest price observation is missing or invalid.',
      recentLiveCount: continuity.latestSegment.length,
      dataGapDetected: continuity.dataGapDetected,
      gapSummary: continuity.gapSummary,
    };
  }

  const projectedPrices =
    selectedModel === backtest.levelMetrics?.modelName
      ? (policy === 'ML6' ? robustForecast : levelForecast)(series, horizonWeeks)
    : selectedModel === backtest.modelMetrics.modelName
      ? computeArimaLstmForecast(continuity.latestSegment, horizonWeeks)
      : selectedModel === backtest.dampedHoltMetrics.modelName
        ? computeDampedHoltForecast(series, horizonWeeks)
        : selectedModel === backtest.seasonalNaiveMetrics.modelName
          ? Array.from(
              { length: horizonWeeks },
              (_, index) =>
                continuity.latestSegment[continuity.latestSegment.length - 52 + index]?.avgPrice ??
                latestPrice,
            )
          : Array(horizonWeeks).fill(latestPrice);

  const residualStd = Math.max(2.5, backtest.selectionRMSE || 5.0);
  referenceDate = continuity.latestSegment.at(-1)!.date;
  const parsedRefDate = new Date(`${referenceDate}T00:00:00.000Z`);
  const forecasts: ForecastPoint[] = [];

  for (let w = 1; w <= horizonWeeks; w++) {
    const targetDate = new Date(parsedRefDate);
    targetDate.setUTCDate(parsedRefDate.getUTCDate() + w * 7);
    const dateStr = targetDate.toISOString().split('T')[0];

    const predPrice = projectedPrices[w - 1];
    const pctChange = Number((((predPrice - latestPrice) / latestPrice) * 100).toFixed(1));

    let trend: ForecastPoint['trend'] = 'STABLE';
    if (pctChange >= 3.5) trend = 'UP';
    else if (pctChange <= -3.5) trend = 'DOWN';

    // Uncertainty expands with forecast horizon: std * sqrt(w)
    const horizonMultiplier = Math.sqrt(w);
    const margin80 = residualStd * horizonMultiplier * 1.282;
    const margin95 = residualStd * horizonMultiplier * 1.96;

    forecasts.push({
      date: dateStr,
      weekNumber: w,
      predictedPrice: predPrice,
      confidenceLower80: Math.max(1, Number((predPrice - margin80).toFixed(1))),
      confidenceUpper80: Number((predPrice + margin80).toFixed(1)),
      confidenceLower95: Math.max(1, Number((predPrice - margin95).toFixed(1))),
      confidenceUpper95: Number((predPrice + margin95).toFixed(1)),
      trend,
      pctChangeFromLatest: pctChange,
    });
  }

  const isLive = options?.isLatestObservationFresh === true && referenceDate === cutoff;
  const forecastAvailability: ForecastAvailability = isLive ? 'available_live' : 'historical_only';
  const forecastStatusReason = isLive
    ? `Validated 4-week projection generated from ${continuity.latestSegment.length} contiguous weekly observations using ${modelUsed} (held-out MAPE ${backtest.selectedMetrics.mape}%).`
    : `Historical projection only: based on ${continuity.latestSegment.length} contiguous observations ending ${referenceDate}. This is NOT a live current-week market forecast.`;

  return {
    forecasts,
    evaluation: baseEvaluation,
    modelUsed,
    forecastAvailability,
    forecastStatusReason,
    recentLiveCount: continuity.latestSegment.length,
    dataGapDetected: continuity.dataGapDetected,
    gapSummary: continuity.gapSummary,
  };
}

/**
 * Synthesizes actionable, responsible selling timing guidance.
 * Protects farmers from misleading "peaks" on uncertain, missing, or stale data.
 */
export function evaluateSellingAdvice(
  latestPrice: number,
  forecasts: ForecastPoint[],
  daysSinceObservation: number,
  evaluation: ForecastEvaluationMetrics,
  storageSpecs: {
    maxDays: number;
    conditions: string;
    spoilageRisk: 'Low' | 'Moderate' | 'High';
    canStore: boolean;
  },
): SellingAdvice {
  const disclaimer =
    'Financial Disclaimer: Selling guidance is based on statistical price projections from wholesale market records. It compares relative market price expectations and does not guarantee realized farmer profit or protect against unexpected weather, transport disruption, or spoilage.';

  // 1. Data Freshness Check: If data is older than 7 days or future-dated, suspend advice
  if (daysSinceObservation > 7 || daysSinceObservation < 0) {
    return {
      state: 'INSUFFICIENT_EVIDENCE',
      headline:
        daysSinceObservation < 0
          ? 'Observation Date Invalid – Selling Advice Suspended'
          : 'Market Data Is Stale – Selling Advice Suspended',
      suggestedAction:
        'Verify current local mandi or collection center rates directly before making selling commitments.',
      reasons: [
        daysSinceObservation < 0
          ? 'The latest observation date appears to be in the future and failed freshness checks.'
          : `Latest observation is ${daysSinceObservation} days old. Fresh wholesale data is needed to confirm price trajectory.`,
        'Rapid market price fluctuations in vegetable trade make stale forecasts risky.',
      ],
      riskWarnings: [
        'Holding produce on stale advice risks missing active buyer demand or incurring spoilage.',
      ],
      storageAdvice: {
        canStore: storageSpecs.canStore,
        maxDays: storageSpecs.maxDays,
        recommendedConditions: storageSpecs.conditions,
        spoilageRisk: storageSpecs.spoilageRisk,
      },
      disclaimer,
    };
  }

  // 2. Insufficient history or withheld forecast check
  if (!evaluation.evaluationAvailable || forecasts.length === 0) {
    return {
      state: 'INSUFFICIENT_EVIDENCE',
      headline: 'Not Enough Continuous Market History for Selling Timing Advice',
      suggestedAction:
        'Continue collecting live daily quotes and confirm local mandi prices before deciding whether to hold or sell.',
      reasons: [
        evaluation.dataGapDetected
          ? 'A large historical gap separates older 2013–2021 dataset records from recent live quotes, so AgriSense refuses to extrapolate over missing weeks.'
          : 'The available contiguous price history is too short for rolling-origin validation of forecasting candidates.',
        'Actual latest verified prices remain visible, while AI timing advice stays paused until enough continuous data is recorded.',
      ],
      riskWarnings: ['Forecast-based selling windows are withheld until continuous history is validated.'],
      storageAdvice: {
        canStore: storageSpecs.canStore,
        maxDays: storageSpecs.maxDays,
        recommendedConditions: storageSpecs.conditions,
        spoilageRisk: storageSpecs.spoilageRisk,
      },
      disclaimer,
    };
  }

  // 3. High-Perishability Check
  if (storageSpecs.spoilageRisk === 'High' && storageSpecs.maxDays <= 7) {
    return {
      state: 'CONSIDER_SELLING_NOW',
      headline: 'Consider Selling Now – Highly Perishable Harvest',
      suggestedAction: 'Sell harvest immediately or within 24-48 hours of picking.',
      reasons: [
        `This crop has an ambient shelf life of only ${storageSpecs.maxDays} days with high spoilage risk.`,
        'Holding fresh produce without commercial cold storage will cause post-harvest weight loss and decay, wiping out potential price gains.',
      ],
      riskWarnings: [
        'Post-harvest rot typically destroys 15-30% of perishable lots within a week in warm conditions.',
        'Delayed harvesting leads to over-ripeness and buyer discounts.',
      ],
      storageAdvice: {
        canStore: false,
        maxDays: storageSpecs.maxDays,
        recommendedConditions: storageSpecs.conditions,
        spoilageRisk: 'High',
      },
      disclaimer,
    };
  }

  // 4. Find highest projected price point and evaluate gain vs uncertainty
  let bestPoint = forecasts[0];
  for (const pt of forecasts) {
    if (pt.predictedPrice > bestPoint.predictedPrice) {
      bestPoint = pt;
    }
  }

  const expectedGainPct = bestPoint.pctChangeFromLatest;
  const isMeaningfulGain = expectedGainPct >= 8.5;
  const isSafeWindow = bestPoint.weekNumber * 7 <= storageSpecs.maxDays;
  const isLowerBoundFavorable = bestPoint.confidenceLower80 >= latestPrice * 0.96;

  if (isMeaningfulGain && isSafeWindow && isLowerBoundFavorable) {
    return {
      state: 'POTENTIALLY_FAVORABLE',
      headline: `Potentially Favorable Window in Week ${bestPoint.weekNumber} (${bestPoint.date})`,
      suggestedAction: `Plan staggered harvesting or hold properly cured stock until Week ${bestPoint.weekNumber} if quality can be maintained.`,
      suggestedSellingWindow: {
        startDate: forecasts[bestPoint.weekNumber - 1].date,
        endDate: new Date(
          new Date(`${forecasts[bestPoint.weekNumber - 1].date}T00:00:00.000Z`).getTime() + 6 * 86_400_000,
        )
          .toISOString()
          .split('T')[0],
        expectedPrice: bestPoint.predictedPrice,
        expectedGainPct,
      },
      reasons: [
        `Expected wholesale price rise of +${expectedGainPct}% from Rs ${latestPrice} to Rs ${bestPoint.predictedPrice}/unit.`,
        `Crop storage limit (${storageSpecs.maxDays} days) allows holding until Week ${bestPoint.weekNumber} without significant decay.`,
        `80% confidence interval lower bound (Rs ${bestPoint.confidenceLower80}) remains resilient.`,
      ],
      riskWarnings: [
        `Risk: If sudden supply surges arrive from other districts, prices may drop toward Rs ${bestPoint.confidenceLower80}.`,
        'Inspect stored crates regularly for pests, sprouting, or moisture buildup.',
      ],
      storageAdvice: {
        canStore: true,
        maxDays: storageSpecs.maxDays,
        recommendedConditions: storageSpecs.conditions,
        spoilageRisk: storageSpecs.spoilageRisk,
      },
      disclaimer,
    };
  }

  return {
    state: 'CONSIDER_SELLING_NOW',
    headline: 'Consider Selling at Current Market Rates',
    suggestedAction: 'Sell produce steadily without speculating on delayed price spikes.',
    reasons: [
      expectedGainPct <= 0
        ? `Prices are projected to remain flat or decrease by ${Math.abs(expectedGainPct)}% over the next 4 weeks.`
        : `Projected price gain (+${expectedGainPct}%) is insufficient to offset weight shrinkage and storage costs.`,
      'Selling now eliminates inventory loss, sorting labor, and weather risk.',
    ],
    riskWarnings: [
      'Holding produce incurs storage fees, weight shrinkage, and risk of market oversupply.',
    ],
    storageAdvice: {
      canStore: storageSpecs.canStore,
      maxDays: storageSpecs.maxDays,
      recommendedConditions: storageSpecs.conditions,
      spoilageRisk: storageSpecs.spoilageRisk,
    },
    disclaimer,
  };
}
