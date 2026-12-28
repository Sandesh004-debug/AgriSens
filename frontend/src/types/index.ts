export type NepalRegion = 'Terai' | 'Hills' | 'Mountains';

export type NepalSeason = 'Kharif (Monsoon/Summer)' | 'Rabi (Winter)' | 'Zaid (Spring/Pre-Monsoon)';

export type SoilType = 'Alluvial' | 'Sandy Loam' | 'Clayey Loam' | 'Red Soil' | 'Black Soil' | 'Silty';

export interface SoilAndClimateInputs {
  nitrogen: number; // Raw dataset scale. Nutrient units are undocumented.
  phosphorus: number;
  potassium: number;
  ph: number; // 3.5 - 9.5
  soilType: SoilType;
  temperature: number; // °C
  humidity: number; // %
  rainfall: number; // mm in the form, source period unknown
  region: NepalRegion;
  season: NepalSeason;
  irrigation: 'Full Irrigation' | 'Partial / Rainfed' | 'Rainfed Only';
  district?: string;
  altitudeMeters?: number;
  mode?: 'core30' | 'all102';
}

export interface CropRecommendationItem {
  cropName: string;
  nepaliName: string;
  suitabilityScore: number; // 0 - 100%
  neighborAgreement: number; // Mode-specific ranking score retained for API compatibility
  rank: number;
  regionalSuitability: 'Represented in dataset' | 'Optimal' | 'Compatible' | 'Challenging' | 'Incompatible';
  seasonalSuitability: 'In Season' | 'Off Season' | 'Pre-Season Preparation' | 'Not available';
  soilCompatibility: string;
  waterRequirement: string;
  nutrientRequirement: {
    n: string;
    p: string;
    k: string;
  };
  reasons: string[];
  riskFactors: string[];
  agronomicTips: string[];
  estimatedYieldPerRopani: string; // e.g. "200-300 kg"
  growthDurationDays: number; // e.g. 90-120
}

export interface RecommendationResponse {
  success: boolean;
  timestamp: string;
  modelVersion: string;
  modelType: string;
  topRecommendations: CropRecommendationItem[];
  evaluatedCandidatesCount: number;
  inputSummary: SoilAndClimateInputs;
  validationNotice: string;
  featureSchema?: string;
  inputWarnings?: string[];
}

export interface CommodityPricePoint {
  frequency?: 'daily' | 'weekly' | 'monthly';
  product?: string;
  observationIds?: string[];
  observationCount?: number;
  date: string; // YYYY-MM-DD
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  sourceId?: string;
  sourceName?: string;
  sourceUrl?: string;
  sourceType?: 'official_live' | 'verified_historical_dataset';
  marketLocation?: string;
  unit?: string;
  collectedAt?: string;
  isRevision?: boolean;
}

export interface MarketSourceRecord {
  id: string;
  name: string;
  shortName: string;
  organization: string;
  url: string;
  type: 'official_api' | 'official_portal' | 'verified_historical_dataset';
  priority: number;
  status: 'active' | 'reference_only' | 'degraded' | 'unavailable';
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastPublicationDate?: string;
  lastError?: string;
  recordsIngested?: number;
  notes: string;
}

export interface ImmutableMarketObservation {
  rawProduct?: string;
  observationId: string;
  commodityId: string;
  commodityName: string;
  nepaliName: string;
  marketLocation: string;
  unit: string;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  publicationDate: string; // YYYY-MM-DD
  collectedAt: string; // ISO timestamp
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  sourceType: 'official_live' | 'verified_historical_dataset';
  isRevision: boolean;
  revisionOf?: string;
}

export interface CandidateModelMetrics {
  modelName: string;
  mae: number;
  rmse: number;
  mape: number;
  evaluationPoints: number;
  originsTested: number;
  isSelected: boolean;
}

export type ForecastAvailability =
  | 'available_live'
  | 'historical_only'
  | 'insufficient_recent_data'
  | 'insufficient_history';

export type MarketAlertBasis = 'actual_market_price' | 'ai_prediction' | 'data_quality';

export type MarketAlertType =
  | 'significant_increase'
  | 'significant_decrease'
  | 'unusual_volatility'
  | 'wide_price_spread'
  | 'stale_data'
  | 'missing_data'
  | 'forecast_surge'
  | 'forecast_drop';

