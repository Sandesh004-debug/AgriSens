import type {
  CommodityPricePoint,
  FarmerPriceAlertCondition,
  ForecastAvailability,
  ForecastPoint,
  MarketFluctuationAlert,
  MarketVolatilityMetrics,
  SellingRecommendationState,
} from '../../frontend/src/types';
import { signedDayDifference } from './market_sources';

const MAX_MARKET_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SIGNIFICANT_STEP_CHANGE_PCT = 15;
const SIGNIFICANT_4WK_CHANGE_PCT = 20;
const WIDE_SPREAD_PCT = 35;
const ANOMALY_ZSCORE_THRESHOLD = 2.0;
const FORECAST_SWING_ALERT_PCT = 12;

export function isMarketObservationFresh(observedDate: string, now = Date.now()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(observedDate)) return false;
  const observedAt = Date.parse(`${observedDate}T00:00:00.000Z`);
  const age = now - observedAt;
  return Number.isFinite(observedAt) && age >= 0 && age <= MAX_MARKET_AGE_MS;
}

export function isPriceAlertConditionMet(
  condition: FarmerPriceAlertCondition,
  targetPrice: number,
  currentPrice: number,
  sellingAdviceState?: SellingRecommendationState,
): boolean {
  if (!Number.isFinite(currentPrice)) return false;
  switch (condition) {
    case 'rises_above':
      return currentPrice > targetPrice;
    case 'drops_below':
      return currentPrice < targetPrice;
    case 'selling_window':
      return sellingAdviceState === 'POTENTIALLY_FAVORABLE' ||
        sellingAdviceState === 'CONSIDER_SELLING_NOW';
  }
}

/**
 * Computes transparent volatility & change metrics strictly from real observations.
 * Avoids comparing across large multi-year gaps.
 */
export function computePriceVolatility(series: CommodityPricePoint[]): MarketVolatilityMetrics {
  const latest = series.at(-1);
  if (!latest || !Number.isFinite(latest.avgPrice) || latest.avgPrice <= 0) {
    return {
      spreadPct: 0,
      changeVsPrevPct: null,
      changeVs4WkPct: null,
      rollingStdDev: 0,
      avg4w: null,
      zScore: null,
      prevObservationDate: null,
    };
  }

  const spreadPct = Number(
    (((latest.maxPrice - latest.minPrice) / latest.avgPrice) * 100).toFixed(1),
  );

  // Only compare with prior observation when gap <= 7 days (prevents misleading cross-year % jumps)
  const prev = series.length >= 2 ? series[series.length - 2] : undefined;
  const prevGap = prev ? signedDayDifference(prev.date, latest.date) : null;
  const changeVsPrevPct =
    prev && prev.avgPrice > 0 && prevGap !== null && prevGap >= 0 && prevGap <= 7
      ? Number((((latest.avgPrice - prev.avgPrice) / prev.avgPrice) * 100).toFixed(1))
      : null;

  // Gather contiguous recent observations ending at `latest` (max 7 days between adjacent points)
  const recentContiguous: CommodityPricePoint[] = [latest];
  for (let i = series.length - 2; i >= 0 && recentContiguous.length < 29; i--) {
    const gap = signedDayDifference(series[i].date, recentContiguous[0].date);
    if (gap === null || gap < 0 || gap > 7) break;
    recentContiguous.unshift(series[i]);
  }

  // Find observation exactly 4 weeks ago within the contiguous window
  let ref4Wk: CommodityPricePoint | undefined;
  for (let i = recentContiguous.length - 2; i >= 0; i--) {
    const d = signedDayDifference(recentContiguous[i].date, latest.date);
    if (d !== null && d === 28) {
      ref4Wk = recentContiguous[i];
      break;
    }
  }
  const changeVs4WkPct =
    ref4Wk && ref4Wk.avgPrice > 0
      ? Number((((latest.avgPrice - ref4Wk.avgPrice) / ref4Wk.avgPrice) * 100).toFixed(1))
      : null;

  // Compute trailing mean, std dev, and z-score on prior contiguous observations (excluding latest for anomaly check)
  const baselinePoints = recentContiguous.slice(0, -1).slice(-12);
  let rollingStdDev = 0;
  let avg4w: number | null = null;
  let zScore: number | null = null;

  const recent4 = recentContiguous.slice(-4);
  if (recent4.length === 4 && signedDayDifference(recent4[0].date, latest.date) === 21) {
    avg4w = Number(
      (recent4.reduce((sum, p) => sum + p.avgPrice, 0) / recent4.length).toFixed(2),
    );
  }

  if (baselinePoints.length >= 5) {
    const values = baselinePoints.map((p) => p.avgPrice);
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    const variance =
      values.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / values.length;
    rollingStdDev = Number(Math.sqrt(variance).toFixed(2));
    if (rollingStdDev >= 0.5) {
      zScore = Number(((latest.avgPrice - mean) / rollingStdDev).toFixed(2));
    }
  }

  return {
    spreadPct,
    changeVsPrevPct,
    changeVs4WkPct,
    rollingStdDev,
    avg4w,
    zScore,
    prevObservationDate:
      prev && prevGap !== null && prevGap >= 0 && prevGap <= 7 ? prev.date : null,
  };
}

