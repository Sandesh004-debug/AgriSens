import { SensorTools, measurement, type FarmOption } from './SensorTools';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Info,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import type {
  AppUser,
  FarmerRecord,
  IoTSensorNode,
  ModelMetricsSummary,
  WeatherForecastData,
} from '../types';
import type { Language } from '../data/translations';
import { MarketIntelligence } from './MarketIntelligence';
import { WeatherView } from './WeatherView';
import { AdminFarmerManagement } from './AdminFarmerManagement';

type AdminEnvelope<T> = T & { success?: boolean; error?: string };

async function getAdminData<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const data = await response.json() as AdminEnvelope<T>;
  if (!response.ok || data.success !== true) {
    throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
  }
  return data;
}

function isFarmerRecord(value: unknown): value is FarmerRecord {
  if (!value || typeof value !== 'object') return false;
  const farmer = value as Partial<FarmerRecord>;
  return typeof farmer.id === 'string' &&
    typeof farmer.name === 'string' &&
    typeof farmer.email === 'string' &&
    typeof farmer.phone === 'string' &&
    typeof farmer.district === 'string' &&
    typeof farmer.region === 'string' &&
    typeof farmer.farmName === 'string' &&
    typeof farmer.landAreaRopani === 'number' &&
    Array.isArray(farmer.primaryCrops) &&
    typeof farmer.registeredDate === 'string' &&
    (farmer.status === 'active' || farmer.status === 'inactive');
}

type AdminIoTNode = IoTSensorNode;

function isAdminIoTNode(value: unknown): value is AdminIoTNode {
  if (!value || typeof value !== 'object') return false;
  const node = value as Partial<AdminIoTNode>;
  return typeof node.deviceId === 'string' &&
    typeof node.name === 'string' &&
    typeof node.locationDistrict === 'string' &&
    typeof node.status === 'string' &&
    (node.lastPingTime === null || typeof node.lastPingTime === 'string') &&
    (node.telemetry === null || typeof node.telemetry?.timestamp === 'string');
}

interface MarketStatus {
  dataSource: string;
  lastUpdated: string;
  lastObservationDate: string;
  totalCommoditiesTracked: number;
  recentLogs: Array<{ retrievedAt: string; date: string; recordsCount: number; status: string }>;
}

interface MarketCommodity {
  id: string;
  name: string;
  unit: string;
  latestPrice: number;
  latestDate: string;
}

interface AdminSystemStatus {
  storage?: { type: string; status: string };
  weather?: { provider: string; credentialsRequired: boolean; requestMonitoring: string };
  market?: { provider: string; status: string; lastUpdated: string; lastObservationDate: string };
  googleAuthentication?: { configured: boolean };
  iot?: { registryType: string; registeredDevices: number; onlineDevices: number };
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function reportCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
}