export interface MarketFluctuationAlert {
  id: string;
  commodityId: string;
  commodityName: string;
  nepaliName: string;
  unit: string;
  marketLocation: string;
  type: MarketAlertType;
  basis: MarketAlertBasis;
  severity: 'info' | 'warning' | 'critical';
  currentPrice?: number;
  referencePrice?: number;
  pctChange?: number;
  spreadPct?: number;
  zScore?: number;
  observationDate?: string;
  sourceName: string;
  titleEn: string;
  titleNp: string;
  explanationEn: string;
  explanationNp: string;
  detectedAt: string;
}

export interface MarketVolatilityMetrics {
  spreadPct: number;
  changeVsPrevPct: number | null;
  changeVs4WkPct: number | null;
  rollingStdDev: number;
  avg4w: number | null;
  zScore: number | null;
  prevObservationDate: string | null;
}

export interface CommodityComparisonRow {
  id: string;
  name: string;
  nepaliName: string;
  unit: string;
  marketLocation: string;
  latestPrice: number;
  minPrice: number;
  maxPrice: number;
  spreadPct: number;
  latestDate: string;
  collectedAt: string;
  sourceName: string;
  sourceUrl: string;
  sourceType: 'official_live' | 'verified_historical_dataset';
  isFresh: boolean;
  daysSinceObservation: number;
  changeVsPrevPct: number | null;
  changeVs4WkPct: number | null;
  rollingStdDev: number;
  zScore: number | null;
  forecastAvailability: ForecastAvailability;
  forecastWeek4Price?: number;
  forecastWeek4Pct?: number;
  modelMape?: number;
  alertCount: number;
}

export interface ForecastPoint {
  date: string; // YYYY-MM-DD
  weekNumber: number; // 1 to 4
  predictedPrice: number;
  confidenceLower80: number;
  confidenceUpper80: number;
  confidenceLower95: number;
  confidenceUpper95: number;
  trend: 'UP' | 'DOWN' | 'STABLE';
  pctChangeFromLatest: number;
}

export type SellingRecommendationState =
  | 'POTENTIALLY_FAVORABLE'
  | 'CONSIDER_SELLING_NOW'
  | 'INSUFFICIENT_EVIDENCE';

export interface SellingAdvice {
  state: SellingRecommendationState;
  headline: string;
  suggestedAction: string;
  suggestedSellingWindow?: {
    startDate: string;
    endDate: string;
    expectedPrice: number;
    expectedGainPct: number;
  };
  reasons: string[];
  riskWarnings: string[];
  storageAdvice: {
    canStore: boolean;
    maxDays: number;
    recommendedConditions: string;
    spoilageRisk: 'Low' | 'Moderate' | 'High';
  };
  disclaimer: string;
}

export interface ForecastEvaluationMetrics {
  testStartDate?: string;
  testEndDate?: string;
  modelName: string;
  baselineName: string;
  evaluationAvailable: boolean;
  testedWeeks: number;
  modelMAE: number;
  modelRMSE: number;
  modelMAPE: number;
  baselineMAE: number;
  baselineRMSE: number;
  baselineMAPE: number;
  outperformsBaseline: boolean;
  sampleSize: number;
  originsTested?: number;
  evaluationPoints?: number;
  candidateMetrics?: CandidateModelMetrics[];
  dataGapDetected?: boolean;
  largestGapDays?: number;
  contiguousWeeksUsed?: number;
  trainStartDate?: string;
  trainEndDate?: string;
}

export interface ForecastResponse {
  commodityName: string;
  nepaliName: string;
  unit: string;
  marketName: string;
  marketLocation?: string;
  latestObservation: {
    date: string;
    price: number;
    minPrice: number;
    maxPrice: number;
    source: string;
    sourceUrl?: string;
    sourceType?: 'official_live' | 'verified_historical_dataset';
    retrievedAt: string;
    isFresh: boolean;
    daysSinceObservation: number;
    isFutureDate?: boolean;
    isMissing?: boolean;
  };
  historicalTrend: CommodityPricePoint[];
  forecasts: ForecastPoint[];
  forecastAvailability?: ForecastAvailability;
  forecastStatusReason?: string;
  recentLiveCount?: number;
  dataGapDetected?: boolean;
  gapSummary?: string;
  volatilityMetrics?: MarketVolatilityMetrics;
  alerts?: MarketFluctuationAlert[];
  historyRecordsCount?: number;
  revisionCount?: number;
  sellingAdvice: SellingAdvice;
  modelEvaluation: ForecastEvaluationMetrics;
  lastTrainedDate: string;
}

