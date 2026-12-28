import { RetailPrices } from './RetailPrices';
import React, { useState, useEffect, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  HelpCircle,
  ShieldAlert,
  Archive,
  BarChart2,
  ExternalLink,
  ChevronRight,
  Info,
  Bell,
  BellRing,
  X,
  Trash2,
  Check,
  Eye,
  EyeOff,
  Download,
  FileSpreadsheet,
  FileText,
  Truck,
  Database,
  Scale,
  Cloud,
  Activity,
  History,
  ShieldCheck,
} from 'lucide-react';
import { Language, TRANSLATIONS } from '../data/translations';
import {
  CommodityComparisonRow,
  ForecastResponse,
  ImmutableMarketObservation,
  MarketAlertBasis,
  MarketFluctuationAlert,
  MarketSourceRecord,
  SellingRecommendationState,
} from '../types';

interface MarketIntelligenceProps {
  lang: Language;
  onOpenModelModal: () => void;
  initialCommodityId?: string;
  priceAlertsEnabled?: boolean;
}

interface CommodityOption {
  id: string;
  name: string;
  nepaliName: string;
  unit: string;
  latestPrice: number;
  minPrice?: number;
  maxPrice?: number;
  latestDate: string;
  sourceName?: string;
  sourceType?: 'official_live' | 'verified_historical_dataset';
  marketLocation?: string;
  isFresh?: boolean;
  daysSinceObservation?: number;
  storageType: string;
  spoilageRisk: string;
}

interface MarketStatusSummary {
  dataSource: string;
  lastUpdated: string;
  lastObservationDate: string;
  totalCommoditiesTracked: number;
  liveCommoditiesCount?: number;
  immutableRecordsCount?: number;
  revisionsCount?: number;
  datasetLatestDate?: string;
  recentLogs: Array<{
    retrievedAt: string;
    date: string;
    recordsCount: number;
    rejectedCount?: number;
    revisionsCount?: number;
    unmatchedCount?: number;
    sourceId?: string;
    status: string;
  }>;
}

interface AwsStatusSummary {
  mode: string;
  liveAwsDeployed: boolean;
  budgetPolicy: string;
  templatePath: string;
  lambdaHandlerPath: string;
  guidePath: string;
  services: Array<{ name: string; tier: string; usage: string }>;
}

interface CommodityHistoryPayload {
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
    recentWeeklyTail: Array<{
      date: string;
      minPrice: number;
      maxPrice: number;
      avgPrice: number;
      sourceName?: string;
      sourceType?: string;
      collectedAt?: string;
    }>;
  };
}

export interface CropPriceAlert {
  id: string;
  commodityId: string;
  commodityName: string;
  commodityNepaliName?: string;
  targetPrice: number;
  condition: 'rises_above' | 'drops_below' | 'selling_window';
  active: boolean;
  createdAt: string;
}

type DashboardTab = 'overview' | 'compare' | 'alerts' | 'sources';

const isCropPriceAlert = (value: unknown): value is CropPriceAlert => {
  if (!value || typeof value !== 'object') return false;
  const alert = value as Partial<CropPriceAlert>;
  return (
    typeof alert.id === 'string' &&
    typeof alert.commodityId === 'string' &&
    typeof alert.commodityName === 'string' &&
    typeof alert.targetPrice === 'number' &&
    (alert.condition === 'rises_above' ||
      alert.condition === 'drops_below' ||
      alert.condition === 'selling_window') &&
    typeof alert.active === 'boolean' &&
    typeof alert.createdAt === 'string'
  );
};

interface PriceAlertApiResponse {
  success?: boolean;
  error?: string;
  alerts?: unknown;
  alert?: unknown;
}

async function readPriceAlertResponse(response: Response): Promise<PriceAlertApiResponse> {
  const data = (await response.json()) as PriceAlertApiResponse;
  if (!response.ok || data.success !== true) {
    throw new Error(data.error || `Price alert request failed (HTTP ${response.status}).`);
  }
  return data;
}

function formatIsoShort(value: string | undefined | null): string {
  if (!value) return 'Not recorded';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function escapeCsv(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch,
  );
}

const DEFAULT_COMPARE_IDS = ['tomato-big', 'potato-red', 'onion-green', 'cauli-local', 'rice', 'maize'];