export interface DetectAlertsInput {
  commodityId: string;
  commodityName: string;
  nepaliName: string;
  unit: string;
  marketLocation: string;
  series: CommodityPricePoint[];
  forecasts: ForecastPoint[];
  forecastAvailability: ForecastAvailability;
  sourceName: string;
  isFresh: boolean;
  daysSinceObservation: number;
  volatility?: MarketVolatilityMetrics;
  nowIso?: string;
}

/**
 * Detects real-world price movements, unusual fluctuations, data quality issues,
 * and AI-forecasted swings — ALWAYS labeling the basis clearly.
 */
export function detectMarketAlerts(input: DetectAlertsInput): MarketFluctuationAlert[] {
  const alerts: MarketFluctuationAlert[] = [];
  const detectedAt = input.nowIso ?? new Date().toISOString();
  const latest = input.series.at(-1);

  if (!latest || !Number.isFinite(latest.avgPrice) || latest.avgPrice <= 0) {
    alerts.push({
      id: `${input.commodityId}:missing_data`,
      commodityId: input.commodityId,
      commodityName: input.commodityName,
      nepaliName: input.nepaliName,
      unit: input.unit,
      marketLocation: input.marketLocation,
      type: 'missing_data',
      basis: 'data_quality',
      severity: 'critical',
      sourceName: input.sourceName,
      titleEn: 'Market price data unavailable',
      titleNp: 'बजार मूल्य तथ्यांक उपलब्ध छैन',
      explanationEn: 'No valid official price record is available. AgriSense will not substitute fake estimates.',
      explanationNp: 'मान्य आधिकारिक मूल्य उपलब्ध छैन। AgriSense ले काल्पनिक अनुमान देखाउँदैन।',
      detectedAt,
    });
    return alerts;
  }

  const vol = input.volatility ?? computePriceVolatility(input.series);

  // 1. Data freshness / staleness alert
  if (!input.isFresh) {
    alerts.push({
      id: `${input.commodityId}:stale_data:${latest.date}`,
      commodityId: input.commodityId,
      commodityName: input.commodityName,
      nepaliName: input.nepaliName,
      unit: input.unit,
      marketLocation: input.marketLocation,
      type: 'stale_data',
      basis: 'data_quality',
      severity: input.daysSinceObservation > 30 ? 'warning' : 'info',
      currentPrice: latest.avgPrice,
      observationDate: latest.date,
      sourceName: input.sourceName,
      titleEn:
        input.daysSinceObservation < 0
          ? 'Observation date anomaly detected'
          : `Outdated quote (${input.daysSinceObservation} days old)`,
      titleNp:
        input.daysSinceObservation < 0
          ? 'अवलोकन मितिमा त्रुटि देखियो'
          : `पुरानो मूल्य (${input.daysSinceObservation} दिन पुरानो)`,
      explanationEn:
        input.daysSinceObservation < 0
          ? `Recorded date ${latest.date} is ahead of today and cannot be treated as a live quote.`
          : `Last verified price is from ${latest.date} (${input.sourceName}). Do not treat this as today's live market price.`,
      explanationNp:
        input.daysSinceObservation < 0
          ? `अवलोकन मिति ${latest.date} भविष्यमा भएकाले यसलाई प्रत्यक्ष मूल्य मान्न मिल्दैन।`
          : `पछिल्लो प्रमाणित मूल्य ${latest.date} को हो (${input.sourceName})। यसलाई आजको प्रत्यक्ष बजार मूल्य नठान्नुहोस्।`,
      detectedAt,
    });
  }

  // 2. Actual price step increase / decrease (relative to previous contiguous observation)
  if (vol.changeVsPrevPct !== null && vol.prevObservationDate) {
    const prevPoint = input.series.find((p) => p.date === vol.prevObservationDate);
    if (vol.changeVsPrevPct >= SIGNIFICANT_STEP_CHANGE_PCT) {
      alerts.push({
        id: `${input.commodityId}:sig_inc:${latest.date}`,
        commodityId: input.commodityId,
        commodityName: input.commodityName,
        nepaliName: input.nepaliName,
        unit: input.unit,
        marketLocation: input.marketLocation,
        type: 'significant_increase',
        basis: 'actual_market_price',
        severity: vol.changeVsPrevPct >= 25 ? 'critical' : 'warning',
        currentPrice: latest.avgPrice,
        referencePrice: prevPoint?.avgPrice,
        pctChange: vol.changeVsPrevPct,
        observationDate: latest.date,
        sourceName: input.sourceName,
        titleEn: `Significant price jump (+${vol.changeVsPrevPct}%)`,
        titleNp: `उल्लेख्य मूल्य वृद्धि (+${vol.changeVsPrevPct}%)`,
        explanationEn: `Actual wholesale average rose from Rs ${prevPoint?.avgPrice ?? '—'} (${vol.prevObservationDate}) to Rs ${latest.avgPrice}/${input.unit} (${latest.date}).`,
        explanationNp: `वास्तविक थोक औसत मूल्य रु ${prevPoint?.avgPrice ?? '—'} (${vol.prevObservationDate}) बाट बढेर रु ${latest.avgPrice}/${input.unit} (${latest.date}) पुगेको छ।`,
        detectedAt,
      });
    } else if (vol.changeVsPrevPct <= -SIGNIFICANT_STEP_CHANGE_PCT) {
      alerts.push({
        id: `${input.commodityId}:sig_dec:${latest.date}`,
        commodityId: input.commodityId,
        commodityName: input.commodityName,
        nepaliName: input.nepaliName,
        unit: input.unit,
        marketLocation: input.marketLocation,
        type: 'significant_decrease',
        basis: 'actual_market_price',
        severity: vol.changeVsPrevPct <= -25 ? 'critical' : 'warning',
        currentPrice: latest.avgPrice,
        referencePrice: prevPoint?.avgPrice,
        pctChange: vol.changeVsPrevPct,
        observationDate: latest.date,
        sourceName: input.sourceName,
        titleEn: `Significant price drop (${vol.changeVsPrevPct}%)`,
        titleNp: `उल्लेख्य मूल्य गिरावट (${vol.changeVsPrevPct}%)`,
        explanationEn: `Actual wholesale average fell from Rs ${prevPoint?.avgPrice ?? '—'} (${vol.prevObservationDate}) to Rs ${latest.avgPrice}/${input.unit} (${latest.date}).`,
        explanationNp: `वास्तविक थोक औसत मूल्य रु ${prevPoint?.avgPrice ?? '—'} (${vol.prevObservationDate}) बाट घटेर रु ${latest.avgPrice}/${input.unit} (${latest.date}) भएको छ।`,
        detectedAt,
      });
    }
  } else if (vol.changeVs4WkPct !== null && Math.abs(vol.changeVs4WkPct) >= SIGNIFICANT_4WK_CHANGE_PCT) {
    const isUp = vol.changeVs4WkPct > 0;
    alerts.push({
      id: `${input.commodityId}:4wk_${isUp ? 'inc' : 'dec'}:${latest.date}`,
      commodityId: input.commodityId,
      commodityName: input.commodityName,
      nepaliName: input.nepaliName,
      unit: input.unit,
      marketLocation: input.marketLocation,
      type: isUp ? 'significant_increase' : 'significant_decrease',
      basis: 'actual_market_price',
      severity: 'warning',
      currentPrice: latest.avgPrice,
      pctChange: vol.changeVs4WkPct,
      observationDate: latest.date,
      sourceName: input.sourceName,
      titleEn: `4-week actual price ${isUp ? 'surge' : 'drop'} (${isUp ? '+' : ''}${vol.changeVs4WkPct}%)`,
      titleNp: `४ हप्तामा वास्तविक मूल्य ${isUp ? 'वृद्धि' : 'गिरावट'} (${isUp ? '+' : ''}${vol.changeVs4WkPct}%)`,
      explanationEn: `Observed price changed ${isUp ? '+' : ''}${vol.changeVs4WkPct}% compared to 4 weeks earlier.`,
      explanationNp: `करिब ४ हप्ता अघिको तुलनामा वास्तविक मूल्य ${isUp ? '+' : ''}${vol.changeVs4WkPct}% परिवर्तन भएको छ।`,
      detectedAt,
    });
  }

  // 3. Unusual statistical fluctuation (z-score on trailing contiguous window)
  if (vol.zScore !== null && Math.abs(vol.zScore) >= ANOMALY_ZSCORE_THRESHOLD) {
    alerts.push({
      id: `${input.commodityId}:volatility:${latest.date}`,
      commodityId: input.commodityId,
      commodityName: input.commodityName,
      nepaliName: input.nepaliName,
      unit: input.unit,
      marketLocation: input.marketLocation,
      type: 'unusual_volatility',
      basis: 'actual_market_price',
      severity: Math.abs(vol.zScore) >= 2.8 ? 'critical' : 'warning',
      currentPrice: latest.avgPrice,
      zScore: vol.zScore,
      observationDate: latest.date,
      sourceName: input.sourceName,
      titleEn: `Unusual price fluctuation (z-score ${vol.zScore})`,
      titleNp: `असामान्य मूल्य उतारचढाव (z-score ${vol.zScore})`,
      explanationEn: `Current actual price (Rs ${latest.avgPrice}) deviates ${Math.abs(vol.zScore)} standard deviations from its recent trailing average.`,
      explanationNp: `हालको वास्तविक मूल्य (रु ${latest.avgPrice}) पछिल्लो औसतभन्दा ${Math.abs(vol.zScore)} मानक विचलनले फरक छ।`,
      detectedAt,
    });
  }

  // 4. Wide intraday min-max wholesale spread
  if (vol.spreadPct >= WIDE_SPREAD_PCT) {
    alerts.push({
      id: `${input.commodityId}:spread:${latest.date}`,
      commodityId: input.commodityId,
      commodityName: input.commodityName,
      nepaliName: input.nepaliName,
      unit: input.unit,
      marketLocation: input.marketLocation,
      type: 'wide_price_spread',
      basis: 'actual_market_price',
      severity: vol.spreadPct >= 50 ? 'warning' : 'info',
      currentPrice: latest.avgPrice,
      spreadPct: vol.spreadPct,
      observationDate: latest.date,
      sourceName: input.sourceName,
      titleEn: `Wide wholesale price spread (${vol.spreadPct}%)`,
      titleNp: `थोक मूल्यमा ठूलो अन्तर (${vol.spreadPct}%)`,
      explanationEn: `Min–Max ranged from Rs ${latest.minPrice} to Rs ${latest.maxPrice}/${input.unit} on ${latest.date} — grade/quality matters when selling.`,
      explanationNp: `${latest.date} मा न्यूनतम रु ${latest.minPrice} देखि अधिकतम रु ${latest.maxPrice}/${input.unit} सम्म रह्यो — गुणस्तर अनुसार मूल्य फरक हुन सक्छ।`,
      detectedAt,
    });
  }

  // 5. AI Prediction alerts — ONLY when forecasts exist and strictly labeled 'ai_prediction'
  if (
    input.forecasts.length > 0 &&
    input.forecastAvailability === 'available_live' && input.isFresh
  ) {
    const peak = input.forecasts.reduce((best, f) =>
      Math.abs(f.pctChangeFromLatest) > Math.abs(best.pctChangeFromLatest) ? f : best,
    );
    if (peak.pctChangeFromLatest >= FORECAST_SWING_ALERT_PCT) {
      alerts.push({
        id: `${input.commodityId}:forecast_surge:w${peak.weekNumber}:${peak.date}`,
        commodityId: input.commodityId,
        commodityName: input.commodityName,
        nepaliName: input.nepaliName,
        unit: input.unit,
        marketLocation: input.marketLocation,
        type: 'forecast_surge',
        basis: 'ai_prediction',
        severity: 'info',
        currentPrice: peak.predictedPrice,
        referencePrice: latest.avgPrice,
        pctChange: peak.pctChangeFromLatest,
        observationDate: peak.date,
        sourceName: 'AgriSense AI Forecast (not actual market price)',
        titleEn: `AI Forecast: +${peak.pctChangeFromLatest}% projected by Week ${peak.weekNumber}`,
        titleNp: `AI पूर्वानुमान: हप्ता ${peak.weekNumber} सम्म +${peak.pctChangeFromLatest}% सम्भावना`,
        explanationEn: `Statistical projection estimates Rs ${peak.predictedPrice}/${input.unit} (80% range: Rs ${peak.confidenceLower80}–${peak.confidenceUpper80}). This is a model estimate, not a guaranteed live quote.`,
        explanationNp: `सांख्यिकीय पूर्वानुमानले रु ${peak.predictedPrice}/${input.unit} (८०% दायरा: रु ${peak.confidenceLower80}–${peak.confidenceUpper80}) अनुमान गरेको छ। यो वास्तविक बजार मूल्य होइन।`,
        detectedAt,
      });
    } else if (peak.pctChangeFromLatest <= -FORECAST_SWING_ALERT_PCT) {
      alerts.push({
        id: `${input.commodityId}:forecast_drop:w${peak.weekNumber}:${peak.date}`,
        commodityId: input.commodityId,
        commodityName: input.commodityName,
        nepaliName: input.nepaliName,
        unit: input.unit,
        marketLocation: input.marketLocation,
        type: 'forecast_drop',
        basis: 'ai_prediction',
        severity: 'info',
        currentPrice: peak.predictedPrice,
        referencePrice: latest.avgPrice,
        pctChange: peak.pctChangeFromLatest,
        observationDate: peak.date,
        sourceName: 'AgriSense AI Forecast (not actual market price)',
        titleEn: `AI Forecast: ${peak.pctChangeFromLatest}% projected by Week ${peak.weekNumber}`,
        titleNp: `AI पूर्वानुमान: हप्ता ${peak.weekNumber} सम्म ${peak.pctChangeFromLatest}% सम्भावना`,
        explanationEn: `Statistical projection estimates Rs ${peak.predictedPrice}/${input.unit} (80% range: Rs ${peak.confidenceLower80}–${peak.confidenceUpper80}). Verify current mandi rates before acting.`,
        explanationNp: `सांख्यिकीय पूर्वानुमानले रु ${peak.predictedPrice}/${input.unit} (८०% दायरा: रु ${peak.confidenceLower80}–${peak.confidenceUpper80}) अनुमान गरेको छ। निर्णय लिनुअघि बजार दर पुष्टि गर्नुहोस्।`,
        detectedAt,
      });
    }
  }

  return alerts;
}