export interface ModelMetricsSummary {
  cropRecommendation: {
    modelVersion: string;
    datasetSize: number;
    classesCount: number;
    treeCount: number;
    validationAccuracy: number;
    validationSamples: number;
    validationSplit: string;
    features: string[];
    unavailableFeatures: string[];
    benchmarkAccuracy?: number;
    core30Accuracy?: number;
    core30Samples?: number;
    familyTop5Accuracy?: number;
    rankedListTop5Accuracy?: number;
    ppfStatus?: string;
  };
  marketForecasting: {
    modelVersion: string;
    observationStartDate: string;
    observationEndDate: string;
    datasetSize: number;
    supportedCommoditiesCount: number;
    testedHorizonWeeks: number;
    predictionMethod: string;
    selectionMethod: string;
  };
}

// ==========================================
// Weather Forecasting & Agro-Meteorology Types
// ==========================================

export interface WeatherLocationInfo {
  id: string;
  name: string;
  nepaliName: string;
  district: string;
  nepaliDistrict: string;
  province: string;
  nepaliProvince: string;
  region: NepalRegion;
  latitude: number;
  longitude: number;
  altitudeMeters: number;
  predominantSoil: SoilType;
  isGpsDetected?: boolean;
}

export interface CurrentWeatherState {
  temperature: number;
  apparentTemperature: number;
  relativeHumidity: number;
  precipitationMm: number;
  windSpeedKmh: number;
  windDirectionDegrees: number;
  cloudCoverPct: number;
  weatherCode: number;
  condition: string;
  nepaliCondition: string;
  iconName: string;
  sunriseTime: string;
  sunsetTime: string;
  isDay: boolean;
  soilMoistureStatus: string;
  dewPoint?: number;
}

export interface HourlyForecastItem {
  time: string; // ISO
  displayTime: string; // e.g. "06:00 AM"
  nepaliDisplayTime: string;
  temperature: number;
  apparentTemperature: number;
  precipitationMm: number;
  precipitationProbability: number;
  humidity: number;
  windSpeedKmh: number;
  weatherCode: number;
  condition: string;
  nepaliCondition: string;
  iconName: string;
  isDay: boolean;
}

export interface DailyForecastItem {
  date: string; // YYYY-MM-DD
  dayOfWeek: string;
  nepaliDayOfWeek: string;
  tempMax: number;
  tempMin: number;
  precipitationMm: number;
  precipitationProbability: number;
  humidity: number;
  windSpeedMaxKmh: number;
  weatherCode: number;
  condition: string;
  nepaliCondition: string;
  iconName: string;
  sunrise: string;
  sunset: string;
  advisory: string;
  nepaliAdvisory: string;
}

export type AgroAlertSeverity = 'critical' | 'warning' | 'caution' | 'normal';

export type AgroAlertType =
  | 'HEAVY_RAIN'
  | 'FLOOD_WATERLOGGING'
  | 'DROUGHT_DRY_SPELL'
  | 'EXTREME_HEAT'
  | 'FROST_COLD_SNAP'
  | 'STRONG_WINDS'
  | 'THUNDERSTORM'
  | 'FUNGAL_BLIGHT_RISK';

export interface AgroWeatherAlert {
  id: string;
  type: AgroAlertType;
  severity: AgroAlertSeverity;
  title: string;
  nepaliTitle: string;
  affectedLocation: string;
  expectedDuration: string;
  nepaliDuration: string;
  explanation: string;
  nepaliExplanation: string;
  precautionaryAction: string;
  nepaliPrecautionaryAction: string;
  isProviderOfficial: boolean; // distinguish provider official threshold vs agronomic advisory
}

export type OperationSuitabilityStatus = 'ideal' | 'caution' | 'unfavorable';

export interface FarmingOperationSuitability {
  id: 'sowing' | 'spraying' | 'tilling' | 'fertilizing' | 'harvesting' | 'irrigation';
  name: string;
  nepaliName: string;
  status: OperationSuitabilityStatus;
  statusLabelEn: string;
  statusLabelNp: string;
  reasonEn: string;
  reasonNp: string;
  actionGuidanceEn: string;
  actionGuidanceNp: string;
}

export interface CropSpecificWeatherAdvice {
  cropId: string;
  cropName: string;
  nepaliCropName: string;
  suitabilityOutlook: 'Favorable' | 'Manageable' | 'High Risk';
  nepaliOutlook: 'अनुकूल' | 'सचेत रहनुपर्ने' | 'उच्च जोखिम';
  rainfallImpact: string;
  nepaliRainfallImpact: string;
  temperatureImpact: string;
  nepaliTemperatureImpact: string;
  diseaseRisk: string;
  nepaliDiseaseRisk: string;
  keyActions: string[];
  nepaliKeyActions: string[];
  irrigationGuidance: string;
  nepaliIrrigationGuidance: string;
  sprayingWindow: string;
  nepaliSprayingWindow: string;
}