function downloadCsv(filename: string, rows: unknown[][]): void {
  const content = rows.map((row) =>
    row.map((value) => `"${reportCell(value).replaceAll('"', '""')}"`).join(','),
  ).join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

interface AdminDashboardPagesProps {
  page: string;
  lang: Language;
  currentUser: AppUser;
  selectedDistrict: string;
  onSelectDistrict: (district: string) => void;
  onNavigate: (page: 'recommendations' | 'iot') => void;
  onOpenModelMetrics: () => void;
}

export const AdminDashboardPages: React.FC<AdminDashboardPagesProps> = ({
  page,
  lang,
  currentUser,
  selectedDistrict,
  onSelectDistrict,
  onNavigate,
  onOpenModelMetrics,
}) => {
  if (page === 'users') {
    return (
      <AdminFarmerManagement
        lang={lang}
        currentUser={currentUser}
        onNavigateToCropPlan={() => onNavigate('recommendations')}
        onNavigateToIoT={() => onNavigate('iot')}
      />
    );
  }
  if (page === 'farms') return <FarmManagementPage lang={lang} />;
  if (page === 'recommendations') return <RecommendationsPage lang={lang} />;
  if (page === 'markets') return <MarketManagementPage lang={lang} onOpenModelMetrics={onOpenModelMetrics} />;
  if (page === 'weather') {
    return <WeatherView lang={lang} selectedDistrict={selectedDistrict} onSelectDistrict={onSelectDistrict} />;
  }
  if (page === 'iot') return <IoTManagementPage lang={lang} />;
  if (page === 'models') return <ModelManagementPage lang={lang} />;
  if (page === 'reports') return <ReportsPage lang={lang} selectedDistrict={selectedDistrict} />;
  if (page === 'settings') return <SystemSettingsPage lang={lang} />;
  if (page === 'profile') return <AdminProfilePage lang={lang} currentUser={currentUser} />;
  return null;
};

const FarmManagementPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const isEnglish = lang === 'en';
  const [farms, setFarms] = useState<FarmerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('all');
  const [selectedFarm, setSelectedFarm] = useState<FarmerRecord | null>(null);

  const loadFarms = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAdminData<{ farmers?: unknown }>('/api/admin/farmers');
      if (!Array.isArray(data.farmers) || !data.farmers.every(isFarmerRecord)) {
        throw new Error('The server returned invalid farm records.');
      }
      setFarms(data.farmers);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Farm records could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFarms();
  }, []);

  const filteredFarms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return farms.filter((farm) =>
      (region === 'all' || farm.region.toLowerCase() === region) &&
      (!needle || [
        farm.farmName,
        farm.name,
        farm.district,
        farm.municipality ?? '',
        ...farm.primaryCrops,
      ].some((value) => value.toLowerCase().includes(needle))),
    );
  }, [farms, query, region]);

  return (
    <section className="space-y-5">
      <PageHeading
        eyebrow={isEnglish ? 'Farm management' : 'खेत व्यवस्थापन'}
        title={isEnglish ? 'Registered farm records' : 'दर्ता भएका खेतका अभिलेख'}
      />
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isEnglish ? 'Search farms, farmers, crops, districts' : 'खेत, किसान, बाली वा जिल्ला खोज्नुहोस्'} className="w-full rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm" />
        </label>
        <select value={region} onChange={(event) => setRegion(event.target.value)} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm">
          <option value="all">{isEnglish ? 'All regions' : 'सबै क्षेत्र'}</option>
          <option value="terai">Terai</option>
          <option value="hills">Hills</option>
          <option value="mountains">Mountains</option>
        </select>
        <button type="button" onClick={() => void loadFarms()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{isEnglish ? 'Refresh' : 'ताजा गर्नुहोस्'}
        </button>
      </div>
      {error && <ErrorBanner message={error} />}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        {loading ? <LoadingState text={isEnglish ? 'Loading farm records…' : 'खेतका अभिलेख लोड हुँदैछन्…'} /> : filteredFarms.length === 0 ? <EmptyState text={isEnglish ? 'No farm records match this search.' : 'यो खोजसँग मिल्ने खेतका अभिलेख छैनन्।'} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
                <tr>{[isEnglish ? 'Farm' : 'खेत', isEnglish ? 'Farmer' : 'किसान', isEnglish ? 'Location' : 'स्थान', isEnglish ? 'Region' : 'क्षेत्र', isEnglish ? 'Land' : 'क्षेत्रफल', isEnglish ? 'Crops' : 'बाली', ''].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredFarms.map((farm) => (
                  <tr key={farm.id} className="text-stone-700">
                    <td className="px-4 py-3 font-semibold text-stone-900">{farm.farmName}</td>
                    <td className="px-4 py-3">{farm.name}</td>
                    <td className="px-4 py-3">{farm.municipality ? `${farm.municipality}, ` : ''}{farm.district}</td>
                    <td className="px-4 py-3">{farm.region}</td>
                    <td className="px-4 py-3">{farm.landAreaRopani} ropani</td>
                    <td className="max-w-56 truncate px-4 py-3">{farm.primaryCrops.join(', ')}</td>
                    <td className="px-4 py-3"><button type="button" onClick={() => setSelectedFarm(farm)} className="font-semibold text-emerald-800 hover:underline">{isEnglish ? 'Details' : 'विवरण'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {selectedFarm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedFarm(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="farm-detail-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-xs font-bold uppercase tracking-wide text-emerald-800">{isEnglish ? 'Farm record' : 'खेतको अभिलेख'}</p><h2 id="farm-detail-title" className="mt-1 text-xl font-bold text-stone-900">{selectedFarm.farmName}</h2></div>
              <button type="button" onClick={() => setSelectedFarm(null)} aria-label={isEnglish ? 'Close details' : 'विवरण बन्द गर्नुहोस्'} className="rounded-lg px-2 py-1 text-stone-500 hover:bg-stone-100">×</button>
            </div>
            <dl className="mt-5 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <Detail label={isEnglish ? 'Farmer' : 'किसान'} value={selectedFarm.name} />
              <Detail label={isEnglish ? 'Contact' : 'सम्पर्क'} value={`${selectedFarm.email} · ${selectedFarm.phone}`} />
              <Detail label={isEnglish ? 'Location' : 'स्थान'} value={`${selectedFarm.municipality ?? ''} ${selectedFarm.district}`} />
              <Detail label={isEnglish ? 'Region' : 'क्षेत्र'} value={selectedFarm.region} />
              <Detail label={isEnglish ? 'Land area' : 'जग्गा क्षेत्रफल'} value={`${selectedFarm.landAreaRopani} ropani`} />
              <Detail label={isEnglish ? 'Registered' : 'दर्ता मिति'} value={selectedFarm.registeredDate} />
              <Detail label={isEnglish ? 'Crops' : 'बाली'} value={selectedFarm.primaryCrops.join(', ')} />
              <Detail label={isEnglish ? 'Sensor link' : 'सेन्सर जडान'} value={selectedFarm.iotDeviceId ?? (isEnglish ? 'No device linked' : 'उपकरण जडान छैन')} />
            </dl>
          </section>
        </div>
      )}
    </section>
  );
};

const RecommendationsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const isEnglish = lang === 'en';
  const [metrics, setMetrics] = useState<ModelMetricsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getAdminData<{ metrics?: ModelMetricsSummary }>('/api/admin/models/metrics')
      .then((data) => {
        if (!data.metrics?.cropRecommendation) throw new Error('Model metrics were not available.');
        if (active) setMetrics(data.metrics);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Model metrics could not be loaded.');
      });
    return () => { active = false; };
  }, []);

  return (
    <section className="space-y-5">
      <PageHeading eyebrow={isEnglish ? 'Crop recommendation monitoring' : 'बाली सिफारिस अनुगमन'} title={isEnglish ? 'Recommendations and model status' : 'सिफारिस तथा मोडेल स्थिति'} />
      <div className="max-w-xs">
        <MetricCard label={isEnglish ? 'Supported classes' : 'समर्थित वर्ग'} value={metrics?.cropRecommendation.classesCount.toLocaleString() ?? '—'} />
      </div>
      {error && <ErrorBanner message={error} />}
      {metrics && (
        <ModelMetricCard
          title={isEnglish ? 'Crop recommendation model' : 'बाली सिफारिस मोडेल'}
          model={metrics.cropRecommendation.modelVersion}
          dataset={metrics.cropRecommendation.datasetSize}
          accuracy={metrics.cropRecommendation.validationAccuracy}
          samples={metrics.cropRecommendation.validationSamples}
          core30Accuracy={metrics.cropRecommendation.core30Accuracy}
          core30Samples={metrics.cropRecommendation.core30Samples}
          familyTop5Accuracy={metrics.cropRecommendation.familyTop5Accuracy}
          description={metrics.cropRecommendation.ppfStatus ?? metrics.cropRecommendation.validationSplit}
        />
      )}
    </section>
  );
};

const MarketManagementPage: React.FC<{ lang: Language; onOpenModelMetrics: () => void }> = ({ lang, onOpenModelMetrics }) => {
  const isEnglish = lang === 'en';
  const [status, setStatus] = useState<MarketStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getAdminData<{ status?: MarketStatus }>('/api/market/status')
      .then((data) => {
        if (!data.status) throw new Error('Market status was not returned by the service.');
        if (active) setStatus(data.status);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Market status could not be loaded.');
      });
    return () => { active = false; };
  }, []);

  return (
    <section className="space-y-5">
      <PageHeading eyebrow={isEnglish ? 'Market price management' : 'बजार मूल्य व्यवस्थापन'} title={isEnglish ? 'Market data and forecasts' : 'बजार तथ्याङ्क तथा पूर्वानुमान'} />
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label={isEnglish ? 'Tracked commodities' : 'अनुगमन गरिएका बाली'} value={status?.totalCommoditiesTracked.toLocaleString() ?? '—'} />
        <MetricCard label={isEnglish ? 'Latest observation' : 'पछिल्लो अवलोकन'} value={status?.lastObservationDate ?? '—'} />
        <MetricCard label={isEnglish ? 'Data source' : 'तथ्याङ्क स्रोत'} value={status?.dataSource ?? '—'} />
        <MetricCard label={isEnglish ? 'Last updated' : 'पछिल्लो अद्यावधिक'} value={formatDate(status?.lastUpdated)} />
      </div>
      <MarketIntelligence lang={lang} onOpenModelModal={onOpenModelMetrics} />
    </section>
  );
};

const IoTManagementPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const isEnglish = lang === 'en';
  const [nodes, setNodes] = useState<AdminIoTNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [farms, setFarms] = useState<FarmOption[]>([]);
  const requestId = React.useRef(0);
  const loadNodes = async () => {
    const id = ++requestId.current;
    try {
      const data = await getAdminData<{ nodes?: unknown; farms: FarmOption[] }>('/api/admin/iot/nodes');
      if (id !== requestId.current) return;
      if (!Array.isArray(data.nodes) || !data.nodes.every(isAdminIoTNode)) {
        throw new Error('The server returned invalid device data.');
      }
      setNodes(data.nodes);
      setFarms(data.farms);
      setError(null);
    } catch (loadError) {
      if (id === requestId.current) setError(loadError instanceof Error ? loadError.message : 'Could not refresh devices.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };
  useEffect(() => {
    void loadNodes();
    const timer = window.setInterval(() => { if (!document.hidden) void loadNodes(); }, 15000);
    return () => { window.clearInterval(timer); requestId.current++; };
  }, []);

  const onlineCount = nodes.filter((node) => node.status === 'online').length;
  const latestReading = nodes.map((node) => node.telemetry?.timestamp).filter(Boolean).sort().at(-1);

  return (
    <section className="space-y-5">
      <PageHeading eyebrow={isEnglish ? 'IoT and soil monitoring' : 'IoT तथा माटो अनुगमन'} title={isEnglish ? 'Registered sensor devices' : 'दर्ता भएका सेन्सर उपकरण'} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label={isEnglish ? 'Registered devices' : 'दर्ता भएका उपकरण'} value={loading ? '—' : nodes.length.toLocaleString()} />
        <MetricCard label={isEnglish ? 'Connected' : 'जडान भएका'} value={loading ? '—' : onlineCount.toLocaleString()} />
        <MetricCard label={isEnglish ? 'Disconnected' : 'जडान नभएका'} value={loading ? '—' : (nodes.length - onlineCount).toLocaleString()} />
        <MetricCard label={isEnglish ? 'Latest sensor update' : 'पछिल्लो सेन्सर अद्यावधिक'} value={formatDate(latestReading)} />
      </div>
      <SensorTools nodes={nodes} farms={farms} refresh={loadNodes} />
      <p className="text-xs text-stone-600">Updates every 15 seconds. Devices go offline after five minutes without a fresh sample. Wokwi and browser readings are simulated.</p>
      {error && <ErrorBanner message={error} />}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        {loading ? <LoadingState text={isEnglish ? 'Loading devices…' : 'उपकरण लोड हुँदैछन्…'} /> : nodes.length === 0 ? <EmptyState text={isEnglish ? 'No registered devices are available.' : 'दर्ता भएका उपकरण छैनन्।'} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500"><tr>{['Device', 'District', 'Region', 'Source', 'Status', 'Last communication', 'Humidity', 'Air temp.', 'Soil moisture', 'Soil pH'].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead>
              <tbody className="divide-y divide-stone-100">
                {nodes.map((node) => <tr key={node.deviceId} className="text-stone-700">
                  <td className="px-4 py-3"><strong className="block text-stone-900">{node.name}</strong><code className="text-xs text-stone-500">{node.deviceId}</code></td>
                  <td className="px-4 py-3">{node.locationDistrict}</td>
                  <td className="px-4 py-3">{node.zone}</td>
                  <td className="px-4 py-3">{node.source}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${node.status === 'online' ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-700'}`}>{node.status}</span></td>
                  <td className="px-4 py-3">{formatDate(node.lastPingTime)}</td>
                  <td className="px-4 py-3"> {measurement(node.telemetry?.humidity, '%')}</td>
                  <td className="px-4 py-3">{measurement(node.telemetry?.airTemperature, ' °C')}</td>
                  <td className="px-4 py-3">{measurement(node.telemetry?.soilMoisture, '%')}</td>
                  <td className="px-4 py-3">{measurement(node.telemetry?.ph)}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <button type="button" onClick={() => void loadNodes()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{isEnglish ? 'Refresh devices' : 'उपकरण ताजा गर्नुहोस्'}</button>
    </section>
  );
};

const ModelManagementPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const isEnglish = lang === 'en';
  const [metrics, setMetrics] = useState<ModelMetricsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void getAdminData<{ metrics?: ModelMetricsSummary }>('/api/admin/models/metrics')
      .then((data) => {
        if (!data.metrics?.cropRecommendation || !data.metrics.marketForecasting) throw new Error('Model metadata was incomplete.');
        if (active) setMetrics(data.metrics);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Model metadata could not be loaded.');
      });
    return () => { active = false; };
  }, []);

  return (
    <section className="space-y-5">
      <PageHeading eyebrow={isEnglish ? 'Datasets and ML models' : 'डेटासेट तथा ML मोडेल'} title={isEnglish ? 'Model and dataset monitoring' : 'मोडेल तथा डेटासेट अनुगमन'} />
      {error && <ErrorBanner message={error} />}
      {metrics && (
        <div className="grid gap-4 xl:grid-cols-2">
          <ModelMetricCard
            title={isEnglish ? 'Crop recommendation model' : 'बाली सिफारिस मोडेल'}
            model={metrics.cropRecommendation.modelVersion}
            dataset={metrics.cropRecommendation.datasetSize}
            accuracy={metrics.cropRecommendation.validationAccuracy}
            samples={metrics.cropRecommendation.validationSamples}
            core30Accuracy={metrics.cropRecommendation.core30Accuracy}
            core30Samples={metrics.cropRecommendation.core30Samples}
            familyTop5Accuracy={metrics.cropRecommendation.familyTop5Accuracy}
            description={metrics.cropRecommendation.ppfStatus ?? metrics.cropRecommendation.validationSplit}
          />
          <article className="rounded-2xl border border-stone-200 bg-white p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">{isEnglish ? 'Market price model' : 'बजार मूल्य मोडेल'}</p>
            <h2 className="mt-2 text-lg font-bold text-stone-900">{metrics.marketForecasting.modelVersion}</h2>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <Detail label={isEnglish ? 'Dataset rows' : 'डेटासेट पङ्क्ति'} value={metrics.marketForecasting.datasetSize.toLocaleString()} />
              <Detail label={isEnglish ? 'Commodities' : 'बाली'} value={metrics.marketForecasting.supportedCommoditiesCount.toLocaleString()} />
              <Detail label={isEnglish ? 'Observation period' : 'अवलोकन अवधि'} value={`${metrics.marketForecasting.observationStartDate} – ${metrics.marketForecasting.observationEndDate}`} />
              <Detail label={isEnglish ? 'Forecast horizon' : 'पूर्वानुमान अवधि'} value={`${metrics.marketForecasting.testedHorizonWeeks} weeks`} />
            </dl>
            <p className="mt-4 text-xs leading-5 text-stone-600">{metrics.marketForecasting.predictionMethod}</p>
          </article>
        </div>
      )}
      <article className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="font-bold text-stone-900">{isEnglish ? 'Available source datasets' : 'उपलब्ध स्रोत डेटासेट'}</h2>
        <ul className="mt-3 space-y-3 text-sm text-stone-700">
          <li className="flex items-center justify-between gap-3 border-b border-stone-100 pb-3"><span>Nepal_Crop_Recommendation_Regional.csv</span><span className="text-xs text-emerald-800">{metrics?.cropRecommendation.datasetSize.toLocaleString() ?? '—'} rows</span></li>
          <li className="flex items-center justify-between gap-3"><span>Nepal_Market_Price_Prediction.csv</span><span className="text-xs text-emerald-800">{metrics?.marketForecasting.datasetSize.toLocaleString() ?? '—'} rows</span></li>
        </ul>
      </article>
    </section>
  );
};

type ReportType = 'farmers' | 'farms' | 'market' | 'weather' | 'devices' | 'models';
const ReportsPage: React.FC<{ lang: Language; selectedDistrict: string }> = ({ lang, selectedDistrict }) => {
  const isEnglish = lang === 'en';
  const [busy, setBusy] = useState<ReportType | 'print' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const exportReport = async (type: ReportType) => {
    setBusy(type);
    setError(null);
    setSuccess(null);
    try {
      if (type === 'farmers' || type === 'farms') {
        const data = await getAdminData<{ farmers?: unknown }>('/api/admin/farmers');
        if (!Array.isArray(data.farmers) || !data.farmers.every(isFarmerRecord)) throw new Error('Farmer report data was invalid.');
        const rows = type === 'farmers'
          ? [['Farmer ID', 'Name', 'Email', 'Phone', 'Status', 'Registration Date'], ...data.farmers.map((farmer) => [farmer.farmerId, farmer.name, farmer.email, farmer.phone, farmer.status, farmer.registeredDate])]
          : [['Farm', 'Owner', 'District', 'Region', 'Land Area (ropani)', 'Crops', 'Registration Date'], ...data.farmers.map((farmer) => [farmer.farmName, farmer.name, farmer.district, farmer.region, farmer.landAreaRopani, farmer.primaryCrops.join('; '), farmer.registeredDate])];
        downloadCsv(`${type}-report.csv`, rows);
      } else if (type === 'devices') {
        const data = await getAdminData<{ nodes?: unknown }>('/api/admin/iot/nodes');
        if (!Array.isArray(data.nodes) || !data.nodes.every(isAdminIoTNode)) throw new Error('Device report data was invalid.');
        downloadCsv('iot-device-report.csv', [['Device ID', 'Name', 'District', 'Region', 'Protocol', 'Status', 'Last Communication', 'Source', 'Humidity (%)', 'Air temperature (C)'], ...data.nodes.map((node) => [node.deviceId, node.name, node.locationDistrict, node.zone, node.protocol, node.status, node.lastPingTime, node.source, node.telemetry?.humidity, node.telemetry?.airTemperature])]);
      } else if (type === 'market') {
        const data = await getAdminData<{ commodities?: unknown }>('/api/market/commodities');
        if (!Array.isArray(data.commodities)) throw new Error('Market report data was invalid.');
        const commodities = data.commodities as MarketCommodity[];
        downloadCsv('market-price-report.csv', [['Crop', 'Latest observed average price', 'Unit', 'Observation date'], ...commodities.map((item) => [item.name, item.latestPrice, item.unit, item.latestDate])]);
      } else if (type === 'weather') {
        const response = await fetch(`/api/weather/forecast?locationId=${encodeURIComponent(selectedDistrict)}`);
        const data = await response.json() as WeatherForecastData & { error?: string };
        if (!response.ok || !data.success) throw new Error(data.error || `Weather report request failed (HTTP ${response.status}).`);
        downloadCsv('weather-report.csv', [
          ['Location', data.location.name],
          ['Data source', data.dataSource],
          ['Last updated', data.lastUpdated],
          ['Temperature (C)', data.current.temperature],
          ['Humidity (%)', data.current.relativeHumidity],
          ['Rainfall next 24 hours (mm)', data.rainfallSummary.next24HoursMm],
          ['Condition', data.current.condition],
        ]);
      } else {
        const data = await getAdminData<{ metrics?: ModelMetricsSummary }>('/api/admin/models/metrics');
        if (!data.metrics) throw new Error('Model report data was not available.');
        downloadCsv('model-performance-report.csv', [
          ['Model', 'Version', 'Dataset rows', 'Prior Core 30 Top-1 (%)', 'Prior 75-Family Top-5 (%)', 'Prior 102-Variety Top-1 (%)', 'Validation samples'],
          [
            'Crop recommendation',
            data.metrics.cropRecommendation.modelVersion,
            data.metrics.cropRecommendation.datasetSize,
            data.metrics.cropRecommendation.core30Accuracy ?? 'Not recorded',
            data.metrics.cropRecommendation.familyTop5Accuracy ?? 'Not recorded',
            data.metrics.cropRecommendation.validationAccuracy,
            data.metrics.cropRecommendation.validationSamples,
          ],
          ['Market forecasting', data.metrics.marketForecasting.modelVersion, data.metrics.marketForecasting.datasetSize, 'Not applicable', 'Not applicable', 'Not applicable', 'Not recorded'],
        ]);
      }
      setSuccess(isEnglish ? 'Report exported.' : 'प्रतिवेदन निर्यात भयो।');
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'The report could not be exported.');
    } finally {
      setBusy(null);
    }
  };

  const reports: Array<{ id: ReportType; label: string }> = [
    { id: 'farmers', label: isEnglish ? 'Farmer registrations' : 'किसान दर्ता' },
    { id: 'farms', label: isEnglish ? 'Farm records' : 'खेतका अभिलेख' },
    { id: 'market', label: isEnglish ? 'Observed market prices' : 'बजार मूल्य अवलोकन' },
    { id: 'weather', label: isEnglish ? 'Current weather data' : 'हालको मौसम तथ्याङ्क' },
    { id: 'devices', label: isEnglish ? 'IoT device status' : 'IoT उपकरण स्थिति' },
    { id: 'models', label: isEnglish ? 'Model evaluation metrics' : 'मोडेल मूल्याङ्कन मापन' },
  ];

  return (
    <section className="space-y-5">
      <PageHeading eyebrow={isEnglish ? 'Reports and analytics' : 'प्रतिवेदन तथा विश्लेषण'} title={isEnglish ? 'Export platform reports' : 'प्लेटफर्म प्रतिवेदन निर्यात'} />
      {error && <ErrorBanner message={error} />}
      {success && <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"><CheckCircle2 className="h-4 w-4" />{success}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {reports.map((report) => <button key={report.id} type="button" onClick={() => void exportReport(report.id)} disabled={busy !== null} className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-4 text-left font-semibold text-stone-800 transition hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-50"><span className="flex items-center gap-3"><FileText className="h-5 w-5 text-emerald-800" />{report.label}</span><Download className="h-4 w-4 text-stone-400" /></button>)}
      </div>
      <button type="button" onClick={() => { setBusy('print'); window.print(); setBusy(null); }} className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700"><Printer className="h-4 w-4" />{isEnglish ? 'Print this report page' : 'यो प्रतिवेदन पृष्ठ प्रिन्ट गर्नुहोस्'}</button>
      <InfoPanel>{isEnglish ? 'Generated files contain only the selected report fields. Device API keys and private integration credentials are not included.' : 'निर्यात फाइलमा चयन गरिएका प्रतिवेदनका विवरण मात्र हुन्छन्। उपकरणका API key वा गोप्य एकीकरण विवरण समावेश हुँदैनन्।'}</InfoPanel>
    </section>
  );
};

const SystemSettingsPage: React.FC<{ lang: Language }> = ({ lang }) => {
  const isEnglish = lang === 'en';
  const [status, setStatus] = useState<AdminSystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void getAdminData<AdminSystemStatus>('/api/admin/system-status')
      .then((data) => { if (active) setStatus(data); })
      .catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : 'System status could not be loaded.'); });
    return () => { active = false; };
  }, []);

  return (
    <section className="space-y-5">
      <PageHeading eyebrow={isEnglish ? 'System settings' : 'प्रणाली सेटिङ'} title={isEnglish ? 'Configuration and integrations' : 'कन्फिगरेसन तथा एकीकरण'} />
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <StatusCard title={isEnglish ? 'Storage' : 'भण्डारण'} detail={status?.storage?.type ?? '—'} status={status?.storage?.status ?? 'unknown'} />
        <StatusCard title={isEnglish ? 'Weather provider' : 'मौसम प्रदायक'} detail={status?.weather ? `${status.weather.provider} · ${status.weather.requestMonitoring}` : '—'} status={status?.weather ? 'available' : 'unknown'} />
        <StatusCard title={isEnglish ? 'Market data' : 'बजार तथ्याङ्क'} detail={status?.market ? `${status.market.provider} · ${status.market.lastObservationDate}` : '—'} status={status?.market?.status ?? 'unknown'} />
        <StatusCard title={isEnglish ? 'Google authentication' : 'Google प्रमाणीकरण'} detail={status?.googleAuthentication?.configured ? (isEnglish ? 'Client configured' : 'Client कन्फिगर गरिएको') : (isEnglish ? 'Not configured' : 'कन्फिगर गरिएको छैन')} status={status?.googleAuthentication?.configured ? 'configured' : 'not configured'} />
        <StatusCard title={isEnglish ? 'IoT communication' : 'IoT सञ्चार'} detail={status?.iot ? `${status.iot.onlineDevices}/${status.iot.registeredDevices} online · ${status.iot.registryType}` : '—'} status={status?.iot?.registryType ?? 'unknown'} />
      </div>
    </section>
  );
};

