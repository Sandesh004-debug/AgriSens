import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Building2,
  Cpu,
  Database,
  MapPin,
  Sprout,
  Users,
} from 'lucide-react';
import type { Language } from '../data/translations';

interface AdminAnalytics {
  totalFarmers: number;
  totalFarms: number;
  totalCultivatedRopani: number;
  cropFrequency: Record<string, number>;
  districtDistribution: Record<string, number>;
  registrationByMonth: Record<string, number>;
  iotSummary: {
    total: number;
    online: number;
    disconnected: number;
    latestTelemetryAt: string | null;
  };
  marketStatus: {
    dataSource: string;
    lastUpdated: string;
    lastObservationDate: string;
    totalCommoditiesTracked: number;
  };
}

interface MarketTrend {
  commodityName: string;
  unit: string;
  date: string;
  source: string;
  values: Array<{ date: string; price: number }>;
}

interface AdminOverviewProps {
  lang: Language;
}

export const AdminOverview: React.FC<AdminOverviewProps> = ({ lang }) => {
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [marketTrend, setMarketTrend] = useState<MarketTrend | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  const isEnglish = lang === 'en';

  useEffect(() => {
    let active = true;
    const loadAnalytics = async () => {
      try {
        const response = await fetch('/api/admin/extension-analytics');
        const data = await response.json() as { success?: boolean; error?: string } & Partial<AdminAnalytics>;
        if (!response.ok || !data.success || typeof data.totalFarmers !== 'number' ||
          typeof data.totalFarms !== 'number' || typeof data.totalCultivatedRopani !== 'number' ||
          !data.cropFrequency || !data.districtDistribution ||
          !data.registrationByMonth || !data.iotSummary || !data.marketStatus) {
          throw new Error(data.error || (isEnglish ? 'Could not load admin analytics.' : 'प्रशासनको तथ्याङ्क लोड गर्न सकिएन।'));
        }
        if (active) setAnalytics(data as AdminAnalytics);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Analytics request failed.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadAnalytics();
    return () => { active = false; };
  }, [isEnglish]);

  useEffect(() => {
    let active = true;
    const loadMarketTrend = async () => {
      try {
        const listResponse = await fetch('/api/market/commodities');
        const listData = await listResponse.json() as {
          success?: boolean;
          error?: string;
          commodities?: Array<{ id: string; name: string; unit: string }>;
        };
        if (!listResponse.ok || !listData.success || !Array.isArray(listData.commodities) || listData.commodities.length === 0) {
          throw new Error(listData.error || 'No market commodity data is available.');
        }
        const commodity = listData.commodities[0];
        const forecastResponse = await fetch(`/api/market/forecast/${encodeURIComponent(commodity.id)}`);
        const forecastData = await forecastResponse.json() as {
          success?: boolean;
          error?: string;
          data?: {
            latestObservation: { date: string; source: string };
            historicalTrend: Array<{ date: string; avgPrice: number }>;
          };
        };
        if (!forecastResponse.ok || !forecastData.success || !forecastData.data) {
          throw new Error(forecastData.error || 'Market history is unavailable.');
        }
        if (active) {
          setMarketTrend({
            commodityName: commodity.name,
            unit: commodity.unit,
            date: forecastData.data.latestObservation.date,
            source: forecastData.data.latestObservation.source,
            values: forecastData.data.historicalTrend.map((point) => ({ date: point.date, price: point.avgPrice })),
          });
        }
      } catch (loadError) {
        if (active) setMarketError(loadError instanceof Error ? loadError.message : 'Market trend could not be loaded.');
      }
    };
    void loadMarketTrend();
    return () => { active = false; };
  }, []);

  const registrationEntries = useMemo(
    () => Object.entries(analytics?.registrationByMonth ?? {}).sort(([a], [b]) => a.localeCompare(b)).slice(-6),
    [analytics],
  );
  const cropEntries = useMemo(
    () => Object.entries(analytics?.cropFrequency ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 6),
    [analytics],
  );
  const districtEntries = useMemo(
    () => Object.entries(analytics?.districtDistribution ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 6),
    [analytics],
  );
  const currentDate = new Intl.DateTimeFormat(isEnglish ? 'en' : 'ne', {
    dateStyle: 'medium',
  }).format(new Date());

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-2xl font-black text-stone-900 sm:text-3xl">{isEnglish ? 'Admin overview' : 'प्रशासन अवलोकन'}</h1>
        <p className="text-sm text-stone-500">{currentDate}</p>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}

      <section aria-label={isEnglish ? 'Platform statistics' : 'प्लेटफर्म तथ्याङ्क'} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard icon={Users} label={isEnglish ? 'Farmers' : 'किसान'} value={loading ? '—' : analytics?.totalFarmers.toLocaleString() ?? '—'} />
        <MetricCard icon={Building2} label={isEnglish ? 'Farms' : 'खेत'} value={loading ? '—' : analytics?.totalFarms.toLocaleString() ?? '—'} />
        <MetricCard icon={Sprout} label={isEnglish ? 'Cultivated land' : 'खेतीयोग्य जग्गा'} value={loading ? '—' : `${analytics?.totalCultivatedRopani.toLocaleString(undefined, { maximumFractionDigits: 1 }) ?? '—'} ${isEnglish ? 'ropani' : 'रोपनी'}`} />
        <MetricCard icon={BarChart3} label={isEnglish ? 'Market commodities' : 'बजारका बाली'} value={loading ? '—' : analytics?.marketStatus.totalCommoditiesTracked.toLocaleString() ?? '—'} description={analytics?.marketStatus.lastObservationDate ? `${isEnglish ? 'Updated' : 'अद्यावधिक'} ${analytics.marketStatus.lastObservationDate}` : undefined} />
        <MetricCard icon={Cpu} label={isEnglish ? 'IoT devices' : 'IoT उपकरण'} value={loading ? '—' : analytics?.iotSummary.total.toLocaleString() ?? '—'} description={analytics ? `${analytics.iotSummary.online} ${isEnglish ? 'online' : 'अनलाइन'} · ${analytics.iotSummary.disconnected} ${isEnglish ? 'offline' : 'अफलाइन'}` : undefined} />
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <ChartCard title={isEnglish ? 'Farmer registrations by month' : 'महिनाअनुसार किसान दर्ता'} icon={Activity} loading={loading} empty={!registrationEntries.length} emptyLabel={isEnglish ? 'No registration dates are available.' : 'दर्ता मिति उपलब्ध छैन।'}>
          <BarList entries={registrationEntries.map(([month, count]) => [formatMonth(month, isEnglish), count])} />
        </ChartCard>
        <ChartCard title={isEnglish ? 'Farmer-reported crops' : 'किसानले उल्लेख गरेका बाली'} icon={Sprout} loading={loading} empty={!cropEntries.length} emptyLabel={isEnglish ? 'No farmer crop records are available.' : 'किसानका बाली अभिलेख छैनन्।'}>
          <BarList entries={cropEntries} />
        </ChartCard>
        <ChartCard title={isEnglish ? 'Farmers by district' : 'जिल्लाअनुसार किसान'} icon={MapPin} loading={loading} empty={!districtEntries.length} emptyLabel={isEnglish ? 'No district records are available.' : 'जिल्लाका अभिलेख उपलब्ध छैनन्।'}>
          <BarList entries={districtEntries} />
        </ChartCard>
        <ChartCard title={isEnglish ? 'Market price history' : 'बजार मूल्य इतिहास'} icon={Database} loading={!marketTrend && !marketError} empty={!marketTrend?.values.length} emptyLabel={marketError ?? (isEnglish ? 'No historical price series is available.' : 'ऐतिहासिक मूल्य शृङ्खला उपलब्ध छैन।')}>
          {marketTrend && <MarketTrendChart trend={marketTrend} />}
        </ChartCard>
      </section>

    </div>
  );
};