export interface WeatherForecastData {
  success: boolean;
  location: WeatherLocationInfo;
  current: CurrentWeatherState;
  hourly: HourlyForecastItem[];
  daily: DailyForecastItem[];
  rainfallSummary: {
    next24HoursMm: number;
    next7DaysMm: number;
    next14DaysMm: number;
    maxDailyRainfallMm: number;
    rainyDaysCount: number;
    drySpellDaysCount: number;
    hasHeavyRainWarning: boolean;
    hasDrySpellWarning: boolean;
    waterloggingRisk: 'Low' | 'Moderate' | 'High';
  };
  farmingSuitability: FarmingOperationSuitability[];
  alerts: AgroWeatherAlert[];
  cropAdvisories: CropSpecificWeatherAdvice[];
  lastUpdated: string;
  dataSource: string;
  isCached: boolean;
  forecastDaysAvailable: number;
}

// ==========================================
// Authentication & User Roles (Super Admin / Farmer)
// ==========================================
export type UserRole = 'farmer' | 'superadmin' | 'admin';
export type ColorTheme = 'light' | 'dark';

export interface FarmerRecord {
  id: string;
  farmerId: string; // Permanent Unique ID e.g. "AGR-2026-00001"
  name: string;
  email: string;
  phone: string;
  district: string;
  municipality?: string;
  region: 'Terai' | 'Hills' | 'Mountains';
  farmName: string;
  landAreaRopani: number; // e.g. 5.5 Ropani (or equivalent Bigha/Kattha)
  primaryCrops: string[];
  iotDeviceId?: string;
  preferredLanguage?: 'en' | 'ne';
  status: 'active' | 'inactive';
  registeredDate: string;
  notes?: string;
}

export type LandAreaUnit = 'Ropani' | 'Bigha' | 'Hectare';