const AdminProfilePage: React.FC<{ lang: Language; currentUser: AppUser }> = ({ lang, currentUser }) => {
  const isEnglish = lang === 'en';
  const initials = currentUser.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return (
    <section className="space-y-5">
      <PageHeading eyebrow={isEnglish ? 'Administrator profile' : 'प्रशासक प्रोफाइल'} title={isEnglish ? 'Account profile' : 'खाता प्रोफाइल'} />
      <article className="flex flex-col gap-5 rounded-2xl border border-stone-200 bg-white p-6 sm:flex-row sm:items-center">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-2xl font-black text-emerald-900">{initials || <UserRound />}</div>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold text-stone-900">{currentUser.name}</h2>
          <p className="mt-1 text-sm text-stone-600">{currentUser.email}</p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold capitalize text-emerald-900"><ShieldCheck className="h-3.5 w-3.5" />{currentUser.role}</span>
        </div>
      </article>
      <div className="grid gap-3 sm:grid-cols-2">
        <Detail label={isEnglish ? 'Phone' : 'फोन'} value={currentUser.phone ?? (isEnglish ? 'Not provided' : 'उपलब्ध छैन')} />
        <Detail label={isEnglish ? 'Account created' : 'खाता सिर्जना'} value={currentUser.createdAt ?? (isEnglish ? 'Not recorded' : 'रेकर्ड छैन')} />
        <Detail label={isEnglish ? 'Assigned district' : 'तोकिएको जिल्ला'} value={currentUser.assignedDistrict ?? (isEnglish ? 'Not assigned' : 'तोकिएको छैन')} />
      </div>
    </section>
  );
};

