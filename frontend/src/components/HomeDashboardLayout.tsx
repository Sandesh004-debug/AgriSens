import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  Check,
  ChevronRight,
  CloudSun,
  Cpu,
  MapPin,
  RotateCcw,
  Satellite,
  Sprout,
  Thermometer,
  TrendingUp,
} from 'lucide-react';
import { AppUser, CropRecommendationItem, ForecastResponse, WeatherForecastData } from '../types';
import { Language, TRANSLATIONS } from '../data/translations';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';
import { localizeCropName, localizeDistrictName, localizeRegion, localizeSoil } from '../data/localization';
import { CropPicture } from './CropPicture';
import { ActiveTabType } from './Navbar';
import { FARM_TASKS_DATA, TaskStage } from './HomeDashboard';
import { getAgroWeatherForecast } from '../services/weather_service';

interface MarketHighlight {
  id: string;
  name: string;
  nepaliName: string;
  latestPrice: number;
  latestDate: string;
  unit: string;
}

interface HomeDashboardProps {
  lang: Language;
  selectedDistrict: string;
  onSelectDistrict: (districtKey: string) => void;
  onNavigate: (tab: ActiveTabType) => void;
  onSelectCommodityForMarket?: (commodityId: string) => void;
  currentUser?: AppUser | null;
}

const STORAGE_KEY_TASKS = 'agrisense_farm_tasks_completed';
const MARKET_HIGHLIGHT_IDS = ['tomato-big', 'potato-red', 'onion-green', 'cauli-local'];