export const MarketIntelligence: React.FC<MarketIntelligenceProps> = ({
  lang,
  onOpenModelModal,
  initialCommodityId,
  priceAlertsEnabled = false,
}) => {
  const t = TRANSLATIONS[lang];
  const isNp = lang === 'ne';

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [commodities, setCommodities] = useState<CommodityOption[]>([]);
  const [selectedCommodityId, setSelectedCommodityId] = useState<string>(
    initialCommodityId || 'tomato-big',
  );
  const [commoditySearch, setCommoditySearch] = useState<string>('');
  const [forecastData, setForecastData] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [commodityError, setCommodityError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncToast, setSyncToast] = useState<{ msg: string; success: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Extended market intelligence state
  const [sources, setSources] = useState<MarketSourceRecord[]>([]);
  const [marketStatus, setMarketStatus] = useState<MarketStatusSummary | null>(null);
  const [awsStatus, setAwsStatus] = useState<AwsStatusSummary | null>(null);
  const [marketAlerts, setMarketAlerts] = useState<MarketFluctuationAlert[]>([]);
  const [alertBasisFilter, setAlertBasisFilter] = useState<'all' | MarketAlertBasis>('all');
  const [compareIds, setCompareIds] = useState<string[]>(DEFAULT_COMPARE_IDS);
  const [comparisons, setComparisons] = useState<CommodityComparisonRow[]>([]);
  const [compareLoading, setCompareLoading] = useState<boolean>(false);
  const [historyAudit, setHistoryAudit] = useState<CommodityHistoryPayload | null>(null);

  // Price Alert Subscription State
  const [isAlertModalOpen, setIsAlertModalOpen] = useState<boolean>(false);
  const [showTooltip, setShowTooltip] = useState<boolean>(false);
  const [showHistoricalTrend, setShowHistoricalTrend] = useState<boolean>(true);
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);

  const [alertCommodityId, setAlertCommodityId] = useState<string>('tomato-big');
  const [alertTargetPrice, setAlertTargetPrice] = useState<number>(95);
  const [alertCondition, setAlertCondition] = useState<
    'rises_above' | 'drops_below' | 'selling_window'
  >('rises_above');
  const [alertSuccessMsg, setAlertSuccessMsg] = useState<string | null>(null);
  const [subscribedAlerts, setSubscribedAlerts] = useState<CropPriceAlert[]>([]);
  const [alertPersistenceError, setAlertPersistenceError] = useState<string | null>(null);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [alertSaving, setAlertSaving] = useState(false);

  useEffect(() => {
    if (initialCommodityId) {
      setSelectedCommodityId(initialCommodityId);
    }
  }, [initialCommodityId]);

  useEffect(() => {
    if (!priceAlertsEnabled) return;
    let active = true;
    const loadPriceAlerts = async () => {
      setAlertsLoading(true);
      setAlertPersistenceError(null);
      try {
        const response = await fetch('/api/farmer/price-alerts');
        const data = await readPriceAlertResponse(response);
        if (!Array.isArray(data.alerts) || !data.alerts.every(isCropPriceAlert)) {
          throw new Error('The server returned invalid price alert rules.');
        }
        if (active) setSubscribedAlerts(data.alerts);
      } catch (loadError) {
        if (active) {
          setAlertPersistenceError(
            loadError instanceof Error ? loadError.message : 'Could not load saved price alerts.',
          );
        }
      } finally {
        if (active) setAlertsLoading(false);
      }
    };
    void loadPriceAlerts();
    return () => {
      active = false;
    };
  }, [priceAlertsEnabled]);

  const loadCommodities = async () => {
    try {
      const res = await fetch('/api/market/commodities');
      if (!res.ok) throw new Error(`Market commodity request failed (HTTP ${res.status})`);
      const data = await res.json();
      if (!data.success || !Array.isArray(data.commodities)) {
        throw new Error(data.error || 'Market commodity response was invalid');
      }
      setCommodities(data.commodities);
      setCommodityError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[MarketIntelligence] Failed to load commodities:', message);
      setCommodityError(message);
    }
  };

  const loadForecast = async (id: string) => {
    setLoading(true);
    setForecastData(null);
    setError(null);
    try {
      const res = await fetch(`/api/market/forecast/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.success && data.data) {
        setForecastData(data.data);
        if (data.data.latestObservation?.price > 0) {
          setAlertTargetPrice(Math.round(data.data.latestObservation.price * 1.15));
        }
      } else {
        throw new Error(data.error || 'Failed to load forecast');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error fetching forecast');
    } finally {
      setLoading(false);
    }
  };

  const loadMetadataAndAlerts = async () => {
    try {
      const [srcRes, statusRes, alertsRes, awsRes] = await Promise.allSettled([
        fetch('/api/market/sources'),
        fetch('/api/market/status'),
        fetch('/api/market/alerts?limit=60'),
        fetch('/api/market/aws-status'),
      ]);
      if (srcRes.status === 'fulfilled' && srcRes.value.ok) {
        const json = await srcRes.value.json();
        if (json.success && Array.isArray(json.sources)) setSources(json.sources);
      }
      if (statusRes.status === 'fulfilled' && statusRes.value.ok) {
        const json = await statusRes.value.json();
        if (json.success && json.status) setMarketStatus(json.status);
      }
      if (alertsRes.status === 'fulfilled' && alertsRes.value.ok) {
        const json = await alertsRes.value.json();
        if (json.success && Array.isArray(json.alerts)) setMarketAlerts(json.alerts);
      }
      if (awsRes.status === 'fulfilled' && awsRes.value.ok) {
        const json = await awsRes.value.json();
        if (json.success && json.aws) setAwsStatus(json.aws);
      }
    } catch (err) {
      console.warn('[MarketIntelligence] Metadata load error:', err);
    }
  };

  const loadComparisons = async (ids: string[]) => {
    if (ids.length === 0) {
      setComparisons([]);
      return;
    }
    setCompareLoading(true);
    try {
      const res = await fetch(`/api/market/compare?ids=${encodeURIComponent(ids.join(','))}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.comparisons)) {
        setComparisons(json.comparisons);
      }
    } catch (err) {
      console.warn('[MarketIntelligence] Comparison fetch failed:', err);
    } finally {
      setCompareLoading(false);
    }
  };

  const loadHistoryAudit = async (id: string) => {
    try {
      const res = await fetch(`/api/market/history/${encodeURIComponent(id)}?limit=40`);
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && json.history) setHistoryAudit(json.history);
    } catch (err) {
      console.warn('[MarketIntelligence] History audit fetch failed:', err);
    }
  };

  useEffect(() => {
    void loadCommodities();
    void loadForecast(selectedCommodityId);
    void loadMetadataAndAlerts();
    void loadComparisons(compareIds);
    void loadHistoryAudit(selectedCommodityId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab === 'compare') {
      void loadComparisons(compareIds);
    }
  }, [activeTab, compareIds]);

  useEffect(() => {
    if (activeTab === 'sources') {
      void loadHistoryAudit(selectedCommodityId);
    }
  }, [activeTab, selectedCommodityId]);

  const handleSyncKalimati = async () => {
    setSyncing(true);
    setSyncToast(null);
    try {
      const res = await fetch('/api/market/ingest', { method: 'POST' });
      const data = await res.json();
      setSyncToast({
        msg: data.message || 'Sync complete',
        success: Boolean(data.success),
      });
      await Promise.all([
        loadCommodities(),
        loadForecast(selectedCommodityId),
        loadMetadataAndAlerts(),
        loadComparisons(compareIds),
        loadHistoryAudit(selectedCommodityId),
      ]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to reach Kalimati API';
      setSyncToast({ msg, success: false });
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncToast(null), 6000);
    }
  };

  const handleSelectCommodity = (id: string) => {
    setSelectedCommodityId(id);
    setAlertCommodityId(id);
    void loadForecast(id);
    void loadHistoryAudit(id);
  };

  const handleToggleCompareId = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      if (prev.length >= 8) return prev;
      return [...prev, id];
    });
  };

  const handleOpenAlertForCrop = (id = selectedCommodityId) => {
    setAlertCommodityId(id);
    const item = commodities.find((c) => c.id === id);
    if (item && item.latestPrice > 0) {
      setAlertTargetPrice(Math.max(5, Math.round(item.latestPrice * 1.15)));
    }
    setIsAlertModalOpen(true);
    setShowTooltip(false);
  };

  const handleSubscribeAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = commodities.find((c) => c.id === alertCommodityId);
    if (!item) {
      setAlertPersistenceError('Choose a valid crop before saving an alert rule.');
      return;
    }
    if (!priceAlertsEnabled || alertSaving) return;

    setAlertSaving(true);
    setAlertPersistenceError(null);
    setAlertSuccessMsg(null);
    try {
      const response = await fetch('/api/farmer/price-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commodityId: alertCommodityId,
          targetPrice: alertCondition === 'selling_window' ? 0 : alertTargetPrice,
          condition: alertCondition,
        }),
      });
      const data = await readPriceAlertResponse(response);
      const savedAlert = data.alert;
      if (!isCropPriceAlert(savedAlert)) {
        throw new Error('The server returned an invalid price alert rule.');
      }
      setSubscribedAlerts((previous) => [savedAlert, ...previous]);
      setAlertSuccessMsg(t.alertSubscribedSuccess);
    } catch (saveError) {
      setAlertPersistenceError(
        saveError instanceof Error ? saveError.message : 'Could not save the price alert rule.',
      );
    } finally {
      setAlertSaving(false);
    }
  };

  const handleToggleAlert = async (alert: CropPriceAlert) => {
    if (!priceAlertsEnabled || alertSaving) return;
    setAlertSaving(true);
    setAlertPersistenceError(null);
    try {
      const response = await fetch(`/api/farmer/price-alerts/${encodeURIComponent(alert.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !alert.active }),
      });
      const data = await readPriceAlertResponse(response);
      const updatedAlert = data.alert;
      if (!isCropPriceAlert(updatedAlert)) {
        throw new Error('The server returned an invalid price alert rule.');
      }
      setSubscribedAlerts((previous) =>
        previous.map((item) => (item.id === alert.id ? updatedAlert : item)),
      );
    } catch (updateError) {
      setAlertPersistenceError(
        updateError instanceof Error ? updateError.message : 'Could not update the price alert rule.',
      );
    } finally {
      setAlertSaving(false);
    }
  };

  const handleDeleteAlert = async (id: string) => {
    if (!priceAlertsEnabled || alertSaving) return;
    setAlertSaving(true);
    setAlertPersistenceError(null);
    try {
      const response = await fetch(`/api/farmer/price-alerts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await readPriceAlertResponse(response);
      setSubscribedAlerts((previous) => previous.filter((alert) => alert.id !== id));
    } catch (deleteError) {
      setAlertPersistenceError(
        deleteError instanceof Error ? deleteError.message : 'Could not delete the price alert rule.',
      );
    } finally {
      setAlertSaving(false);
    }
  };

  // CSV Export with full provenance, candidate MAE/RMSE/MAPE, and Actual vs AI labels
  const handleExportCSV = () => {
    if (!forecastData) return;
    const {
      commodityName,
      nepaliName,
      unit,
      marketLocation,
      marketName,
      latestObservation,
      forecasts,
      forecastAvailability,
      forecastStatusReason,
      sellingAdvice,
      historicalTrend,
      modelEvaluation,
      volatilityMetrics,
      alerts,
    } = forecastData;

    const rows: string[] = [];
    rows.push('AGRISENSE NEPAL - VERIFIED MARKET INTELLIGENCE & FORECAST REPORT');
    rows.push(`Exported On,${escapeCsv(new Date().toISOString())}`);
    rows.push(`Commodity,${escapeCsv(`${commodityName} (${nepaliName})`)}`);
    rows.push(`Market Location,${escapeCsv(marketLocation || marketName)}`);
    rows.push(`Unit,${escapeCsv(unit)}`);
    rows.push(`Latest Actual Price (NPR),${latestObservation.price}`);
    rows.push(`Actual Range (NPR),${escapeCsv(`${latestObservation.minPrice} - ${latestObservation.maxPrice}`)}`);
    rows.push(`Quote date or week ending,${escapeCsv(latestObservation.date)}`);
    rows.push(`Collected Timestamp,${escapeCsv(latestObservation.retrievedAt)}`);
    rows.push(`Original Source,${escapeCsv(latestObservation.source)}`);
    rows.push(`Source Reference URL,${escapeCsv(latestObservation.sourceUrl || 'N/A')}`);
    rows.push(`Data Freshness,${latestObservation.isFresh ? 'FRESH (<=7 days)' : `STALE (${latestObservation.daysSinceObservation} days old)`}`);
    rows.push(`Forecast Availability,${escapeCsv(forecastAvailability || 'unknown')}`);
    if (forecastStatusReason) rows.push(`Forecast Status Note,${escapeCsv(forecastStatusReason)}`);
    if (volatilityMetrics) {
      rows.push(`Intraday Spread (%),${volatilityMetrics.spreadPct}`);
      rows.push(`Change vs Previous Observation (%),${volatilityMetrics.changeVsPrevPct ?? 'N/A'}`);
      rows.push(`Change vs 4 Weeks Ago (%),${volatilityMetrics.changeVs4WkPct ?? 'N/A'}`);
      rows.push(`Rolling Std Dev (NPR),${volatilityMetrics.rollingStdDev}`);
      rows.push(`Z-Score,${volatilityMetrics.zScore ?? 'N/A'}`);
    }
    rows.push('');

    rows.push('--- CANDIDATE VALIDATION ERRORS ---');
    rows.push('Model,Selected,MAE (NPR),RMSE (NPR),MAPE (%),Origins Tested,Evaluation Points');
    if (modelEvaluation.candidateMetrics && modelEvaluation.candidateMetrics.length > 0) {
      modelEvaluation.candidateMetrics.forEach((c) => {
        rows.push(
          [
            escapeCsv(c.modelName),
            c.isSelected ? 'YES' : 'NO',
            c.mae,
            c.rmse,
            c.mape,
            c.originsTested,
            c.evaluationPoints,
          ].join(','),
        );
      });
    }
    if (modelEvaluation.evaluationAvailable) {
      rows.push(`--- FINAL TEST ${modelEvaluation.testStartDate} to ${modelEvaluation.testEndDate} ---`);
      rows.push(
        `${escapeCsv(modelEvaluation.modelName)},YES,${modelEvaluation.modelMAE},${modelEvaluation.modelRMSE},${modelEvaluation.modelMAPE},${modelEvaluation.originsTested ?? 0},${modelEvaluation.evaluationPoints ?? 0}`,
      );
    }
    rows.push('');

    rows.push('--- SELLING TIMING GUIDANCE ---');
    rows.push(`State,${escapeCsv(sellingAdvice.state)}`);
    rows.push(`Headline,${escapeCsv(sellingAdvice.headline)}`);
    rows.push(`Suggested Action,${escapeCsv(sellingAdvice.suggestedAction)}`);
    rows.push(`Disclaimer,${escapeCsv(sellingAdvice.disclaimer)}`);
    rows.push('');

    rows.push('--- AI 4-WEEK PRICE PROJECTIONS (NOT ACTUAL MARKET QUOTES) ---');
    if (forecasts.length > 0) {
      rows.push('Week,Target Date,Type,Predicted Price (NPR),Change %,Trend,80% Low,80% High,95% Low,95% High');
      forecasts.forEach((f) => {
        rows.push(
          `Week ${f.weekNumber},${f.date},AI_PREDICTION,${f.predictedPrice},${f.pctChangeFromLatest >= 0 ? '+' : ''}${f.pctChangeFromLatest}%,${f.trend},${f.confidenceLower80},${f.confidenceUpper80},${f.confidenceLower95},${f.confidenceUpper95}`,
        );
      });
    } else {
      rows.push(`Forecast withheld,${escapeCsv(forecastStatusReason || 'Insufficient continuous weekly data')}`);
    }
    rows.push('');

    if (alerts && alerts.length > 0) {
      rows.push('--- ACTIVE ALERTS & FLUCTUATIONS ---');
      rows.push('Basis,Severity,Type,Title,Explanation');
      alerts.forEach((a) => {
        rows.push(
          [escapeCsv(a.basis), a.severity, a.type, escapeCsv(a.titleEn), escapeCsv(a.explanationEn)].join(','),
        );
      });
      rows.push('');
    }

    rows.push('--- ACTUAL HISTORICAL OBSERVATIONS ---');
    rows.push('Quote date or week ending,Type,Min (NPR),Max (NPR),Avg (NPR),Source');
    historicalTrend.forEach((h) => {
      rows.push(
        `${h.date},${h.sourceType === 'official_live' ? 'OFFICIAL_LIVE' : 'HISTORICAL_DATASET'},${h.minPrice},${h.maxPrice},${h.avgPrice},${escapeCsv(h.sourceName || latestObservation.source)}`,
      );
    });

    const csvString = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `AgriSense_${selectedCommodityId}_intelligence_${latestObservation.date}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);

    setSyncToast({
      msg: `${commodityName} market report exported to CSV.`,
      success: true,
    });
    setTimeout(() => setSyncToast(null), 4000);
  };

  // Printable HTML report export
  const handleExportPrintable = () => {
    if (!forecastData) return;
    const {
      commodityName,
      nepaliName,
      unit,
      marketLocation,
      marketName,
      latestObservation,
      forecasts,
      forecastStatusReason,
      modelEvaluation,
      sellingAdvice,
    } = forecastData;

    const candidatesHtml = (modelEvaluation.candidateMetrics ?? [])
      .map(
        (c) => `<tr>
          <td><strong>${escapeHtml(c.modelName)}</strong> ${c.isSelected ? '✓ (Selected)' : ''}</td>
          <td>Rs ${c.mae}</td>
          <td>Rs ${c.rmse}</td>
          <td>${c.mape}%</td>
          <td>${c.originsTested} origins (${c.evaluationPoints} pts)</td>
        </tr>`,
      )
      .join('');

    const forecastHtml =
      forecasts.length > 0
        ? `<table>
          <thead><tr><th>Week</th><th>Target Date</th><th>AI Projected Rate</th><th>Change</th><th>80% Range</th><th>95% Range</th></tr></thead>
          <tbody>
            ${forecasts
              .map(
                (f) => `<tr>
                <td>Week ${f.weekNumber}</td>
                <td>${escapeHtml(f.date)}</td>
                <td><strong>Rs ${f.predictedPrice}</strong> / ${escapeHtml(unit)}</td>
                <td>${f.pctChangeFromLatest >= 0 ? '+' : ''}${f.pctChangeFromLatest}%</td>
                <td>Rs ${f.confidenceLower80} – Rs ${f.confidenceUpper80}</td>
                <td>Rs ${f.confidenceLower95} – Rs ${f.confidenceUpper95}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>`
        : `<p style="background:#fef3c7;border:1px solid #f59e0b;padding:12px;border-radius:8px;"><strong>Forecast withheld:</strong> ${escapeHtml(forecastStatusReason || 'Insufficient continuous weekly data.')}</p>`;

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>AgriSense Market Report: ${escapeHtml(commodityName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.5; color: #1e293b; max-width: 840px; margin: 20px auto; padding: 20px; }
    h1 { color: #065f46; margin-bottom: 4px; }
    .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin: 16px 0; background: #f8fafc; padding: 14px; border-radius: 10px; border: 1px solid #e2e8f0; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
    th { background: #f1f5f9; }
    .disclaimer { font-size: 11px; color: #64748b; margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 10px; }
  </style>
</head>
<body>
  <h1>AgriSense Nepal — Market Intelligence Report</h1>
  <p><strong>${escapeHtml(commodityName)} (${escapeHtml(nepaliName)})</strong></p>
  <div class="meta-grid">
    <div><strong>Market Location:</strong> ${escapeHtml(marketLocation || marketName)}</div>
    <div><strong>Quote date or week ending:</strong> ${escapeHtml(latestObservation.date)} (${latestObservation.isFresh ? 'Fresh' : 'Stale / Historical'})</div>
    <div><strong>Latest Actual Price:</strong> Rs ${latestObservation.price} / ${escapeHtml(unit)} (Min–Max: Rs ${latestObservation.minPrice}–${latestObservation.maxPrice})</div>
    <div><strong>Collected Timestamp:</strong> ${escapeHtml(formatIsoShort(latestObservation.retrievedAt))}</div>
    <div><strong>Original Source:</strong> ${escapeHtml(latestObservation.source)}</div>
    <div><strong>Source Reference:</strong> ${escapeHtml(latestObservation.sourceUrl || 'N/A')}</div>
  </div>
  <h3>AI 4-Week Price Projections (Clearly Separated From Actual Quotes)</h3>
  ${forecastHtml}
  <p>${modelEvaluation.evaluationAvailable ? `Final test ${modelEvaluation.testStartDate} to ${modelEvaluation.testEndDate} · MAPE ${modelEvaluation.modelMAPE}%` : 'Final test unavailable'}</p>
  <h3>Candidate validation errors</h3>
  <table>
    <thead><tr><th>Candidate Model</th><th>MAE</th><th>RMSE</th><th>MAPE</th><th>Validation observations</th></tr></thead>
    <tbody>${candidatesHtml || '<tr><td colspan="5">Backtest unavailable.</td></tr>'}</tbody>
  </table>
  <h3>Selling Timing Guidance</h3>
  <p><strong>${escapeHtml(sellingAdvice.headline)}</strong> — ${escapeHtml(sellingAdvice.suggestedAction)}</p>
  <div class="disclaimer">${escapeHtml(sellingAdvice.disclaimer)}</div>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `AgriSense_${selectedCommodityId}_report_${latestObservation.date}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);

    setSyncToast({
      msg: `${commodityName} printable report downloaded.`,
      success: true,
    });
    setTimeout(() => setSyncToast(null), 4000);
  };

  // Commodity search & filter helpers
  const searchTerm = commoditySearch.trim().toLowerCase();
  const matchingCommodities = useMemo(
    () =>
      commodities.filter((item) =>
        `${item.name} ${item.nepaliName}`.toLowerCase().includes(searchTerm),
      ),
    [commodities, searchTerm],
  );
  const visibleCommodities = searchTerm
    ? matchingCommodities.slice(0, 30)
    : [
        ...commodities.slice(0, 12),
        ...commodities.filter(
          (item) =>
            item.id === selectedCommodityId &&
            !commodities.slice(0, 12).some((v) => v.id === item.id),
        ),
      ];

  const filteredMarketAlerts = useMemo(
    () =>
      alertBasisFilter === 'all'
        ? marketAlerts
        : marketAlerts.filter((a) => a.basis === alertBasisFilter),
    [marketAlerts, alertBasisFilter],
  );

  const actualAlertCount = useMemo(
    () => marketAlerts.filter((a) => a.basis === 'actual_market_price').length,
    [marketAlerts],
  );

  const renderForecastChart = () => {
    if (!forecastData || forecastData.historicalTrend.length === 0) {
      return (
        <div className="bg-slate-900 text-slate-300 rounded-2xl p-8 text-center text-xs">
          {isNp
            ? 'चार्ट देखाउन पर्याप्त प्रमाणित मूल्य तथ्यांक उपलब्ध छैन।'
            : 'No verified historical price points available to plot.'}
        </div>
      );
    }

    const hist = forecastData.historicalTrend;
    const fore = forecastData.forecasts;
    const hasForecast = fore.length > 0;
    const latestPrice = hist.at(-1)?.avgPrice ?? forecastData.latestObservation.price;

    // Detect if there is a large jump inside the displayed historical trend (e.g. 2021 -> 2026)
    const gaps = new Set<number>();
    let gapSplitIndex = -1;
    for (let i = 1; i < hist.length; i++) {
      const days = Math.round(
        (Date.parse(`${hist[i].date}T00:00:00Z`) - Date.parse(`${hist[i - 1].date}T00:00:00Z`)) /
          86_400_000,
      );
      if (days > 7) {
        gaps.add(i);
        gapSplitIndex = i;
      }
    }

    const allPrices: number[] = showHistoricalTrend
      ? [
          ...hist.map((p) => p.avgPrice),
          ...fore.map((f) => f.predictedPrice),
          ...fore.map((f) => f.confidenceLower80),
          ...fore.map((f) => f.confidenceUpper80),
        ]
      : hasForecast
        ? [
            latestPrice,
            ...fore.map((f) => f.predictedPrice),
            ...fore.map((f) => f.confidenceLower80),
            ...fore.map((f) => f.confidenceUpper80),
          ]
        : [latestPrice];

    const minP = Math.max(0, Math.floor(Math.min(...allPrices) * 0.85));
    const maxP = Math.ceil(Math.max(...allPrices) * 1.15);
    const rangeP = Math.max(10, maxP - minP);

    const svgWidth = 800;
    const svgHeight = 320;
    const paddingLeft = 58;
    const paddingRight = 40;
    const paddingTop = 28;
    const paddingBottom = 46;
    const chartW = svgWidth - paddingLeft - paddingRight;
    const chartH = svgHeight - paddingTop - paddingBottom;

    const totalPoints = Math.max(
      2,
      showHistoricalTrend ? hist.length + fore.length : 1 + fore.length,
    );
    const getX = (idx: number) => paddingLeft + (idx / (totalPoints - 1)) * chartW;
    const getY = (val: number) => paddingTop + chartH - ((val - minP) / rangeP) * chartH;

    const lastHistIdx = showHistoricalTrend ? hist.length - 1 : 0;
    const forecastStartPrice = showHistoricalTrend ? hist[lastHistIdx].avgPrice : latestPrice;
    const forecastStart = `${getX(lastHistIdx)} ${getY(forecastStartPrice)}`;

    const forecastPath = hasForecast
      ? `M ${forecastStart} ` +
        fore.map((f, i) => `L ${getX(lastHistIdx + 1 + i)} ${getY(f.predictedPrice)}`).join(' ')
      : '';

    const envelopePath = hasForecast
      ? `M ${forecastStart} L ` +
        fore.map((f, i) => `${getX(lastHistIdx + 1 + i)} ${getY(f.confidenceUpper80)}`).join(' L ') +
        ' L ' +
        fore
          .slice()
          .reverse()
          .map((f, i) => `${getX(lastHistIdx + fore.length - i)} ${getY(f.confidenceLower80)}`)
          .join(' L ') +
        ' Z'
      : '';

    // Build separate solid paths across any multi-month gap so we NEVER draw a misleading straight line across missing years!
    const histSegments: string[] = [];
    if (showHistoricalTrend) {
      let currentPath = '';
      for (let i = 0; i < hist.length; i++) {
        if (gaps.has(i) && currentPath) {
          histSegments.push(currentPath);
          currentPath = `M ${getX(i)} ${getY(hist[i].avgPrice)}`;
        } else {
          currentPath += `${currentPath ? ' L ' : 'M '} ${getX(i)} ${getY(hist[i].avgPrice)}`;
        }
      }
      if (currentPath) histSegments.push(currentPath);
    }

    return (
      <div className="w-full overflow-x-auto bg-slate-900 rounded-2xl p-4 sm:p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-2 border-b border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            {showHistoricalTrend ? (
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-3 h-0.5 bg-emerald-400 inline-block rounded" />
                <span>
                  {isNp ? 'वास्तविक बजार मूल्य' : 'Actual Observed Prices'}
                </span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-slate-400 text-[11px] italic">
                <EyeOff className="w-3 h-3 text-slate-500" />
                <span>History hidden (Focus Forecast)</span>
              </span>
            )}
            {hasForecast ? (
              <>
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-sky-400 inline-block" />
                  <span>{isNp ? 'AI पूर्वानुमान (४ हप्ता)' : 'AI Forecast (4 Weeks)'}</span>
                </span>
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="w-3 h-2 bg-sky-500/20 border border-sky-500/40 inline-block rounded" />
                  <span>{t.uncertaintyBand80}</span>
                </span>
              </>
            ) : (
              <span className="flex items-center gap-1.5 text-amber-300 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {isNp
                    ? 'AI पूर्वानुमान रोकिएको (लगातार तथ्यांक अपुग)'
                    : 'AI Forecast withheld (need continuous weekly data)'}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-800/90 px-2.5 py-1 rounded-xl border border-slate-700/80">
              <button
                type="button"
                role="switch"
                aria-checked={showHistoricalTrend}
                onClick={() => setShowHistoricalTrend(!showHistoricalTrend)}
                className="flex items-center gap-2 cursor-pointer"
              >
                {showHistoricalTrend ? (
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span className="text-[11px] font-semibold text-slate-200">
                  {showHistoricalTrend ? 'Show History' : 'Hide History'}
                </span>
                <div
                  className={`w-8 h-4 rounded-full p-0.5 transition-colors ${
                    showHistoricalTrend ? 'bg-emerald-500' : 'bg-slate-600'
                  }`}
                >
                  <div
                    className={`bg-white w-3 h-3 rounded-full shadow-md transform transition-transform ${
                      showHistoricalTrend ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </div>
              </button>
            </div>
            <div className="text-[11px] text-slate-400 hidden lg:block">
              {forecastData.modelEvaluation.modelName.split(' (')[0]}
            </div>
          </div>
        </div>

        <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-auto max-h-85 select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
            const val = Math.round(minP + pct * rangeP);
            const y = getY(val);
            return (
              <g key={pct}>
                <line
                  x1={paddingLeft}
                  y1={y}
                  x2={svgWidth - paddingRight}
                  y2={y}
                  stroke="#334155"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text x={paddingLeft - 8} y={y + 4} fill="#94a3b8" fontSize="10" textAnchor="end">
                  Rs {val}
                </text>
              </g>
            );
          })}

          {/* Multi-year gap divider */}
          {showHistoricalTrend && gapSplitIndex > 0 && (
            <g>
              <line
                x1={(getX(gapSplitIndex - 1) + getX(gapSplitIndex)) / 2}
                y1={paddingTop}
                x2={(getX(gapSplitIndex - 1) + getX(gapSplitIndex)) / 2}
                y2={svgHeight - paddingBottom}
                stroke="#f59e0b"
                strokeDasharray="4 3"
                strokeWidth="1.5"
              />
              <text
                x={(getX(gapSplitIndex - 1) + getX(gapSplitIndex)) / 2}
                y={paddingTop - 8}
                fill="#fbbf24"
                fontSize="9.5"
                textAnchor="middle"
                fontWeight="bold"
              >
                Missing observations
              </text>
            </g>
          )}

          {/* Latest Observation Anchor Line */}
          <line
            x1={getX(lastHistIdx)}
            y1={paddingTop}
            x2={getX(lastHistIdx)}
            y2={svgHeight - paddingBottom}
            stroke="#64748b"
            strokeDasharray="4 4"
            strokeWidth="1.5"
          />
          <text
            x={getX(lastHistIdx)}
            y={paddingTop - 8}
            fill="#34d399"
            fontSize="10"
            textAnchor={showHistoricalTrend ? 'end' : 'start'}
            fontWeight="bold"
          >
            {`Actual: Rs ${latestPrice}`}
          </text>

          {/* Uncertainty band */}
          {hasForecast && <path d={envelopePath} fill="rgba(56, 189, 248, 0.16)" />}

          {/* Actual historical segments (broken cleanly at multi-month gaps) */}
          {showHistoricalTrend && (
            <>
              {histSegments.map((d, idx) => (
                <path
                  key={idx}
                  d={d}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              ))}
              {hist.map((p, i) => (
                <circle
                  key={`${p.date}-${i}`}
                  cx={getX(i)}
                  cy={getY(p.avgPrice)}
                  r={p.sourceType === 'official_live' ? 4 : 2.5}
                  fill={p.sourceType === 'official_live' ? '#34d399' : '#10b981'}
                  stroke={p.sourceType === 'official_live' ? '#ffffff' : 'none'}
                  strokeWidth={p.sourceType === 'official_live' ? 1.5 : 0}
                />
              ))}
            </>
          )}

          {!showHistoricalTrend && (
            <circle
              cx={getX(0)}
              cy={getY(latestPrice)}
              r="6"
              fill="#10b981"
              stroke="#ffffff"
              strokeWidth="2.5"
            />
          )}

          {/* AI Forecast line */}
          {hasForecast && (
            <>
              <path
                d={forecastPath}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.5"
                strokeDasharray="5 4"
                strokeLinecap="round"
              />
              {fore.map((f, i) => {
                const cx = getX(lastHistIdx + 1 + i);
                const cy = getY(f.predictedPrice);
                return (
                  <g key={f.date}>
                    <line
                      x1={cx}
                      y1={getY(f.confidenceLower80)}
                      x2={cx}
                      y2={getY(f.confidenceUpper80)}
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      opacity="0.65"
                    />
                    <circle cx={cx} cy={cy} r="5.5" fill="#0284c7" stroke="#ffffff" strokeWidth="2" />
                    <text x={cx} y={cy - 10} fill="#ffffff" fontSize="11" fontWeight="bold" textAnchor="middle">
                      Rs {f.predictedPrice}
                    </text>
                    <text
                      x={cx}
                      y={svgHeight - paddingBottom + 16}
                      fill="#38bdf8"
                      fontSize="10"
                      textAnchor="middle"
                      fontWeight="bold"
                    >
                      Wk {f.weekNumber}
                    </text>
                    <text x={cx} y={svgHeight - paddingBottom + 29} fill="#94a3b8" fontSize="9" textAnchor="middle">
                      {f.date.slice(5)}
                    </text>
                  </g>
                );
              })}
            </>
          )}

          {/* X-axis labels for history */}
          {showHistoricalTrend ? (
            hist.map((p, i) => {
              const show = i === 0 || i === lastHistIdx || i === gapSplitIndex || i % 5 === 0;
              if (!show) return null;
              return (
                <text
                  key={`${p.date}-lbl-${i}`}
                  x={getX(i)}
                  y={svgHeight - paddingBottom + 18}
                  fill={p.sourceType === 'official_live' ? '#34d399' : '#64748b'}
                  fontSize="9"
                  textAnchor="middle"
                >
                  {p.date.slice(2, 10)}
                </text>
              );
            })
          ) : (
            <text
              x={getX(0)}
              y={svgHeight - paddingBottom + 18}
              fill="#10b981"
              fontSize="10"
              fontWeight="bold"
              textAnchor="start"
            >
              Obs ({forecastData.latestObservation.date})
            </text>
          )}
        </svg>
      </div>
    );
  };

  const renderComparisonChart = () => {
    if (comparisons.length === 0) return null;
    const maxVal = Math.max(...comparisons.map((c) => c.maxPrice || c.latestPrice || 1), 10);
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            {isNp ? 'तुलनात्मक थोक मूल्य चार्ट (रु / इकाई)' : 'Comparative Wholesale Price Range (Rs / unit)'}
          </h3>
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
              Live Fresh
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
              Historical / Stale
            </span>
          </div>
        </div>
        <div className="space-y-3">
          {comparisons.map((row) => {
            const minPct = Math.max(0, (row.minPrice / maxVal) * 100);
            const maxPct = Math.min(100, (row.maxPrice / maxVal) * 100);
            const avgPct = Math.min(100, (row.latestPrice / maxVal) * 100);
            const barColor = row.isFresh ? 'bg-emerald-600' : 'bg-amber-500';
            return (
              <div key={row.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    {isNp ? row.nepaliName : row.name}{' '}
                    <span className="text-[10px] text-slate-400 font-normal">({row.latestDate})</span>
                  </span>
                  <span className="font-bold text-slate-900">
                    Rs {row.latestPrice}/{row.unit}{' '}
                    <span className="text-[10px] font-normal text-slate-500">
                      (Rs {row.minPrice}–{row.maxPrice})
                    </span>
                  </span>
                </div>
                <div className="h-3 bg-slate-100 rounded-full relative overflow-hidden">
                  <div
                    className={`absolute top-0 h-full opacity-30 ${barColor}`}
                    style={{ left: `${minPct}%`, width: `${Math.max(2, maxPct - minPct)}%` }}
                  />
                  <div
                    className={`absolute top-0 h-full w-1.5 rounded-full ${barColor}`}
                    style={{ left: `${Math.max(0, avgPct - 0.7)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const getSellingStateBadge = (state: SellingRecommendationState) => {
    switch (state) {
      case 'POTENTIALLY_FAVORABLE':
        return {
          bg: 'bg-emerald-50 border-emerald-300 text-emerald-950',
          badge: 'bg-emerald-600 text-white',
          label: isNp ? 'पर्खिएर बेच्न उपयुक्त अवधि' : 'Potentially Favorable Selling Period',
          icon: CheckCircle,
        };
      case 'CONSIDER_SELLING_NOW':
        return {
          bg: 'bg-amber-50 border-amber-300 text-amber-950',
          badge: 'bg-amber-600 text-white',
          label: isNp ? 'अहिले नै बेच्न उपयुक्त' : 'Consider Selling Now',
          icon: AlertTriangle,
        };
      case 'INSUFFICIENT_EVIDENCE':
        return {
          bg: 'bg-rose-50 border-rose-300 text-rose-950',
          badge: 'bg-rose-600 text-white',
          label: isNp ? 'तथ्यांक अपुग / सल्लाह स्थगित' : 'Insufficient Evidence / Advice Paused',
          icon: ShieldAlert,
        };
    }
  };

  const getBasisBadge = (basis: MarketAlertBasis) => {
    if (basis === 'actual_market_price') {
      return {
        label: isNp ? 'वास्तविक बजार मूल्य' : 'Actual Market Price',
        className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      };
    }
    if (basis === 'ai_prediction') {
      return {
        label: isNp ? 'AI पूर्वानुमान (अनुमान मात्र)' : 'AI Prediction (Not Actual)',
        className: 'bg-sky-100 text-sky-900 border-sky-300',
      };
    }
    return {
      label: isNp ? 'डाटा गुणस्तर सूचना' : 'Data Quality Notice',
      className: 'bg-amber-100 text-amber-900 border-amber-300',
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-[#1b4332] text-white rounded-3xl p-6 sm:p-8 shadow-md border border-emerald-900/40 relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 bg-emerald-800/80 px-3 py-1 rounded-full text-xs font-medium text-emerald-200 mb-2 border border-emerald-700/60">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {isNp
                ? 'प्रमाणित नेपाली बजार स्रोत तथा वास्तविक पूर्वानुमान मूल्याङ्कन'
                : 'Verified Nepalese Market Sources & Honest AI Forecasting'}
            </span>
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-white tracking-tight">
            {isNp
              ? 'कृषि बजार बुद्धिमत्ता तथा ४-हप्ताको मूल्य पूर्वानुमान'
              : 'Agricultural Market Intelligence & 4-Week Forecasting'}
          </h1>
          <p className="text-xs sm:text-sm text-emerald-100/90 mt-1 leading-relaxed">
            {isNp
              ? 'कालीमाटी बोर्डका आधिकारिक प्रत्यक्ष मूल्य र ऐतिहासिक तथ्याङ्क अलग-अलग स्पष्ट देखाइन्छ। अपुग तथ्यांकमा काल्पनिक अनुमान राखिँदैन।'
              : 'Live quotes from Kalimati Fruits & Vegetable Market Development Board are tracked separately from 2013–2021 historical records. Unavailable prices or unvalidated forecasts are never fabricated.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {priceAlertsEnabled && (
            <div className="relative inline-flex items-center">
              <button
                onClick={() => handleOpenAlertForCrop(selectedCommodityId)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-linear-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs shadow-md shadow-amber-500/25 transition-all cursor-pointer"
              >
                <Bell className="w-4 h-4 text-amber-100" />
                <span>{t.setPriceAlert}</span>
                {subscribedAlerts.filter((a) => a.active).length > 0 && (
                  <span className="bg-white text-amber-800 text-[10px] font-extrabold px-1.5 py-0.5 rounded-full">
                    {subscribedAlerts.filter((a) => a.active).length}
                  </span>
                )}
              </button>
              <div className="relative ml-1">
                <button
                  type="button"
                  onClick={() => setShowTooltip(!showTooltip)}
                  className="p-2 text-emerald-100 hover:text-white rounded-xl cursor-pointer"
                  aria-label="How price alerts work"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
                {showTooltip && (
                  <div className="absolute right-0 top-full mt-2 w-80 bg-slate-900 text-white rounded-2xl p-4 shadow-2xl z-50 text-xs border border-slate-700">
                    <div className="flex items-start justify-between pb-2 mb-2 border-b border-slate-800">
                      <span className="text-amber-400 font-bold">{t.howToSetAlerts}</span>
                      <button onClick={() => setShowTooltip(false)} className="text-slate-400 cursor-pointer">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-300 mb-2">{t.priceAlertTooltip}</p>
                    <p className="text-[11px] text-emerald-300">{t.priceAlertEmailNotice}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Export dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowExportMenu(!showExportMenu)}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold shadow-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              <span>{t.exportForecast}</span>
            </button>
            {showExportMenu && (
              <div
                className="absolute right-0 mt-1.5 w-56 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 z-40 text-xs"
                onMouseLeave={() => setShowExportMenu(false)}
              >
                <button
                  onClick={() => {
                    handleExportCSV();
                    setShowExportMenu(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-700 hover:bg-emerald-50 font-medium text-left cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t.exportCSV}</span>
                </button>
                <button
                  onClick={() => {
                    handleExportPrintable();
                    setShowExportMenu(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-700 hover:bg-emerald-50 font-medium text-left cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>{t.exportPDF}</span>
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => void handleSyncKalimati()}
            disabled={syncing}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? t.syncing : t.refreshLivePrices}</span>
          </button>
        </div>
      </div>

      {syncToast && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium border flex items-center justify-between gap-3 ${
            syncToast.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>{syncToast.msg}</span>
          <span className="text-[10px] text-slate-500 shrink-0">Official Sync Log</span>
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'overview' as DashboardTab, label: isNp ? 'मुख्य विवरण र पूर्वानुमान' : 'Overview & Forecast', icon: BarChart2 },
          { id: 'compare' as DashboardTab, label: isNp ? 'बाली तुलना' : 'Commodity Comparison', icon: Scale },
          {
            id: 'alerts' as DashboardTab,
            label: isNp ? 'स्मार्ट अलर्ट र उतारचढाव' : 'Smart Alerts & Fluctuations',
            icon: Activity,
            badge: actualAlertCount > 0 ? actualAlertCount : undefined,
          },
          { id: 'sources' as DashboardTab, label: isNp ? 'स्रोत र अडिट लग' : 'Sources, Audit & AWS', icon: Database },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-emerald-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                    active ? 'bg-amber-400 text-slate-950' : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ================================================================ */}
      {/* TAB 1: OVERVIEW & FORECAST                                       */}
      {/* ================================================================ */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <RetailPrices isNp={isNp} />
          <div className="p-4 bg-linear-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl shadow-2xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-emerald-800 text-white flex items-center justify-center font-extrabold text-xs">
                  2
                </span>
                <span className="text-xs font-extrabold text-emerald-950 uppercase tracking-wider">
                  Wholesale quotes and historical projections
                </span>
              </div>
              <span className="text-[11px] font-bold text-emerald-800 bg-white px-2.5 py-0.5 rounded-full border border-emerald-300">
                4-week test where available
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { id: 'rice', name: 'Rice (धान)', emoji: '🌾' },
                { id: 'maize', name: 'Maize (मकै)', emoji: '🌽' },
                { id: 'wheat', name: 'Wheat (गहुँ)', emoji: '🌾' },
                { id: 'tomato-big', name: 'Tomato (गोलभेंडा)', emoji: '🍅' },
                { id: 'potato-red', name: 'Potato (रातो आलु)', emoji: '🥔' },
              ].map((crop) => {
                const isSelected = selectedCommodityId === crop.id;
                const option = commodities.find((c) => c.id === crop.id);
                return (
                  <button
                    key={crop.id}
                    type="button"
                    onClick={() => handleSelectCommodity(crop.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'bg-emerald-800 text-white border-emerald-900 shadow-sm font-bold'
                        : 'bg-white hover:bg-emerald-100/60 text-slate-800 border-emerald-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-lg">{crop.emoji}</span>
                      <span
                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                          isSelected
                            ? 'bg-emerald-700 text-emerald-100'
                            : option?.isFresh
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isSelected && !loading && forecastData
                          ? forecastData.modelEvaluation.evaluationAvailable
                            ? `MAPE ${forecastData.modelEvaluation.modelMAPE.toFixed(1)}%`
                            : 'No data'
                          : option?.isFresh
                            ? 'Live'
                            : 'Hist.'}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-bold truncate">{crop.name}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search & Commodity Chips */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                {t.commoditySelector}
              </label>
              <span className="text-[11px] text-slate-500">
                {commodities.length} tracked ({commodities.filter((c) => c.sourceType === 'official_live').length} with live Kalimati quotes)
              </span>
            </div>
            <input
              type="search"
              value={commoditySearch}
              onChange={(event) => setCommoditySearch(event.target.value)}
              placeholder={isNp ? 'तरकारी वा बाली खोज्नुहोस्...' : 'Search commodities...'}
              aria-label="Search market commodities"
              className="w-full max-w-sm rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
            {commodityError && (
              <p role="alert" className="text-xs text-red-700">
                Could not load market commodities: {commodityError}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {visibleCommodities.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleSelectCommodity(item.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    selectedCommodityId === item.id
                      ? 'bg-emerald-700 text-white shadow-xs font-bold'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      item.isFresh ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span>{isNp ? item.nepaliName : item.name}</span>
                  <span className="opacity-80 text-[10px]">(Rs {item.latestPrice}/{item.unit})</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
              {error}
            </div>
          )}

          {loading && !forecastData && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              {isNp ? 'तथ्याङ्क र मोडेल मूल्याङ्कन लोड हुँदैछ...' : 'Loading verified quotes and running walk-forward backtest...'}
            </div>
          )}

          {forecastData && (
            <div className="space-y-6">
              {/* Source Transparency & Freshness Strip */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-slate-700">
                  <div>
                    <span className="text-slate-400 font-semibold">Source: </span>
                    <strong className="text-slate-900">{forecastData.latestObservation.source}</strong>
                    {forecastData.latestObservation.sourceUrl?.startsWith('https://') && (
                      <a
                        href={forecastData.latestObservation.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-1.5 inline-flex items-center gap-0.5 text-emerald-700 hover:underline font-semibold"
                      >
                        Verify <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold">Market: </span>
                    <span>{forecastData.marketLocation || forecastData.marketName}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold">{forecastData.latestObservation.sourceType === 'official_live' ? 'Published ' : 'Week ending '}</span>
                    <strong>{forecastData.latestObservation.date}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold">Collected: </span>
                    <span>{formatIsoShort(forecastData.latestObservation.retrievedAt)}</span>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    forecastData.latestObservation.isFresh
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-amber-50 text-amber-900 border-amber-300'
                  }`}
                >
                  {forecastData.latestObservation.isFresh
                    ? '✓ Verified Live Quote'
                    : forecastData.latestObservation.sourceType === 'official_live'
                      ? `Stale Live (${forecastData.latestObservation.daysSinceObservation}d old)`
                      : 'Historical Dataset Only'}
                </span>
              </div>

              {/* Honest Data-Gap / Stale Warnings */}
              {forecastData.dataGapDetected && forecastData.gapSummary && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong>{isNp ? 'तथ्याङ्क अन्तर पत्ता लाग्यो:' : 'Time-Series Gap Detected:'}</strong>{' '}
                    {forecastData.gapSummary}
                  </div>
                </div>
              )}

              {!forecastData.latestObservation.isFresh &&
                forecastData.latestObservation.sourceType !== 'official_live' && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                    <strong>Historical dataset only:</strong> this commodity&apos;s latest verified quote is from{' '}
                    <strong>{forecastData.latestObservation.date}</strong> (not a current live price). Grain staples such as rice, maize, and wheat are not included in Kalimati&apos;s daily vegetable feed.
                  </div>
                )}

              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                  <div className="flex items-start justify-between">
                    <span className="text-xs font-semibold text-slate-500">
                      {t.latestPrice} <span className="text-[10px] text-emerald-700 font-bold">(ACTUAL)</span>
                    </span>
                    {priceAlertsEnabled && (
                      <button
                        onClick={() => handleOpenAlertForCrop(selectedCommodityId)}
                        className="p-1 text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                        title={`Set price alert for ${forecastData.commodityName}`}
                      >
                        <Bell className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <div className="text-3xl font-extrabold text-slate-900 mt-1">
                    {forecastData.latestObservation.isMissing
                      ? 'N/A'
                      : `Rs ${forecastData.latestObservation.price}`}
                    {!forecastData.latestObservation.isMissing && (
                      <span className="text-sm font-normal text-slate-500 ml-1">/ {forecastData.unit}</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    Range: Rs {forecastData.latestObservation.minPrice} – Rs {forecastData.latestObservation.maxPrice}
                    {forecastData.volatilityMetrics && (
                      <span className="ml-1.5 text-slate-400">
                        ({forecastData.volatilityMetrics.spreadPct}% spread)
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                  <span className="text-xs font-semibold text-slate-500 block">{t.freshness}</span>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span
                      className={`w-3 h-3 rounded-full ${
                        forecastData.latestObservation.isFresh
                          ? 'bg-emerald-500 ring-4 ring-emerald-100'
                          : 'bg-rose-500 ring-4 ring-rose-100'
                      }`}
                    />
                    <span className="text-base font-bold text-slate-900">
                      {forecastData.latestObservation.date}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {forecastData.latestObservation.isFutureDate
                      ? 'Invalid future date flagged'
                      : forecastData.latestObservation.daysSinceObservation === 0
                        ? 'Published today (NPT)'
                        : `${forecastData.latestObservation.daysSinceObservation} days since observation`}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                  <span className="text-xs font-semibold text-slate-500 block">
                    4-Week AI Projection <span className="text-[10px] text-sky-700 font-bold">(FORECAST)</span>
                  </span>
                  {forecastData.forecasts.length >= 4 ? (
                    <>
                      <div
                        className={`text-2xl font-extrabold mt-1 flex items-center gap-1 ${
                          forecastData.forecasts[3].pctChangeFromLatest >= 0
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {forecastData.forecasts[3].pctChangeFromLatest >= 0 ? (
                          <TrendingUp className="w-5 h-5" />
                        ) : (
                          <TrendingDown className="w-5 h-5" />
                        )}
                        <span>
                          {forecastData.forecasts[3].pctChangeFromLatest >= 0 ? '+' : ''}
                          {forecastData.forecasts[3].pctChangeFromLatest}%
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        Wk 4: Rs {forecastData.forecasts[3].predictedPrice} (80%: Rs{' '}
                        {forecastData.forecasts[3].confidenceLower80}–
                        {forecastData.forecasts[3].confidenceUpper80})
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-bold text-amber-800 mt-2">
                        {isNp ? 'पूर्वानुमान स्थगित' : 'Withheld (Insufficient Continuity)'}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        {forecastData.recentLiveCount !== undefined
                          ? `${forecastData.recentLiveCount} continuous point(s) available`
                          : 'Waiting for continuous weekly data'}
                      </div>
                    </>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                  <span className="text-xs font-semibold text-slate-500 block">
                    Final four-week test
                  </span>
                  <div className="text-sm font-bold text-slate-900 mt-1.5 flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="truncate">
                      {forecastData.modelEvaluation.evaluationAvailable
                        ? `MAPE ${forecastData.modelEvaluation.modelMAPE}%`
                        : 'Insufficient history'}
                    </span>
                  </div>
                  <button
                    onClick={onOpenModelModal}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 mt-2 flex items-center gap-1 cursor-pointer"
                  >
                    <span>
                      {forecastData.modelEvaluation.evaluationAvailable
                        ? `MAE Rs ${forecastData.modelEvaluation.modelMAE} · RMSE Rs ${forecastData.modelEvaluation.modelRMSE}`
                        : 'View methodology'}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Main Chart */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <BarChart2 className="w-5 h-5 text-emerald-600" />
                    <span>
                      {isNp
                        ? `मूल्य प्रवृत्ति र पूर्वानुमान: ${forecastData.nepaliName}`
                        : `Actual Trend & AI Projection: ${forecastData.commodityName}`}
                    </span>
                  </h2>
                  {priceAlertsEnabled && (
                    <button
                      onClick={() => handleOpenAlertForCrop(selectedCommodityId)}
                      className="text-xs text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5 text-amber-600" />
                      <span>Set Alert for Crop</span>
                    </button>
                  )}
                </div>
                {renderForecastChart()}
              </div>

              {/* Commodity-specific active alerts (Actual vs AI Prediction clearly tagged) */}
              {forecastData.alerts && forecastData.alerts.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Activity className="w-4 h-4 text-amber-600" />
                      <span>
                        {isNp
                          ? 'यस बालीका सक्रिय मूल्य सूचना'
                          : 'Active Market Alerts for This Commodity'}
                      </span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('alerts')}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      View all alerts &rarr;
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {forecastData.alerts.map((alert) => {
                      const badge = getBasisBadge(alert.basis);
                      return (
                        <div
                          key={alert.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.className}`}>
                              {badge.label}
                            </span>
                            <span className="text-[10px] uppercase font-bold text-slate-500">
                              {alert.severity}
                            </span>
                          </div>
                          <div className="font-bold text-slate-900">
                            {isNp ? alert.titleNp : alert.titleEn}
                          </div>
                          <p className="text-slate-600 leading-relaxed">
                            {isNp ? alert.explanationNp : alert.explanationEn}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Candidate Model Comparison Table (Transparent Real MAE / RMSE / MAPE) */}
              {forecastData.modelEvaluation.candidateMetrics &&
                forecastData.modelEvaluation.candidateMetrics.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <Info className="w-4 h-4 text-sky-600" />
                          <span>
                            {isNp
                              ? 'मोडेल परीक्षण तुलना (MAE, RMSE, MAPE)'
                              : 'Candidate errors during validation'}
                          </span>
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Validation selected the model using data through {forecastData.modelEvaluation.trainEndDate}.
                          {' '}The final test covers {forecastData.modelEvaluation.testStartDate} to {forecastData.modelEvaluation.testEndDate}.
                          {' '}Test MAPE was {forecastData.modelEvaluation.modelMAPE}% for the selected model and {forecastData.modelEvaluation.baselineMAPE}% for the last-price baseline.
                        </p>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                            <th className="py-2.5 px-3">Candidate Model</th>
                            <th className="py-2.5 px-3">MAE (NPR)</th>
                            <th className="py-2.5 px-3">RMSE (NPR)</th>
                            <th className="py-2.5 px-3">MAPE (%)</th>
                            <th className="py-2.5 px-3">Evaluated Points</th>
                            <th className="py-2.5 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {forecastData.modelEvaluation.candidateMetrics.map((c) => (
                            <tr
                              key={c.modelName}
                              className={c.isSelected ? 'bg-emerald-50/70 font-semibold text-emerald-950' : 'text-slate-700'}
                            >
                              <td className="py-2.5 px-3">{c.modelName}</td>
                              <td className="py-2.5 px-3">Rs {c.mae}</td>
                              <td className="py-2.5 px-3">Rs {c.rmse}</td>
                              <td className="py-2.5 px-3">{c.mape}%</td>
                              <td className="py-2.5 px-3">
                                {c.evaluationPoints} ({c.originsTested} origins)
                              </td>
                              <td className="py-2.5 px-3">
                                {c.isSelected ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                                    Selected (Best)
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Benchmarked</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

              {/* Selling Timing Decision Card */}
              {(() => {
                const badgeInfo = getSellingStateBadge(forecastData.sellingAdvice.state);
                const StateIcon = badgeInfo.icon;
                const advice = forecastData.sellingAdvice;

                return (
                  <div className={`rounded-2xl border p-6 shadow-xs ${badgeInfo.bg}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/10">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase flex items-center gap-1.5 ${badgeInfo.badge}`}>
                        <StateIcon className="w-4 h-4" />
                        <span>{badgeInfo.label}</span>
                      </span>
                      <div className="flex items-center gap-2">
                        {advice.suggestedSellingWindow && (
                          <div className="text-xs font-bold text-emerald-900 bg-white/80 px-3 py-1.5 rounded-xl border border-emerald-200">
                            Window: {advice.suggestedSellingWindow.startDate} to {advice.suggestedSellingWindow.endDate} (Est. Rs {advice.suggestedSellingWindow.expectedPrice}/{forecastData.unit})
                          </div>
                        )}
                        <button
                          onClick={handleExportPrintable}
                          className="px-3 py-1.5 text-xs font-bold bg-white text-slate-800 hover:bg-slate-50 border border-black/10 rounded-xl flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-600" />
                          <span>Export Report</span>
                        </button>
                      </div>
                    </div>
                    <div className="mt-4">
                      <h3 className="text-lg font-bold">{advice.headline}</h3>
                      <p className="text-xs sm:text-sm font-medium mt-1 opacity-90">{advice.suggestedAction}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
                      <div className="bg-white/80 rounded-xl p-4 border border-black/5">
                        <span className="text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-1.5">
                          <CheckCircle className="w-4 h-4 text-emerald-700" />
                          <span>{t.whyRecommended}</span>
                        </span>
                        <ul className="space-y-1.5 text-xs pl-4 list-disc">
                          {advice.reasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="bg-white/80 rounded-xl p-4 border border-black/5">
                        <span className="text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-1.5">
                          <Archive className="w-4 h-4 text-amber-700" />
                          <span>{t.storageAdvisory}</span>
                        </span>
                        <div className="space-y-1 text-xs">
                          <div><strong>{t.canStore}:</strong> {advice.storageAdvice.canStore ? 'Yes' : 'No (Highly Perishable)'}</div>
                          <div><strong>{t.shelfLife}:</strong> ~{advice.storageAdvice.maxDays} days</div>
                          <div><strong>{t.spoilageRisk}:</strong> {advice.storageAdvice.spoilageRisk}</div>
                          <div className="pt-1 text-[11px] italic">{advice.storageAdvice.recommendedConditions}</div>
                        </div>
                      </div>
                    </div>
                    {advice.riskWarnings.length > 0 && (
                      <div className="mt-4 p-3.5 bg-black/5 rounded-xl text-xs space-y-1">
                        <span className="font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                          <span>{t.risksAlerts}:</span>
                        </span>
                        <ul className="pl-4 list-disc space-y-0.5">
                          {advice.riskWarnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="mt-4 pt-3 border-t border-black/10 text-[11px] opacity-75">
                      {advice.disclaimer}
                    </div>
                  </div>
                );
              })()}

              {/* Post-Harvest Transport Guidance */}
              <div className="bg-linear-to-r from-sky-50 via-teal-50 to-emerald-50 rounded-2xl border border-sky-200/80 p-5 shadow-xs">
                <div className="flex items-center gap-2 pb-3 border-b border-sky-200/60">
                  <div className="w-8 h-8 rounded-xl bg-sky-700 text-white flex items-center justify-center">
                    <Truck className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-stone-900 text-xs sm:text-sm">
                      {isNp ? 'बाली कटानी तथा बजार ढुवानी सल्लाह' : 'Harvest & Market Road Transport Guidance'}
                    </h4>
                    <span className="text-[11px] text-stone-500">
                      General post-harvest handling guidance (not a live road or route feed)
                    </span>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-white/85 rounded-xl border border-stone-200/60">
                    <strong className="block mb-1">Highway &amp; Route Checks</strong>
                    <p className="text-stone-600 text-[11px]">
                      Verify local weather and road conditions before dispatch. This app does not include live traffic or landslide data.
                    </p>
                  </div>
                  <div className="p-3 bg-white/85 rounded-xl border border-stone-200/60">
                    <strong className="block mb-1">Spoilage Prevention</strong>
                    <p className="text-stone-600 text-[11px]">
                      For {forecastData.commodityName}, use clean ventilated crates, avoid sun exposure, and do not overfill sacks.
                    </p>
                  </div>
                  <div className="p-3 bg-white/85 rounded-xl border border-stone-200/60">
                    <strong className="block mb-1">Verify Before Delivery</strong>
                    <p className="text-stone-600 text-[11px]">
                      Confirm current wholesale buying rates directly with the mandi or buyer — projections are not guaranteed sale prices.
                    </p>
                  </div>
                </div>
              </div>

              {/* 4-Week Numerical Forecast Table OR Honest Withheld Explanation */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <BarChart2 className="w-4 h-4 text-sky-600" />
                      <span>
                        {isNp
                          ? '४ हप्ताको AI मूल्य प्रक्षेपण तालिका'
                          : '4-Week AI Price Projections (Distinct From Actual Quotes)'}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {forecastData.forecastStatusReason ||
                        `Projection from the week ending ${forecastData.lastTrainedDate}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{t.exportCSV}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPrintable}
                      className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-700" />
                      <span>{t.exportPDF}</span>
                    </button>
                  </div>
                </div>

                {forecastData.forecasts.length > 0 ? (
                  <div className="overflow-x-auto mt-3">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                          <th className="py-2.5 px-3">Horizon</th>
                          <th className="py-2.5 px-3">Target Date</th>
                          <th className="py-2.5 px-3">AI Projected Price</th>
                          <th className="py-2.5 px-3">Change from last closed week</th>
                          <th className="py-2.5 px-3">Approx. 80% range</th>
                          <th className="py-2.5 px-3">Approx. 95% range</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {forecastData.forecasts.map((f) => (
                          <tr key={f.weekNumber} className="hover:bg-slate-50/60">
                            <td className="py-3 px-3 font-bold text-slate-900">Week {f.weekNumber}</td>
                            <td className="py-3 px-3">{f.date}</td>
                            <td className="py-3 px-3 font-bold text-sky-800 text-sm">
                              Rs {f.predictedPrice} <span className="text-[11px] font-normal text-slate-500">/{forecastData.unit}</span>
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-md font-bold text-[11px] ${
                                  f.pctChangeFromLatest >= 0
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {f.pctChangeFromLatest >= 0 ? '+' : ''}
                                {f.pctChangeFromLatest}%
                              </span>
                            </td>
                            <td className="py-3 px-3">Rs {f.confidenceLower80} – Rs {f.confidenceUpper80}</td>
                            <td className="py-3 px-3 text-slate-500">Rs {f.confidenceLower95} – Rs {f.confidenceUpper95}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                    <strong>
                      {isNp
                        ? '४-हप्ताको पूर्वानुमान उपलब्ध छैन'
                        : '4-Week AI Forecast Safely Withheld'}
                    </strong>
                    <p className="mt-1 leading-relaxed">
                      {forecastData.forecastStatusReason ||
                        'AgriSense only publishes 4-week forecasts when at least 20 consecutive closed weeks are available for the same product, market and unit.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 2: COMMODITY COMPARISON                                      */}
      {/* ================================================================ */}
      {activeTab === 'compare' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {isNp ? 'कृषि उपजहरूको तुलना' : 'Side-by-Side Commodity Comparison'}
                </h2>
                <p className="text-xs text-slate-500">
                  Select up to 8 commodities to compare verified prices, min–max spreads, fluctuations, and data freshness.
                </p>
              </div>
              <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                {compareIds.length} / 8 selected
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {commodities.slice(0, 24).map((c) => {
                const picked = compareIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleToggleCompareId(c.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                      picked
                        ? 'bg-emerald-700 text-white border-emerald-800'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                    }`}
                  >
                    {picked ? '✓ ' : '+ '}
                    {isNp ? c.nepaliName : c.name}
                  </button>
                );
              })}
            </div>
          </div>

          {compareLoading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Loading comparison data...
            </div>
          ) : (
            <>
              {renderComparisonChart()}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                      <th className="py-2.5 px-3">Commodity</th>
                      <th className="py-2.5 px-3">Latest Actual</th>
                      <th className="py-2.5 px-3">Min–Max (Spread %)</th>
                      <th className="py-2.5 px-3">vs Prev</th>
                      <th className="py-2.5 px-3">vs 4 Wk</th>
                      <th className="py-2.5 px-3">Quote / week ending</th>
                      <th className="py-2.5 px-3">Source / Status</th>
                      <th className="py-2.5 px-3">Forecast</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {comparisons.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3 font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={() => {
                              handleSelectCommodity(row.id);
                              setActiveTab('overview');
                            }}
                            className="hover:text-emerald-700 hover:underline cursor-pointer text-left"
                          >
                            {isNp ? row.nepaliName : row.name}
                          </button>
                        </td>
                        <td className="py-3 px-3 font-extrabold text-slate-900">
                          Rs {row.latestPrice}/{row.unit}
                        </td>
                        <td className="py-3 px-3">
                          Rs {row.minPrice}–{row.maxPrice}{' '}
                          <span className="text-[10px] text-slate-500">({row.spreadPct}%)</span>
                        </td>
                        <td className="py-3 px-3 font-semibold">
                          {row.changeVsPrevPct === null ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span className={row.changeVsPrevPct >= 0 ? 'text-emerald-700' : 'text-amber-700'}>
                              {row.changeVsPrevPct >= 0 ? '+' : ''}
                              {row.changeVsPrevPct}%
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-semibold">
                          {row.changeVs4WkPct === null ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <span className={row.changeVs4WkPct >= 0 ? 'text-emerald-700' : 'text-amber-700'}>
                              {row.changeVs4WkPct >= 0 ? '+' : ''}
                              {row.changeVs4WkPct}%
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">{row.latestDate}</td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              row.isFresh
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            {row.isFresh ? 'Live Fresh' : row.sourceType === 'official_live' ? 'Stale Live' : 'Historical'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[11px] text-slate-600">
                          {row.forecastAvailability === 'available_live'
                            ? 'Live 4-wk ready'
                            : row.forecastAvailability === 'historical_only'
                              ? 'Historical only'
                              : row.forecastAvailability === 'insufficient_recent_data'
                                ? 'Gap — paused'
                                : 'Short history'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 3: SMART ALERTS & FLUCTUATIONS                               */}
      {/* ================================================================ */}
      {activeTab === 'alerts' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isNp ? 'स्मार्ट मूल्य अलर्ट र बजार उतारचढाव' : 'Smart Price Alerts & Market Fluctuations'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically detects significant increases, drops, unusual volatility (z-score), wide spreads, and stale data — clearly distinguishing <strong>Actual Market Prices</strong> from <strong>AI Predictions</strong>.
              </p>
            </div>
            {priceAlertsEnabled && (
              <button
                type="button"
                onClick={() => handleOpenAlertForCrop(selectedCommodityId)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Manage My Threshold Rules</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `All (${marketAlerts.length})` },
              {
                id: 'actual_market_price',
                label: `Actual Market Price (${marketAlerts.filter((a) => a.basis === 'actual_market_price').length})`,
              },
              {
                id: 'ai_prediction',
                label: `AI Predictions (${marketAlerts.filter((a) => a.basis === 'ai_prediction').length})`,
              },
              {
                id: 'data_quality',
                label: `Data Quality (${marketAlerts.filter((a) => a.basis === 'data_quality').length})`,
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setAlertBasisFilter(pill.id as 'all' | MarketAlertBasis)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                  alertBasisFilter === pill.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {filteredMarketAlerts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
              No alerts in this category right now.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredMarketAlerts.map((alert) => {
                const badge = getBasisBadge(alert.basis);
                return (
                  <div
                    key={alert.id}
                    className={`rounded-2xl border p-4 shadow-2xs space-y-2 text-xs ${
                      alert.severity === 'critical'
                        ? 'bg-rose-50/60 border-rose-200'
                        : alert.severity === 'warning'
                          ? 'bg-amber-50/60 border-amber-200'
                          : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.className}`}>
                        {badge.label}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-slate-500">
                        {alert.severity} · {alert.observationDate || 'N/A'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectCommodity(alert.commodityId);
                          setActiveTab('overview');
                        }}
                        className="font-bold text-slate-900 hover:text-emerald-700 hover:underline text-left cursor-pointer"
                      >
                        {isNp ? alert.nepaliName : alert.commodityName}
                      </button>
                      {alert.pctChange !== undefined && (
                        <span
                          className={`font-extrabold ${
                            alert.pctChange >= 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {alert.pctChange >= 0 ? '+' : ''}
                          {alert.pctChange}%
                        </span>
                      )}
                    </div>
                    <div className="font-semibold text-slate-800">
                      {isNp ? alert.titleNp : alert.titleEn}
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {isNp ? alert.explanationNp : alert.explanationEn}
                    </p>
                    <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-200/70">
                      Source: {alert.sourceName} · Market: {alert.marketLocation}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 4: VERIFIED SOURCES, IMMUTABLE AUDIT LOG & AWS FREE TIER     */}
      {/* ================================================================ */}
      {activeTab === 'sources' && (
        <div className="space-y-6">
          {/* Official Nepalese Sources Directory */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isNp ? 'प्रमाणित नेपाली कृषि तथ्याङ्क स्रोतहरू' : 'Verified Official Nepalese Market Sources'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                AgriSense prioritizes official government sources and clearly discloses when a portal does not publish a public REST API.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sources.map((src) => (
                <div key={src.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400">Priority #{src.priority} · {src.type.replaceAll('_', ' ')}</span>
                      <h3 className="font-bold text-slate-900 text-sm">{src.name}</h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                        src.status === 'active'
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : src.status === 'reference_only'
                            ? 'bg-slate-200 text-slate-700 border-slate-300'
                            : 'bg-amber-100 text-amber-900 border-amber-300'
                      }`}
                    >
                      {src.status.replaceAll('_', ' ')}
                    </span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{src.notes}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-[11px] text-slate-500">
                    <span>Last Pub: {src.lastPublicationDate || '—'} · Last Check: {formatIsoShort(src.lastCheckedAt)}</span>
                    {src.url.startsWith('https://') ? (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                      >
                        Open source <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-400">{src.url}</span>
                    )}
                  </div>
                  {src.lastError && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      Last sync issue: {src.lastError}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Immutable Observation Ledger Audit Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-700" />
                  <span>
                    Immutable Observation Audit Trail:{' '}
                    {historyAudit ? historyAudit.commodityName : selectedCommodityId}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Records are append-only in <code className="text-[11px] bg-slate-100 px-1 rounded">datasets/market-runtime/kalimati.ndjson</code>. Revised quotes from the same date are preserved as separate revision entries without overwriting history.
                </p>
              </div>
              {marketStatus && (
                <div className="text-[11px] font-semibold text-slate-600 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                  Total immutable live records: <strong>{marketStatus.immutableRecordsCount ?? 0}</strong> · Revisions: <strong>{marketStatus.revisionsCount ?? 0}</strong>
                </div>
              )}
            </div>
            {historyAudit && historyAudit.liveImmutableRecords.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                      <th className="py-2 px-3">Publication Date</th>
                      <th className="py-2 px-3">Collected At</th>
                      <th className="py-2 px-3">Min / Avg / Max</th>
                      <th className="py-2 px-3">Unit</th>
                      <th className="py-2 px-3">Market Location</th>
                      <th className="py-2 px-3">Revision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyAudit.liveImmutableRecords.map((rec) => (
                      <tr key={rec.observationId}>
                        <td className="py-2 px-3 font-semibold">{rec.publicationDate}</td>
                        <td className="py-2 px-3 text-slate-500">{formatIsoShort(rec.collectedAt)}</td>
                        <td className="py-2 px-3">
                          Rs {rec.minPrice} / <strong>Rs {rec.avgPrice}</strong> / Rs {rec.maxPrice}
                        </td>
                        <td className="py-2 px-3">{rec.unit}</td>
                        <td className="py-2 px-3">{rec.marketLocation}</td>
                        <td className="py-2 px-3">
                          {rec.isRevision ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                              Revision
                            </span>
                          ) : (
                            <span className="text-[10px] text-emerald-700 font-bold">Original</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-4 border border-dashed border-slate-300">
                No live Kalimati API records have been archived for this commodity yet. Historical records are retained separately from the 2013–2021 dataset.
              </p>
            )}
          </div>

          {/* Recent Sync Logs */}
          {marketStatus && marketStatus.recentLogs.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Recent Collection &amp; Sync Logs</h3>
              <div className="space-y-2 text-xs">
                {marketStatus.recentLogs.map((log, i) => (
                  <div
                    key={`${log.retrievedAt}-${i}`}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="text-slate-800">{log.status}</span>
                    <span className="text-[10px] text-slate-500 shrink-0">
                      {formatIsoShort(log.retrievedAt)} · Pub {log.date}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AWS Free Plan / Zero-NPR Integration Summary */}
          {awsStatus && (
            <div className="bg-linear-to-r from-slate-900 to-emerald-950 text-white rounded-2xl p-5 shadow-md space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cloud className="w-5 h-5 text-emerald-400" />
                  <div>
                    <h3 className="text-sm font-bold">AWS Free Plan / Zero-NPR Automation Blueprint</h3>
                    <p className="text-[11px] text-emerald-200/90">
                      {awsStatus.budgetPolicy} · Live cloud resources created: <strong>No (Templates prepared locally)</strong>
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-mono bg-white/10 px-2.5 py-1 rounded-lg">
                  {awsStatus.templatePath}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {awsStatus.services.map((svc) => (
                  <div key={svc.name} className="bg-white/10 border border-white/10 rounded-xl p-3">
                    <div className="font-bold text-emerald-300">{svc.name}</div>
                    <div className="text-[10px] text-white/75 mt-0.5">{svc.tier}</div>
                    <div className="text-[11px] text-white/95 mt-1">{svc.usage}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* User Price Alert Rules Modal */}
      {isAlertModalOpen && priceAlertsEnabled && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-linear-to-tr from-amber-500 to-amber-600 text-white flex items-center justify-center">
                  <BellRing className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{t.priceAlertsTitle}</h3>
                  <p className="text-[11px] text-slate-500">
                    Price thresholds check <strong>actual market quotes</strong>; selling windows use <strong>AI predictions</strong>.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAlertModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
                {t.priceAlertEmailNotice}
              </p>

              {alertSuccessMsg && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-2xl text-xs font-semibold text-emerald-900 flex items-center gap-2.5">
                  <Check className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>{alertSuccessMsg}</span>
                </div>
              )}
              {alertPersistenceError && (
                <div role="alert" className="p-3.5 bg-red-50 border border-red-300 rounded-2xl text-xs font-semibold text-red-900">
                  {alertPersistenceError}
                </div>
              )}

              <form onSubmit={handleSubscribeAlert} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Target Crop / कृषि उपज
                    </label>
                    <select
                      value={alertCommodityId}
                      onChange={(e) => {
                        setAlertCommodityId(e.target.value);
                        const match = commodities.find((c) => c.id === e.target.value);
                        if (match && match.latestPrice > 0) {
                          setAlertTargetPrice(Math.max(5, Math.round(match.latestPrice * 1.15)));
                        }
                      }}
                      className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800"
                    >
                      {commodities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {isNp ? c.nepaliName : c.name} (Rs {c.latestPrice}/{c.unit}, {c.latestDate})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 mb-1 block">{t.alertCondition}</label>
                    <select
                      value={alertCondition}
                      onChange={(e) =>
                        setAlertCondition(
                          e.target.value as 'rises_above' | 'drops_below' | 'selling_window',
                        )
                      }
                      className="w-full text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800"
                    >
                      <option value="rises_above">📈 [Actual Price] {t.risesAbove}</option>
                      <option value="drops_below">📉 [Actual Price] {t.dropsBelow}</option>
                      <option value="selling_window">⏱️ [AI Forecast] {t.sellingWindowAlert}</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-slate-700">{t.targetPrice}</label>
                      <span className="text-[11px] text-emerald-700 font-bold">
                        Latest: Rs {commodities.find((c) => c.id === alertCommodityId)?.latestPrice ?? 0}/
                        {commodities.find((c) => c.id === alertCommodityId)?.unit ?? 'unit'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="5"
                        max="3000"
                        step="any"
                        disabled={alertCondition === 'selling_window'}
                        value={alertTargetPrice}
                        onChange={(e) => setAlertTargetPrice(Number(e.target.value))}
                        className="w-full text-sm font-extrabold bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-900"
                        required={alertCondition !== 'selling_window'}
                      />
                      <button
                        type="button"
                        onClick={() => setAlertTargetPrice((prev) => prev + 5)}
                        className="px-2.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-xs font-bold rounded-xl cursor-pointer"
                      >
                        +5
                      </button>
                      <button
                        type="button"
                        onClick={() => setAlertTargetPrice((prev) => Math.max(5, prev - 5))}
                        className="px-2.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-xs font-bold rounded-xl cursor-pointer"
                      >
                        -5
                      </button>
                    </div>
                    {alertCondition !== 'selling_window' && (
                      <div className="flex items-center gap-1.5 mt-1.5">
                        {(() => {
                          const cur = commodities.find((c) => c.id === alertCommodityId)?.latestPrice || 60;
                          const spikeRate = Math.max(5, Math.round(cur * 1.2));
                          const dropRate = Math.max(5, Math.round(cur * 0.85));
                          return (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setAlertTargetPrice(spikeRate);
                                  setAlertCondition('rises_above');
                                }}
                                className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium cursor-pointer"
                              >
                                +20% (Rs {spikeRate})
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAlertTargetPrice(dropRate);
                                  setAlertCondition('drops_below');
                                }}
                                className="text-[10px] px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium cursor-pointer"
                              >
                                -15% (Rs {dropRate})
                              </button>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={alertSaving || alertsLoading}
                  className="w-full py-3.5 bg-linear-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-extrabold rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  <span>{t.subscribeButton}</span>
                </button>
              </form>

              <div className="pt-4 border-t border-slate-100 space-y-2">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <BellRing className="w-4 h-4 text-emerald-600" />
                  <span>
                    {t.activeAlerts} ({subscribedAlerts.length})
                  </span>
                </h4>
                {alertsLoading && (
                  <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">{t.priceAlertsLoading}</p>
                )}
                {!alertsLoading &&
                  subscribedAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 text-xs ${
                        alert.active ? 'bg-slate-50 border-slate-200' : 'bg-slate-50/50 border-slate-100 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleAlert(alert)}
                          disabled={alertSaving}
                          className={`w-4 h-4 rounded-full border flex items-center justify-center cursor-pointer ${
                            alert.active ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                          }`}
                        >
                          {alert.active && <Check className="w-3 h-3 stroke-3" />}
                        </button>
                        <div>
                          <div className="font-bold text-slate-900">
                            {isNp ? alert.commodityNepaliName || alert.commodityName : alert.commodityName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {alert.condition === 'rises_above' && `[Actual Price] ${t.risesAbove}: Rs ${alert.targetPrice}`}
                            {alert.condition === 'drops_below' && `[Actual Price] ${t.dropsBelow}: Rs ${alert.targetPrice}`}
                            {alert.condition === 'selling_window' && `[AI Forecast] ${t.sellingWindowAlert}`}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                            alert.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {alert.active ? t.priceAlertActive : t.priceAlertPaused}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAlert(alert.id)}
                          disabled={alertSaving}
                          className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          aria-label={t.deletePriceAlert}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                {!alertsLoading && subscribedAlerts.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500">
                    {t.noPriceAlerts}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