const PageHeading: React.FC<{ eyebrow: string; title: string }> = ({ eyebrow, title }) => (
  <header>
    <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">{eyebrow}</p>
    <h2 className="mt-1 text-xl font-black text-stone-900 sm:text-2xl">{title}</h2>
  </header>
);

const MetricCard: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <article className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
    <p className="text-xs font-semibold text-stone-500">{label}</p>
    <p className="mt-2 break-words text-xl font-black text-stone-900">{value}</p>
  </article>
);

const ModelMetricCard: React.FC<{
  title: string;
  model: string;
  dataset: number;
  accuracy: number;
  samples: number;
  core30Accuracy?: number;
  core30Samples?: number;
  familyTop5Accuracy?: number;
  description: string;
}> = ({ title, model, dataset, accuracy, samples, core30Accuracy, core30Samples, familyTop5Accuracy, description }) => (
  <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
    <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">{title}</p>
    <h2 className="mt-2 text-lg font-bold text-stone-900">{model}</h2>
    <div className="mt-4 grid grid-cols-2 gap-3">
      {core30Accuracy !== undefined && (
        <MetricCard label="Prior Core 30 Top-1" value={`${core30Accuracy.toFixed(2)}%`} />
      )}
      {familyTop5Accuracy !== undefined && (
        <MetricCard label="Prior 75-Family Top-5" value={`${familyTop5Accuracy.toFixed(2)}%`} />
      )}
      <MetricCard label="Prior 102-Variety Top-1" value={`${accuracy.toFixed(2)}%`} />
      <MetricCard label="Validation samples" value={`${(core30Samples ?? samples).toLocaleString()} / ${samples.toLocaleString()}`} />
      <MetricCard label="Dataset rows" value={dataset.toLocaleString()} />
      <MetricCard label="Evaluation" value="Measured (80/20)" />
    </div>
    <p className="mt-4 text-xs leading-5 text-stone-600">{description}</p>
  </article>
);

const Detail: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl bg-stone-50 p-3">
    <dt className="text-xs font-semibold text-stone-500">{label}</dt>
    <dd className="mt-1 break-words text-sm font-medium text-stone-900">{value}</dd>
  </div>
);

const StatusCard: React.FC<{ title: string; detail: string; status: string }> = ({ title, detail, status }) => (
  <article className="rounded-2xl border border-stone-200 bg-white p-5">
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="font-bold text-stone-900">{title}</h2><p className="mt-2 text-sm text-stone-600">{detail}</p></div>
      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold capitalize text-emerald-900">{status}</span>
    </div>
  </article>
);

const InfoPanel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-900"><Info className="mt-0.5 h-4 w-4 shrink-0" />{children}</p>
);

const ErrorBanner: React.FC<{ message: string }> = ({ message }) => (
  <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{message}</p>
);

const LoadingState: React.FC<{ text: string }> = ({ text }) => <p role="status" className="p-8 text-center text-sm text-stone-500">{text}</p>;
const EmptyState: React.FC<{ text: string }> = ({ text }) => <p className="p-8 text-center text-sm text-stone-500">{text}</p>;