export const HomeDashboardLayout: React.FC<HomeDashboardProps> = ({
  lang,
  selectedDistrict,
  onSelectDistrict,
  onNavigate,
  onSelectCommodityForMarket,
  currentUser,
}) => {
  const t = TRANSLATIONS[lang];
  const district = NEPAL_DISTRICT_PRESETS[selectedDistrict] || NEPAL_DISTRICT_PRESETS.chitwan;
  const districtLabel = localizeDistrictName(district.name.split(' (')[0], lang);
  const regionLabel = localizeRegion(district.region, lang);
  const soilLabel = localizeSoil(district.predominantSoil, lang);
  const [marketRows, setMarketRows] = useState<MarketHighlight[]>([]);
  const [marketError, setMarketError] = useState(false);
  const [marketForecasts, setMarketForecasts] = useState<Record<string, ForecastResponse>>({});
  const [weather, setWeather] = useState<WeatherForecastData | null>(null);
  const [weatherError, setWeatherError] = useState(false);
  const [seasonalCrops, setSeasonalCrops] = useState<CropRecommendationItem[]>([]);
  const [cropError, setCropError] = useState(false);
  const [stageFilter, setStageFilter] = useState<'all' | TaskStage>('all');
  const [cropFilter, setCropFilter] = useState('all');
  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_TASKS);
      return saved ? JSON.parse(saved) as string[] : ['rice-seedbed-prep', 'potato-chitting-ridge'];
    } catch (error) {
      console.error('[HomeDashboard] Failed to load saved tasks:', error);
      return ['rice-seedbed-prep', 'potato-chitting-ridge'];
    }
  });

  useEffect(() => {
    let active = true;
    fetch('/api/market/commodities')
      .then(async (response) => {
        if (!response.ok) throw new Error(`Market data request failed (HTTP ${response.status})`);
        const result = await response.json();
        if (!result.success || !Array.isArray(result.commodities)) throw new Error('Market data response was invalid');
        return result.commodities as MarketHighlight[];
      })
      .then((commodities) => {
        if (!active) return;
        const byId = new Map(commodities.map((commodity) => [commodity.id, commodity]));
        setMarketRows(MARKET_HIGHLIGHT_IDS.flatMap((id) => {
          const commodity = byId.get(id);
          return commodity ? [commodity] : [];
        }));
        setMarketError(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error('[HomeDashboard] Failed to load market data:', error);
        setMarketError(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled(MARKET_HIGHLIGHT_IDS.map(async (commodityId) => {
      const response = await fetch(`/api/market/forecast/${encodeURIComponent(commodityId)}`);
      if (!response.ok) throw new Error(`Market forecast request failed (HTTP ${response.status})`);
      const result = await response.json();
      if (!result.success || !Array.isArray(result.data?.forecasts)) throw new Error('Market forecast response was invalid');
      return [commodityId, result.data as ForecastResponse] as const;
    })).then((results) => {
      if (!active) return;
      const forecasts: Record<string, ForecastResponse> = {};
      results.forEach((result) => {
        if (result.status === 'fulfilled') forecasts[result.value[0]] = result.value[1];
        else console.warn('[HomeDashboard] A market forecast is unavailable:', result.reason);
      });
      setMarketForecasts(forecasts);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        let data: WeatherForecastData;
        try {
          const response = await fetch(`/api/weather/forecast?locationId=${encodeURIComponent(selectedDistrict)}&refresh=false`);
          if (!response.ok) throw new Error(`Weather forecast request failed (HTTP ${response.status})`);
          data = (await response.json()) as WeatherForecastData;
        } catch (apiError: unknown) {
          console.warn('[HomeDashboard] Weather API unavailable; using the existing local forecast service:', apiError);
          data = await getAgroWeatherForecast(selectedDistrict);
        }
        if (!active) return;
        setWeather(data);
        setWeatherError(false);
      } catch (error: unknown) {
        if (!active) return;
        console.error('[HomeDashboard] Failed to load weather snapshot:', error);
        setWeather(null);
        setWeatherError(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [selectedDistrict]);

  useEffect(() => {
    let active = true;
    fetch('/api/crops/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nitrogen: district.defaultNPK.n,
        phosphorus: district.defaultNPK.p,
        potassium: district.defaultNPK.k,
        ph: district.defaultNPK.ph,
        soilType: district.predominantSoil,
        temperature: district.avgTemp,
        humidity: district.avgHumidity,
        rainfall: Math.min(300, Math.round(district.annualRainfall / 4)),
        region: district.region,
        season: 'Kharif (Monsoon/Summer)',
        irrigation: 'Full Irrigation',
        district: district.name,
      }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Crop recommendation request failed (HTTP ${response.status})`);
        const result = await response.json();
        if (!result.success || !Array.isArray(result.topRecommendations)) throw new Error('Crop recommendation response was invalid');
        return result.topRecommendations as CropRecommendationItem[];
      })
      .then((recommendations) => {
        if (!active) return;
        setSeasonalCrops(recommendations.slice(0, 3));
        setCropError(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.error('[HomeDashboard] Failed to load crop recommendations:', error);
        setSeasonalCrops([]);
        setCropError(true);
      });

    return () => {
      active = false;
    };
  }, [district]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_TASKS, JSON.stringify(completedIds));
    } catch (error) {
      console.error('[HomeDashboard] Failed to save task progress:', error);
    }
  }, [completedIds]);

  const filteredTasks = useMemo(() => FARM_TASKS_DATA.filter((task) =>
    (stageFilter === 'all' || task.stage === stageFilter) &&
    (cropFilter === 'all' || task.cropId === cropFilter)), [stageFilter, cropFilter]);
  const completeCount = FARM_TASKS_DATA.filter((task) => completedIds.includes(task.id)).length;
  const progress = Math.round((completeCount / FARM_TASKS_DATA.length) * 100);
  const mover = marketRows
    .map((row) => ({ row, forecast: marketForecasts[row.id]?.forecasts[3] }))
    .filter((entry): entry is { row: MarketHighlight; forecast: NonNullable<typeof entry.forecast> } => Boolean(entry.forecast))
    .sort((a, b) => Math.abs(b.forecast.pctChangeFromLatest) - Math.abs(a.forecast.pctChangeFromLatest))[0];
  const weatherDays = weather?.daily ?? [];
  const fridayForecast = weatherDays.find((day) => new Date(`${day.date}T00:00:00`).getDay() === 5);
  const previewDays = [
    { label: lang === 'en' ? 'Today' : 'आज', item: weatherDays[0] },
    { label: lang === 'en' ? 'Tomorrow' : 'भोलि', item: weatherDays[1] },
    { label: lang === 'en' ? 'Friday' : 'शुक्रबार', item: fridayForecast },
  ];

  const changeTask = (id: string) => {
    setCompletedIds((current) => current.includes(id)
      ? current.filter((taskId) => taskId !== id)
      : [...current, id]);
  };
  const completeFilteredTasks = () => {
    setCompletedIds((current) => Array.from(new Set([...current, ...filteredTasks.map((task) => task.id)])));
  };

  const cropFilters = [
    { id: 'all', label: t.allCrops },
    { id: 'rice', label: lang === 'en' ? 'Rice' : 'धान' },
    { id: 'potato-red', label: lang === 'en' ? 'Potato' : 'आलु' },
    { id: 'tomato-big', label: lang === 'en' ? 'Tomato' : 'गोलभेंडा' },
    { id: 'maize', label: lang === 'en' ? 'Maize' : 'मकै' },
  ];

  return (
    <div className="space-y-8">
      <section
        className="relative isolate min-h-75 overflow-hidden rounded-2xl border border-stone-200 bg-emerald-950 text-white"
      >
        <img
          src="https://upload.wikimedia.org/wikipedia/commons/3/38/Alonzo-lyons-paddy-nepal-rukum-IMG_7564.jpg"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-linear-to-r from-emerald-950/92 via-stone-950/75 to-stone-950/35" />
        <div className="relative z-10 max-w-3xl p-6 sm:p-9">
          <p className="mb-3 text-xs font-medium text-emerald-200">
            {districtLabel} · {regionLabel} · {district.altitude.toLocaleString()}m · {soilLabel}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">
            {currentUser
              ? `${lang === 'en' ? 'Namaste' : 'नमस्ते'}, ${currentUser.name.split(' ')[0]}`
              : t.farmerGreeting.replace(/\s*🙏/u, '')}
          </h1>
          {currentUser?.farmName && (
            <p className="mt-1 text-sm text-emerald-100">
              {currentUser.farmName}
              {currentUser.landAreaRopani ? ` · ${currentUser.landAreaRopani} Ropani` : ''}
            </p>
          )}
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-stone-200 sm:text-base">{t.heroDescription}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('crops')}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <Sprout className="h-4 w-4" />
              {t.getStartedCrop}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('market')}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/20"
            >
              <TrendingUp className="h-4 w-4" />
              {t.viewMarketPrices}
            </button>
          </div>
        </div>
        <a
          href="https://commons.wikimedia.org/wiki/File:Alonzo-lyons-paddy-nepal-rukum-IMG_7564.jpg"
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-2 right-3 z-10 text-[9px] text-white/80 hover:text-white"
        >
          {lang === 'en' ? 'Photo: Alonzo Lyons · CC BY-SA 4.0' : 'तस्बिर: Alonzo Lyons · CC BY-SA 4.0'}
        </a>
      </section>

      <section aria-label={lang === 'en' ? 'District and farm indicators' : 'जिल्ला र खेत सूचक'}>
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-stone-700">
          <MapPin className="h-3.5 w-3.5 text-emerald-700" />
          {lang === 'en' ? 'Choose your district' : 'आफ्नो जिल्ला छान्नुहोस्'}
        </div>
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {Object.entries(NEPAL_DISTRICT_PRESETS).slice(0, 7).map(([key, item]) => (
            <button
              type="button"
              key={key}
              onClick={() => onSelectDistrict(key)}
              className={`whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors ${
                selectedDistrict === key
                  ? 'bg-emerald-800 font-semibold text-white'
                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {localizeDistrictName(item.name.split(' (')[0], lang)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4 sm:p-5">
            <p className="text-xs text-stone-500">{lang === 'en' ? 'Mean temperature' : 'औसत तापक्रम'}</p>
            <p className="mt-1 font-display text-2xl font-bold text-stone-900 tabular-nums">{district.avgTemp}<span className="ml-1 text-sm font-medium">°C</span></p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-stone-500">{lang === 'en' ? 'Dominant soil · pH / N' : 'प्रमुख माटो · pH / N'}</p>
            <p className="mt-1 truncate text-base font-bold text-stone-900">{soilLabel} <span className="font-mono text-xs font-semibold text-stone-700 tabular-nums">{district.defaultNPK.ph} / {district.defaultNPK.n}</span></p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-stone-500">{lang === 'en' ? 'Annual rainfall' : 'वार्षिक वर्षा'}</p>
            <p className="mt-1 font-display text-2xl font-bold text-stone-900 tabular-nums">{district.annualRainfall.toLocaleString()}<span className="ml-1 text-sm font-medium">mm</span></p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-stone-500">{lang === 'en' ? 'Kalimati top mover · 4-week estimate' : 'कालीमाटी शीर्ष परिवर्तन · ४-हप्ते अनुमान'}</p>
            <p className="mt-1 truncate font-display text-sm font-bold text-stone-900 tabular-nums">
              {mover
                ? <>{localizeCropName(mover.row.id, lang)} · <span className="text-emerald-700">{mover.forecast.pctChangeFromLatest > 0 ? '+' : ''}{mover.forecast.pctChangeFromLatest}%</span></>
                : lang === 'en' ? 'Forecast unavailable' : 'पूर्वानुमान उपलब्ध छैन'}
            </p>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-stone-400">
          {lang === 'en' ? 'District values are agronomic baselines, not live field telemetry.' : 'जिल्लाका मानहरू कृषि आधाररेखा हुन्, प्रत्यक्ष मापन होइनन्।'}
        </p>
      </section>

      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="mb-3 font-display text-lg font-bold text-stone-900">
            {lang === 'en' ? 'Farm services' : 'कृषि सेवाहरू'}
          </h2>
          <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2">
            {[
              { id: 'crops' as const, label: t.actionFindCrop, description: t.actionFindCropDesc, icon: Sprout },
              { id: 'market' as const, label: t.actionMarketPrices, description: t.actionMarketPricesDesc, icon: TrendingUp },
              { id: 'weather' as const, label: t.actionWeather, description: t.actionWeatherDesc, icon: CloudSun },
              { id: 'ndvi' as const, label: lang === 'en' ? 'NDVI Satellite Health' : 'NDVI उपग्रह स्वास्थ्य', description: lang === 'en' ? 'View satellite vegetation status for your location.' : 'आफ्नो स्थानको उपग्रह वनस्पति अवस्था हेर्नुहोस्।', icon: Satellite },
            ].map(({ id, label, description, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className="group flex min-h-36 flex-col items-start justify-between rounded-2xl border border-stone-200 bg-white p-5 text-left transition-colors hover:border-emerald-700/50"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="mt-4 block">
                  <span role="heading" aria-level={3} className="font-display block text-base font-bold text-stone-900 group-hover:text-emerald-900">{label}</span>
                  <span className="mt-1.5 block text-xs leading-relaxed text-stone-500">{description}</span>
                </span>
                <span className="mt-3 flex items-center gap-1 text-xs font-semibold text-emerald-800">
                  {lang === 'en' ? 'Open service' : 'सेवा खोल्नुहोस्'}
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white lg:col-span-5">
          <img
            src="https://images.unsplash.com/photo-1581092918056-0c4c3acd3789?auto=format&fit=crop&w=1000&q=80"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="h-48 w-full object-cover sm:h-52"
          />
          <div className="flex flex-1 flex-col justify-between p-5">
            <div>
              <p className="mb-1 text-xs font-medium text-emerald-800">{lang === 'en' ? 'Field monitoring' : 'खेत अनुगमन'}</p>
              <h3 className="font-display text-lg font-bold text-stone-900">{lang === 'en' ? 'IoT Soil Probe' : 'IoT माटो प्रोब'}</h3>
              <p className="mt-1 text-xs leading-relaxed text-stone-500">
              {lang === 'en' ? 'View soil moisture, pH, and NPK telemetry in the IoT console.' : 'IoT कन्सोलमा माटोको चिस्यान, pH र NPK टेलिमेट्री हेर्नुहोस्।'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('iot')}
              className="mt-4 flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-stone-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              <Cpu className="h-4 w-4" />
              {lang === 'en' ? 'Open IoT Console' : 'IoT कन्सोल खोल्नुहोस्'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <div>
              <h2 className="font-display text-base font-semibold text-stone-900">{lang === 'en' ? 'Kalimati wholesale rates' : 'कालीमाटी थोक मूल्य'}</h2>
              <p className="mt-1 text-xs text-stone-500">{lang === 'en' ? 'Latest available observation and four-week estimate' : 'पछिल्लो उपलब्ध अवलोकन र चार हप्ताको अनुमान'}</p>
            </div>
            <button type="button" onClick={() => onNavigate('market')} className="whitespace-nowrap text-xs font-semibold text-emerald-800 hover:text-emerald-950">
              {lang === 'en' ? 'View market' : 'बजार हेर्नुहोस्'}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-lg text-left text-xs">
              <thead className="border-y border-stone-100 bg-stone-50/70 text-[11px] font-semibold text-stone-500">
                <tr>
                  <th scope="col" className="px-4 py-2.5 sm:px-5">{lang === 'en' ? 'Commodity' : 'वस्तु'}</th>
                  <th scope="col" className="px-4 py-2.5 text-right sm:px-5">{lang === 'en' ? 'Latest rate' : 'पछिल्लो मूल्य'}</th>
                  <th scope="col" className="px-4 py-2.5 text-right sm:px-5">{lang === 'en' ? 'Week 4 estimate' : 'चौथो हप्ताको अनुमान'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {marketRows.map((row) => {
                  const weekFour = marketForecasts[row.id]?.forecasts[3];
                  return (
                    <tr
                      key={row.id}
                      className="cursor-pointer hover:bg-stone-50"
                      onClick={() => {
                        onSelectCommodityForMarket?.(row.id);
                        onNavigate('market');
                      }}
                    >
                      <th scope="row" className="px-4 py-3 font-medium text-stone-800 sm:px-5">
                        {localizeCropName(row.id, lang)}
                        <span className="mt-0.5 block text-[10px] font-normal text-stone-500">{row.latestDate} · Rs/{row.unit}</span>
                      </th>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-stone-800 tabular-nums sm:px-5">Rs {row.latestPrice.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-stone-800 tabular-nums sm:px-5">
                        {weekFour ? `Rs ${weekFour.predictedPrice.toLocaleString()}` : '—'}
                      </td>
                    </tr>
                  );
                })}
                {marketRows.length === 0 && (
                  <tr><td colSpan={3} className="px-5 py-5 text-center text-stone-500">
                    {marketError
                      ? lang === 'en' ? 'Market data is currently unavailable. Try opening the market page again.' : 'बजार तथ्याङ्क उपलब्ध छैन। बजार पृष्ठमा पुनः प्रयास गर्नुहोस्।'
                      : lang === 'en' ? 'Loading market data…' : 'बजार तथ्याङ्क लोड हुँदैछ…'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="border-t border-stone-100 px-4 py-3 text-[11px] leading-relaxed text-stone-500 sm:px-5">
            {lang === 'en'
              ? 'Historical prices are not live Kalimati rates; verify local prices before selling.'
              : 'ऐतिहासिक मूल्यहरू प्रत्यक्ष कालीमाटी दर होइनन्; बिक्रीअघि स्थानीय मूल्य जाँच गर्नुहोस्।'}
          </p>
        </div>

        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-2xl border border-stone-200 bg-white p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-stone-900">{lang === 'en' ? 'Weather snapshot' : 'मौसम झलक'}</h2>
                <p className="mt-1 text-xs text-stone-500">{districtLabel}</p>
              </div>
              <button type="button" onClick={() => onNavigate('weather')} className="whitespace-nowrap text-xs font-semibold text-emerald-800 hover:text-emerald-950">
                {lang === 'en' ? 'Forecast' : 'पूर्वानुमान'}
              </button>
            </div>
            {weather ? (
              <>
                <div className="mt-3 flex items-center gap-2">
                  <Thermometer className="h-5 w-5 text-emerald-700" />
                  <span className="font-display text-3xl font-bold text-stone-900 tabular-nums">{weather.current.temperature}°</span>
                  <span className="text-xs text-stone-600">{lang === 'ne' ? weather.current.nepaliCondition : weather.current.condition}</span>
                </div>
                <div className="mt-4 grid grid-cols-3 divide-x divide-stone-100 border-t border-stone-100 pt-3">
                  {previewDays.map(({ label, item }) => (
                    <div className="px-2 first:pl-0 last:pr-0" key={label}>
                      <p className="text-[11px] text-stone-500">{label}</p>
                      <p className="mt-1 font-mono text-xs font-semibold text-stone-800 tabular-nums">{item ? `${item.tempMax}° / ${item.tempMin}°` : '—'}</p>
                      <p className="mt-0.5 truncate text-[10px] text-stone-500">{item ? `${item.precipitationProbability}% · ${item.precipitationMm}mm` : ''}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-4 border-t border-stone-100 pt-3 text-xs text-stone-500">
                {weatherError
                  ? lang === 'en' ? 'Weather forecast is unavailable. Open the weather page to retry.' : 'मौसम पूर्वानुमान उपलब्ध छैन। पुनः प्रयास गर्न मौसम पृष्ठ खोल्नुहोस्।'
                  : lang === 'en' ? 'Loading weather forecast…' : 'मौसम पूर्वानुमान लोड हुँदैछ…'}
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-stone-900">{t.recommendedForSeason}</h2>
              <button type="button" onClick={() => onNavigate('crops')} className="whitespace-nowrap text-xs font-semibold text-emerald-800 hover:text-emerald-950">
                {lang === 'en' ? 'Plan crops' : 'बाली योजना'}
              </button>
            </div>
            <p className="mb-2 text-[11px] leading-relaxed text-stone-500">
              {lang === 'en'
                ? `Dataset matches using default soil and climate inputs for ${districtLabel}.`
                : `${districtLabel} का पूर्वनिर्धारित माटो र मौसमका आधारमा तथ्याङ्क मेल।`}
            </p>
            <div className="divide-y divide-stone-100">
              {seasonalCrops.map((crop) => (
                <button key={crop.cropName} type="button" onClick={() => onNavigate('crops')} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-stone-50">
                  <CropPicture cropName={crop.cropName} className="h-9 w-9 shrink-0" showBadge={false} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-stone-800">{localizeCropName(crop.cropName, lang)}</span>
                    <span className="mt-0.5 block truncate text-xs text-stone-500">
                      {lang === 'en' ? 'Yield' : 'उत्पादन'}: {crop.estimatedYieldPerRopani} · {crop.growthDurationDays > 0 ? `${crop.growthDurationDays} ${lang === 'en' ? 'days' : 'दिन'}` : lang === 'en' ? 'Not reported' : 'उल्लेख छैन'}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs font-bold text-emerald-800 tabular-nums">
                    {Math.round(crop.neighborAgreement * 100)}%
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" />
                </button>
              ))}
              {seasonalCrops.length === 0 && (
                <p className="py-3 text-xs text-stone-500">
                  {cropError
                    ? lang === 'en' ? 'Crop recommendations are unavailable. Open the crop planner to retry.' : 'बाली सिफारिस उपलब्ध छैन। पुनः प्रयास गर्न बाली योजनामा जानुहोस्।'
                    : lang === 'en' ? 'Loading crop recommendations…' : 'बाली सिफारिस लोड हुँदैछ…'}
                </p>
              )}
            </div>
          </section>
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-7">
        <div className="flex flex-col gap-4 border-b border-stone-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800">
              <CalendarCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-stone-900">{t.upcomingTasksTitle}</h2>
              <p className="mt-1 text-xs text-stone-500">{t.upcomingTasksSubtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="min-w-36">
              <p className="flex justify-between gap-3 text-[11px] text-stone-600">
                <span>{t.tasksProgress}</span>
                <span className="font-mono font-bold tabular-nums">{completeCount}/{FARM_TASKS_DATA.length} · {progress}%</span>
              </p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-100">
                <div className="h-full rounded-full bg-emerald-700 transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
            <button type="button" onClick={completeFilteredTasks} title={lang === 'en' ? 'Complete all shown tasks' : 'देखाइएका सबै कार्य सम्पन्न गर्नुहोस्'} aria-label={lang === 'en' ? 'Complete all shown tasks' : 'देखाइएका सबै कार्य सम्पन्न गर्नुहोस्'} className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">
              <Check className="h-4 w-4" />
              <span className="max-sm:sr-only">{lang === 'en' ? 'Complete all shown' : 'सबै सम्पन्न'}</span>
            </button>
            <button type="button" onClick={() => setCompletedIds([])} title={t.resetTasks} aria-label={t.resetTasks} className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900">
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-3 border-b border-stone-100 py-4">
          <div className="flex w-full min-w-0 gap-1 overflow-x-auto rounded-xl bg-stone-50 p-1">
            {([
              ['all', lang === 'en' ? 'All' : 'सबै'],
              ['planting', t.stagePlanting],
              ['watering', t.stageWatering],
              ['harvest', t.stageHarvest],
            ] as Array<['all' | TaskStage, string]>).map(([id, label]) => (
              <button type="button" key={id} onClick={() => setStageFilter(id)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${stageFilter === id ? 'bg-emerald-800 text-white' : 'text-stone-600 hover:bg-white'}`}>
                {label}
                <span className="ml-1.5 font-normal tabular-nums">
                  {id === 'all' ? FARM_TASKS_DATA.length : FARM_TASKS_DATA.filter((task) => task.stage === id).length}
                </span>
              </button>
            ))}
          </div>
          <div className="flex gap-2 overflow-x-auto">
            {cropFilters.map((crop) => (
              <button type="button" key={crop.id} onClick={() => setCropFilter(crop.id)} className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium ${cropFilter === crop.id ? 'text-emerald-900 underline decoration-emerald-600 underline-offset-4' : 'text-stone-500 hover:text-stone-900'}`}>
                {crop.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredTasks.map((task) => {
            const isCompleted = completedIds.includes(task.id);
            const stageLabel = task.stage === 'planting'
              ? t.stagePlanting
              : task.stage === 'watering' ? t.stageWatering : t.stageHarvest;
            const cropName = lang === 'en' ? task.cropNameEn : task.cropNameNp;
            return (
              <article key={task.id} className="flex flex-col rounded-xl border border-stone-200 bg-white p-5">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => changeTask(task.id)}
                    aria-label={isCompleted ? t.markIncomplete : t.markCompleted}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${isCompleted ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-stone-300 text-transparent hover:border-emerald-600'}`}
                  >
                    {isCompleted && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-stone-500">{stageLabel} · {cropName}</p>
                    <button
                      type="button"
                      onClick={() => changeTask(task.id)}
                      className={`font-display mt-1 text-left text-sm font-semibold ${isCompleted ? 'text-stone-500 line-through' : 'text-stone-900'}`}
                    >
                      {lang === 'en' ? task.titleEn : task.titleNp}
                    </button>
                    <p className="mt-1 text-[11px] text-stone-500">{lang === 'en' ? task.timingEn : task.timingNp}</p>
                  </div>
                </div>
                <p className={`mt-3 text-xs leading-relaxed ${isCompleted ? 'text-stone-500' : 'text-stone-600'}`}>
                  {lang === 'en' ? task.actionEn : task.actionNp}
                </p>
                <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                  <span className="text-xs text-stone-500">
                    {task.priority === 'high' ? t.highPriority : t.timelyAction}
                  </span>
                  <button
                    type="button"
                    onClick={() => task.stage === 'harvest'
                      ? (onSelectCommodityForMarket?.(task.cropId), onNavigate('market'))
                      : onNavigate('crops')}
                    className="flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                  >
                    {task.stage === 'harvest'
                      ? lang === 'en' ? 'Selling Advice' : 'बिक्री सल्लाह'
                      : lang === 'en' ? 'Crop Advice' : 'बाली सल्लाह'}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
          {filteredTasks.length === 0 && (
            <div className="py-8 text-center text-sm text-stone-500">
              {t.noTasksForFilter}
              <button type="button" onClick={() => { setStageFilter('all'); setCropFilter('all'); }} className="ml-2 whitespace-nowrap font-semibold text-emerald-800 underline underline-offset-2">
                {lang === 'en' ? 'Show all' : 'सबै हेर्नुहोस्'}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