const MetricCard: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  description?: string;
}> = ({ icon: Icon, label, value, description }) => (
  <article className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
    <div className="flex items-center gap-2 text-xs font-semibold text-stone-600"><Icon className="h-4 w-4 text-emerald-700" />{label}</div>
    <p className="mt-3 text-2xl font-black text-stone-900">{value}</p>
    {description && <p className="mt-1 text-[11px] leading-4 text-stone-500">{description}</p>}
  </article>
);

const ChartCard: React.FC<{
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  loading: boolean;
  empty: boolean;
  emptyLabel: string;
  children: React.ReactNode;
}> = ({ title, icon: Icon, loading, empty, emptyLabel, children }) => (
  <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
    <h2 className="flex items-center gap-2 font-bold text-stone-900"><Icon className="h-4 w-4 text-emerald-700" />{title}</h2>
    {loading ? <p className="mt-4 text-sm text-stone-500">Loading…</p> : empty ? <p className="mt-4 rounded-xl bg-stone-50 p-4 text-sm text-stone-500">{emptyLabel}</p> : <div className="mt-4">{children}</div>}
  </article>
);

const BarList: React.FC<{ entries: Array<[string, number]> }> = ({ entries }) => {
  const max = Math.max(1, ...entries.map(([, value]) => value));
  return (
    <ul className="space-y-3">
      {entries.map(([label, value]) => (
        <li key={label}>
          <div className="mb-1 flex justify-between gap-3 text-xs"><span className="truncate text-stone-600">{label}</span><strong className="text-stone-800">{value}</strong></div>
          <div className="h-2 overflow-hidden rounded-full bg-emerald-50"><div className="h-full rounded-full bg-emerald-700" style={{ width: `${Math.max(3, (value / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
};

const MarketTrendChart: React.FC<{ trend: MarketTrend }> = ({ trend }) => {
  const values = trend.values.slice(-12);
  const maximum = Math.max(...values.map((point) => point.price));
  const minimum = Math.min(...values.map((point) => point.price));
  const range = Math.max(1, maximum - minimum);
  const points = values.map((point, index) => {
    const x = values.length < 2 ? 50 : (index / (values.length - 1)) * 100;
    const y = 95 - ((point.price - minimum) / range) * 85;
    return `${x},${y}`;
  }).join(' ');
  const last = values.at(-1);
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div><p className="font-bold text-stone-900">{trend.commodityName}</p><p className="text-xs text-stone-500">{trend.source}</p></div>
        <p className="text-right text-xs text-stone-500">{last ? `${last.price.toLocaleString()} ${trend.unit}` : '—'}<br />{trend.date}</p>
      </div>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${trend.commodityName} observed market prices over the latest ${values.length} weeks`} className="mt-3 h-28 w-full overflow-visible">
        <polyline points={points} fill="none" stroke="#047857" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[10px] text-stone-500"><span>{values[0]?.date}</span><span>{last?.date}</span></div>
    </div>
  );
};

function formatMonth(month: string, isEnglish: boolean): string {
  const date = new Date(`${month}-01T00:00:00`);
  return Number.isNaN(date.getTime())
    ? month
    : new Intl.DateTimeFormat(isEnglish ? 'en' : 'ne', { month: 'short', year: '2-digit' }).format(date);
}