export interface FarmerFarm {
  id: string;
  farmerId: string;
  name: string;
  location: string;
  province: string;
  district: string;
  municipality: string;
  region: NepalRegion;
  landArea: number;
  landAreaUnit: LandAreaUnit;
  soilType?: string;
  soilNotes?: string;
  latitude?: number;
  longitude?: number;
  primaryCrops: string[];
  iotDeviceId?: string;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FarmerCropStatus = 'planned' | 'growing' | 'harvested' | 'cancelled';

export interface FarmerCrop {
  id: string;
  farmerId: string;
  farmId: string;
  name: string;
  variety?: string;
  plantingDate: string;
  expectedHarvestDate?: string;
  landArea: number;
  status: FarmerCropStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FarmingTask {
  id: string;
  farmerId: string;
  farmId?: string;
  title: string;
  category: 'Planting' | 'Irrigation' | 'Fertilizer' | 'Harvest' | 'Other';
  dueDate: string;
  notes?: string;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FarmerNotification {
  id: string;
  farmerId: string;
  category: 'Weather' | 'Market' | 'Crop' | 'Sensor' | 'System';
  title: string;
  message: string;
  createdAt: string;
  readAt?: string;
  emailStatus?: 'sent' | 'failed' | 'not_configured';
}

export type FarmerPriceAlertCondition = 'rises_above' | 'drops_below' | 'selling_window';

export interface FarmerPriceAlert {
  id: string;
  farmerId: string;
  commodityId: string;
  commodityName: string;
  commodityNepaliName: string;
  unit: string;
  targetPrice: number;
  condition: FarmerPriceAlertCondition;
  active: boolean;
  lastConditionMet?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppUser {
  id: string;
  farmerId?: string; // Permanent Unique ID e.g. "AGR-2026-00001"
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  assignedDistrict?: string;
  municipality?: string;
  region?: 'Terai' | 'Hills' | 'Mountains';
  farmName?: string;
  avatar?: string;
  createdAt?: string;
  landAreaRopani?: number;
  primaryCrops?: string[];
  iotDeviceId?: string;
  preferredLanguage?: 'en' | 'ne';
}

// ==========================================
// Farm Diary & Operation Logging
// ==========================================
export type FarmActivityType =
  | 'Ploughing / Land Prep'
  | 'Seed Sowing / Transplanting'
  | 'Manure & Fertilizer Application'
  | 'Weeding & Intercultural'
  | 'Irrigation / Watering'
  | 'Pest / Disease Spraying'
  | 'Harvesting & Threshing'
  | 'Post-Harvest Curing & Storage';

export interface FarmDiaryEntry {
  id: string;
  farmerId: string;
  date: string; // YYYY-MM-DD
  activityType: FarmActivityType;
  cropName: string;
  plotName: string;
  costNpr?: number;
  laborCount?: number;
  notes: string;
  createdAt: string;
}

// ==========================================
// Saved Predictions & Agronomic Bookmarks
// ==========================================
export interface SavedPrediction {
  id: string;
  farmerId: string;
  type: 'crop_plan' | 'market_forecast';
  title: string;
  date: string;
  district: string;
  summary: string;
  details: Record<string, unknown>;
  createdAt: string;
}

// ==========================================
// NDVI Satellite Vegetation Monitoring Types
// ==========================================
export type VegetationCondition =
  | 'Dense Healthy Canopy'
  | 'Moderate Green Cover'
  | 'Sparse / Stressed Vegetation'
  | 'Bare Soil / Low Biomass'
  | 'Water / Saturated Wetland';

export interface NDVIDataPoint {
  date: string; // YYYY-MM-DD
  ndviValue: number; // -1.0 to +1.0
  condition: VegetationCondition;
  redBandReflectance: number; // e.g. 0.08
  nirBandReflectance: number; // e.g. 0.62
  soilMoistureProxyPct: number; // estimated moisture from NDWI/NDVI
  vegetationCoverPct: number;
  cloudCoveragePct: number;
}

export interface NDVIStatusResponse {
  district: string;
  municipality: string;
  region: 'Terai' | 'Hills' | 'Mountains';
  currentNDVI: number;
  condition: VegetationCondition;
  satelliteSource: string; // e.g. "Sentinel-2 MultiSpectral Instrument (MSI) / NOAA AVHRR"
  observationDate: string;
  cloudCoveragePct: number;
  droughtStressRisk: 'Low' | 'Moderate' | 'High';
  biomassIndex: string;
  agronomicInterpretationEn: string;
  agronomicInterpretationNp: string;
  historicalTrend: NDVIDataPoint[];
  spatialResolution: string; // e.g. "10m Ground Sample Distance"
}

// ==========================================
// Technology Acceptance Model (TAM) Usability Evaluation
// ==========================================
export interface TAMSurveyQuestion {
  id: string;
  dimension: 'Perceived Usefulness (PU)' | 'Perceived Ease of Use (PEU)' | 'Behavioral Intention (BI)';
  questionEn: string;
  questionNp: string;
}

export interface TAMSurveyResponse {
  id: string;
  farmerRole: 'Smallholder Farmer' | 'Commercial Grower' | 'Agricultural Officer' | 'Agronomy Student';
  district: string;
  timestamp: string;
  scores: { pu: number; peu: number; bi: number };
}

export interface TAMAggregateMetrics {
  totalRespondents: number;
  farmerResponses: number;
  puAverage: number | null;
  peuAverage: number | null;
  biAverage: number | null;
  dimensionBreakdown: {
    dimension: string;
    meanScore: number | null;
    stdDev: number | null;
  }[];
}


// ==========================================
// IoT Soil Sensing & Telemetry Platform Types
// ==========================================
export type IoTDeviceStatus = 'online' | 'standby' | 'offline' | 'calibrating';
export type IoTProtocol = 'MQTT' | 'HTTP_REST' | 'WebSocket' | 'LoRaWAN';

export interface SoilTelemetryReading {
  timestamp: string;
  readingId?: string;
  measuredAt?: string | null;
  receivedAt?: string;
  source?: 'hardware' | 'wokwi' | 'simulator' | 'demo';
  quality?: 'simulated' | 'unverified';
  airTemperature?: number | null;
  humidity?: number | null;
  nitrogen: number | null; // N (mg/kg or kg/ha)
  phosphorus: number | null; // P (mg/kg or kg/ha)
  potassium: number | null; // K (mg/kg or kg/ha)
  ph: number | null; // 3.5 - 9.0
  soilMoisture: number | null; // percentage % (0 - 100)
  soilTemperature: number | null; // °C
  electricalConductivityUsCm?: number | null; // EC µS/cm (salinity)
  batteryPct?: number | null; // %
}

export interface IoTSensorNode {
  deviceId: string; // e.g. "AGRI-ESP32-NODE-01"
  name: string;
  locationDistrict: string;
  zone: 'Terai' | 'Hills' | 'Mountains';
  status: IoTDeviceStatus;
  protocol: IoTProtocol;
  firmwareVersion: string;
  hardwareChip: string; // e.g. "ESP32-WROOM-32 / NPK Optical Sensor RS485"
  source: SoilTelemetryReading['source'];
  lastPingTime: string | null;
  telemetry: SoilTelemetryReading | null;
  farmId?: string | null;
}
