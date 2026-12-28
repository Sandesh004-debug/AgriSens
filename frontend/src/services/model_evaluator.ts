import { ModelMetricsSummary } from '../types';

export const ML4_BENCHMARK: ModelMetricsSummary = {
  // Fixed offline ML-4 snapshot. See ml/results/ML4 and npm run ml4:verify.
  cropRecommendation: {
    modelVersion: 'v4.1-Nepal-Random-Forest-GaussianNB-Ensemble-ML4',
    datasetSize: 10200,
    classesCount: 102,
    treeCount: 75,
    validationAccuracy: 39.19,
    validationSamples: 2026,
    validationSplit: 'Deterministic stratified 80/20 holdout by region and crop class',
    features: ['Nitrogen (N)', 'Phosphorus (P)', 'Potassium (K)', 'Temperature', 'Humidity', 'pH', 'Rainfall', 'Region'],
    unavailableFeatures: ['Season', 'Soil texture', 'Irrigation', 'Yield', 'District', 'Altitude', 'Planting month'],
    rankedListTop5Accuracy: 77.15,
    core30Accuracy: 92.27,
    core30Samples: 750,
    familyTop5Accuracy: 86.77,
    ppfStatus: 'The 102-label model missed the 85% first-choice target. Core 30 and the 74-group ranking are separate tasks.',
  },
  marketForecasting: {
    modelVersion: 'v2.1-Nepal-Hybrid-ARIMA-LSTM-ETS',
    observationStartDate: '2013-07-25',
    observationEndDate: '2021-05-12',
    datasetSize: 181176,
    supportedCommoditiesCount: 102,
    testedHorizonWeeks: 4,
    predictionMethod:
      'Gap-checked weekly aggregated prices evaluated across Hybrid ARIMA-LSTM, Damped Holt ETS, 52-week seasonal naive, and last-price baseline',
    selectionMethod:
      'Rolling validation selects the model with the lowest mean absolute percentage error (MAPE). The final four weeks are held back for testing.',
  },
};

export const ML4_COMPARISON = {
  fullTop3: 65.79, forestTop1: 37.22, gaussianTop1: 39.29,
  products: 96, selectedMAPE: 25.59, lastPriceMAPE: 24.62, hybridMAPE: 25.92,
  belowTen: 42,
};

// Reviewed ML-5 snapshot. npm run ml5:verify checks it against saved predictions.
export const ML5_COMPARISON = {
  fullTop3: 65.99, fiveFoldTop1: 40.80, previousFiveFoldTop1: 40.27,
  products: 96, selectedMAPE: 24.93, lastPriceMAPE: 24.62, belowTen: 43,
};

export const ML5_BENCHMARK: ModelMetricsSummary = {
  cropRecommendation: {
    ...ML4_BENCHMARK.cropRecommendation,
    modelVersion: 'v5.0-Nepal-Regularized-GaussianNB-ML5',
    treeCount: 0,
    validationAccuracy: 39.39,
    rankedListTop5Accuracy: 77.84,
  },
  marketForecasting: {
    ...ML4_BENCHMARK.marketForecasting,
    modelVersion: 'v3.0-Nepal-Guarded-Weekly-ML5',
    predictionMethod: 'Last price, weighted median reversion, ARIMA-LSTM, damped Holt and seasonal naive',
    selectionMethod: 'Rolling validation compares repeating the last price with a gradual return to the weighted median. A more complex forecast must reduce validation MAPE by over 15% across at least three validation windows. The last four weeks are held back for testing.',
  },
};

export const ML6_COMPARISON = {
  fullTop3: 66.88, fiveFoldTop1: 42.51, previousFiveFoldTop1: ML5_COMPARISON.fiveFoldTop1,
  products: 96, selectedMAPE: 22.69, lastPriceMAPE: 24.62, belowTen: 44,
};

export const EVALUATION_BENCHMARK_DATA: ModelMetricsSummary = {
  cropRecommendation: {
    ...ML5_BENCHMARK.cropRecommendation,
    modelVersion: 'v6.0-Nepal-Adaptive-NaiveBayes-ML6',
    validationAccuracy: 41.51,
    rankedListTop5Accuracy: 78.04,
  },
  marketForecasting: {
    ...ML5_BENCHMARK.marketForecasting,
    modelVersion: 'v4.0-Nepal-Volatility-Weekly-ML6',
    predictionMethod: 'Volatility-adjusted median, last price, ARIMA-LSTM, damped Holt and seasonal naive',
    selectionMethod: 'The default forecast combines recent price changes, the median and volatility. Alternatives need at least three validation windows and an error reduction above 15%. The final four weeks are reserved for testing.',
  },
};
