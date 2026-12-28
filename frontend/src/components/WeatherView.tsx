import React, { useState, useEffect, useMemo } from 'react';
import {
  CloudSun,
  CloudRain,
  Sun,
  Wind,
  Droplets,
  Thermometer,
  MapPin,
  AlertTriangle,
  CheckCircle,
  Lightbulb,
  ShieldAlert,
  ChevronDown,
  RefreshCw,
  Search,
  Crosshair,
  Compass,
  Cloud,
  CloudLightning,
  CloudDrizzle,
  CloudSnow,
  Sunrise,
  Sprout,
} from 'lucide-react';
import { NEPAL_LOCATIONS, NEPAL_PROVINCES, findClosestNepalLocation, getLocationById, searchNepalLocations } from '../data/nepal_locations';
import { Language, TRANSLATIONS } from '../data/translations';
import { WeatherForecastData } from '../types';
import { getAgroWeatherForecast } from '../services/weather_service';

interface WeatherViewProps {
  lang: Language;
  selectedDistrict: string;
  onSelectDistrict: (districtKey: string) => void;
  onNavigateToCropPlan?: (weatherData?: { temp: number; humidity: number; rain: number; district: string }) => void;
}

export const WeatherView: React.FC<WeatherViewProps> = ({
  lang,
  selectedDistrict,
  onSelectDistrict,
  onNavigateToCropPlan,
}) => {
  const t = TRANSLATIONS[lang];

  // Core state
  const [weatherData, setWeatherData] = useState<WeatherForecastData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // View controls
  const [forecastHorizon, setForecastHorizon] = useState<'7' | '14'>('7');
  const [activeTab, setActiveTab] = useState<'daily' | 'hourly' | 'rainfall' | 'crops'>('daily');
  const [selectedCropFilter, setSelectedCropFilter] = useState<string>('rice');

  // Location Selector & Search State
  const [isLocationModalOpen, setIsLocationModalOpen] = useState<boolean>(false);
  const [locationSearchQuery, setLocationSearchQuery] = useState<string>('');
  const [provinceFilter, setProvinceFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [gpsDetecting, setGpsDetecting] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Load weather when selectedDistrict changes
  useEffect(() => {
    loadWeatherData(selectedDistrict);
  }, [selectedDistrict]);

  const loadWeatherData = async (locId: string, forceRefresh = false) => {
    try {
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      // Attempt to fetch from API endpoint or service directly
      let data: WeatherForecastData;
      try {
        const resp = await fetch(`/api/weather/forecast?locationId=${encodeURIComponent(locId)}&refresh=${forceRefresh ? 'true' : 'false'}`);
        if (resp.ok) {
          data = await resp.json();
        } else {
          // Fallback to client-side service
          data = await getAgroWeatherForecast(locId, undefined, forceRefresh);
        }
      } catch {
        data = await getAgroWeatherForecast(locId, undefined, forceRefresh);
      }

      setWeatherData(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch weather';
      setError(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // GPS Location detection
  const handleDetectGPS = () => {
    if (!navigator.geolocation) {
      setGpsError(lang === 'en' ? 'Geolocation is not supported by your browser.' : 'तपाईंको ब्राउजरमा GPS उपलब्ध छैन।');
      return;
    }

    setGpsDetecting(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        const closest = findClosestNepalLocation(latitude, longitude);
        setGpsDetecting(false);
        setIsLocationModalOpen(false);
        onSelectDistrict(closest.id);
      },
      (err) => {
        setGpsDetecting(false);
        let msg = lang === 'en' ? 'Unable to retrieve your location.' : 'स्थान पत्ता लगाउन सकिएन।';
        if (err.code === err.PERMISSION_DENIED) {
          msg = lang === 'en' ? 'Location permission was denied. You can select your district manually.' : 'स्थान अनुमति अस्वीकार गरियो। कृपया म्यानुअल रूपमा जिल्ला छान्नुहोस्।';
        }
        setGpsError(msg);
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  // Filtered locations for search modal
  const filteredLocations = useMemo(() => {
    let list = searchNepalLocations(locationSearchQuery);
    if (provinceFilter !== 'all') {
      list = list.filter((l) => l.province.toLowerCase().includes(provinceFilter.toLowerCase()));
    }
    if (regionFilter !== 'all') {
      list = list.filter((l) => l.region.toLowerCase() === regionFilter.toLowerCase());
    }
    return list;
  }, [locationSearchQuery, provinceFilter, regionFilter]);

  // Weather icon selector
  const getWeatherIcon = (iconName: string, className = 'w-6 h-6') => {
    switch (iconName) {
      case 'sun':
        return <Sun className={`${className} text-amber-500`} />;
      case 'cloud-sun':
        return <CloudSun className={`${className} text-amber-500`} />;
      case 'cloud':
        return <Cloud className={`${className} text-stone-400`} />;
      case 'cloud-rain':
        return <CloudRain className={`${className} text-sky-600`} />;
      case 'cloud-drizzle':
        return <CloudDrizzle className={`${className} text-sky-500`} />;
      case 'cloud-lightning':
        return <CloudLightning className={`${className} text-amber-600`} />;
      case 'cloud-snow':
        return <CloudSnow className={`${className} text-cyan-500`} />;
      default:
        return <CloudSun className={`${className} text-sky-600`} />;
    }
  };

  // Format time relative
  const formatLastUpdated = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const activeLocation = weatherData?.location || getLocationById(selectedDistrict);
  const activeDailyForecast = weatherData
    ? forecastHorizon === '7'
      ? weatherData.daily.slice(0, 7)
      : weatherData.daily
    : [];

  return (
    <div className="space-y-8 animate-in fade-in duration-150">
      {/* Top Banner & Location Switcher */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-sky-950 text-white rounded-3xl p-6 sm:p-8 shadow-md relative overflow-hidden">
        <div className="relative z-10 max-w-4xl">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-xs font-semibold bg-emerald-950/70 text-emerald-200 px-3 py-1 rounded-full border border-emerald-700/50 flex items-center gap-1.5 shadow-2xs">
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              <span>{lang === 'en' ? activeLocation.name : activeLocation.nepaliName}</span>
              <span className="text-emerald-300">({activeLocation.region} Zone · {activeLocation.altitudeMeters}m)</span>
            </span>

            <span className="text-xs font-semibold bg-sky-950/60 text-sky-200 px-3 py-1 rounded-full border border-sky-700/50 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-sky-400" />
              <span>{lang === 'en' ? activeLocation.province : activeLocation.nepaliProvince}</span>
            </span>

            {weatherData?.lastUpdated && (
              <span className="text-[11px] text-stone-300 ml-auto flex items-center gap-1">
                <span>Updated: {formatLastUpdated(weatherData.lastUpdated)} NPT</span>
                {weatherData.isCached && <span className="text-[10px] bg-white/10 px-1.5 py-0.5 rounded">Cached</span>}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight">
            {t.weatherTitle}
          </h1>
          <p className="mt-2 text-sm text-stone-200/90 leading-relaxed max-w-2xl">
            {t.weatherSubtitle}
          </p>

          {/* Quick Location Action Buttons */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setIsLocationModalOpen(true)}
              className="px-4 py-2.5 rounded-2xl bg-white text-emerald-950 hover:bg-emerald-50 font-bold text-xs shadow-sm flex items-center gap-2 transition-all cursor-pointer"
            >
              <Search className="w-4 h-4 text-emerald-800" />
              <span>{lang === 'en' ? 'Select Farm District & City...' : 'जिल्ला वा स्थान छान्नुहोस्...'}</span>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400 ml-1" />
            </button>

            <button
              type="button"
              onClick={handleDetectGPS}
              disabled={gpsDetecting}
              className="px-4 py-2.5 rounded-2xl bg-emerald-950/60 hover:bg-emerald-900 text-emerald-100 border border-emerald-600/50 font-medium text-xs flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <Crosshair className={`w-4 h-4 text-emerald-400 ${gpsDetecting ? 'animate-spin' : ''}`} />
              <span>{gpsDetecting ? (lang === 'en' ? 'Detecting GPS...' : 'पत्ता लगाउँदै...') : t.detectLocation}</span>
            </button>

            <button
              type="button"
              onClick={() => loadWeatherData(selectedDistrict, true)}
              disabled={refreshing}
              className="px-3.5 py-2.5 rounded-2xl bg-sky-950/60 hover:bg-sky-900 text-sky-200 border border-sky-600/50 font-medium text-xs flex items-center gap-1.5 transition-all cursor-pointer ml-auto"
              title="Refresh live weather from satellite"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-sky-400' : ''}`} />
              <span className="hidden sm:inline">{t.refreshWeather}</span>
            </button>
          </div>

          {/* Quick Preset Chips */}
          <div className="mt-4 pt-3 border-t border-emerald-800/60 flex items-center gap-2 overflow-x-auto pb-1 text-xs text-stone-300">
            <span className="shrink-0 font-semibold text-[11px] text-emerald-300">Quick Stations:</span>
            {NEPAL_LOCATIONS.slice(0, 8).map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => onSelectDistrict(loc.id)}
                className={`shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-all cursor-pointer ${
                  selectedDistrict === loc.id
                    ? 'bg-emerald-400 text-emerald-950 font-bold'
                    : 'bg-emerald-950/40 text-emerald-100 hover:bg-emerald-850 border border-emerald-700/40'
                }`}
              >
                {loc.district} ({loc.region})
              </button>
            ))}
          </div>
        </div>
      </div>

      {gpsError && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Loading state skeleton */}
      {loading && !weatherData && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-pulse">
          <div className="md:col-span-1 h-72 bg-stone-200/60 rounded-3xl" />
          <div className="md:col-span-2 h-72 bg-stone-200/60 rounded-3xl" />
        </div>
      )}

      {/* Main Weather Content */}
      {weatherData && (
        <>
          {/* Section 1: Current Weather & 6 Key Agro-Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Primary Current Card (5 cols) */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200 p-6 sm:p-7 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                  <div className="flex items-center gap-2">
                    {getWeatherIcon(weatherData.current.iconName, 'w-5 h-5')}
                    <h3 className="font-bold text-stone-900 text-sm">
                      {t.currentConditions}
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                    Live Agro-Met
                  </span>
                </div>

                <div className="mt-5 flex items-center justify-between">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-5xl font-black text-stone-900 tracking-tight">
                        {weatherData.current.temperature}°
                      </span>
                      <span className="text-xl text-stone-500 font-semibold">C</span>
                    </div>

                    <div className="text-xs text-stone-500 mt-1.5 flex items-center gap-2">
                      <span>{t.feelsLike}: <strong>{weatherData.current.apparentTemperature}°C</strong></span>
                      <span>•</span>
                      <span>Elevation: {weatherData.location.altitudeMeters}m</span>
                    </div>

                    <div className="text-sm font-bold text-emerald-900 mt-2">
                      {lang === 'en' ? weatherData.current.condition : weatherData.current.nepaliCondition}
                    </div>
                  </div>

                  <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-sky-50 to-emerald-50 text-sky-700 flex items-center justify-center shadow-xs border border-sky-100">
                    {getWeatherIcon(weatherData.current.iconName, 'w-12 h-12')}
                  </div>
                </div>

                {/* 6 Agro-Weather Key Metric Pills */}
                <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  {/* Rainfall 24h */}
                  <div className="p-3 rounded-2xl bg-stone-50 border border-stone-150">
                    <div className="flex items-center gap-1.5 text-stone-500 text-[11px] mb-1">
                      <CloudRain className="w-3.5 h-3.5 text-sky-600" />
                      <span>{t.expectedRain24h}</span>
                    </div>
                    <div className="text-lg font-black text-stone-900">
                      {weatherData.rainfallSummary.next24HoursMm} <span className="text-xs font-normal text-stone-500">mm</span>
                    </div>
                    <span className="text-[10px] text-sky-700 font-medium">
                      {weatherData.rainfallSummary.next24HoursMm > 15 ? 'Heavy' : weatherData.rainfallSummary.next24HoursMm > 3 ? 'Moderate' : 'Dry / Low'}
                    </span>
                  </div>

                  {/* Humidity */}
                  <div className="p-3 rounded-2xl bg-stone-50 border border-stone-150">
                    <div className="flex items-center gap-1.5 text-stone-500 text-[11px] mb-1">
                      <Droplets className="w-3.5 h-3.5 text-teal-600" />
                      <span>{t.humidity}</span>
                    </div>
                    <div className="text-lg font-black text-stone-900">
                      {weatherData.current.relativeHumidity}<span className="text-xs font-normal text-stone-500">%</span>
                    </div>
                    <span className="text-[10px] text-teal-700 font-medium">
                      {weatherData.current.relativeHumidity > 80 ? 'High (Blight Watch)' : 'Optimal'}
                    </span>
                  </div>

                  {/* Wind */}
                  <div className="p-3 rounded-2xl bg-stone-50 border border-stone-150">
                    <div className="flex items-center gap-1.5 text-stone-500 text-[11px] mb-1">
                      <Wind className="w-3.5 h-3.5 text-stone-600" />
                      <span>{t.windSpeed}</span>
                    </div>
                    <div className="text-lg font-black text-stone-900">
                      {weatherData.current.windSpeedKmh} <span className="text-xs font-normal text-stone-500">km/h</span>
                    </div>
                    <span className="text-[10px] text-stone-600 font-medium">
                      {weatherData.current.windSpeedKmh < 12 ? 'Safe for Spraying' : 'Breezy'}
                    </span>
                  </div>

                  {/* Cloud Cover */}
                  <div className="p-3 rounded-2xl bg-stone-50 border border-stone-150">
                    <div className="flex items-center gap-1.5 text-stone-500 text-[11px] mb-1">
                      <Cloud className="w-3.5 h-3.5 text-stone-500" />
                      <span>{t.cloudCover}</span>
                    </div>
                    <div className="text-lg font-black text-stone-900">
                      {weatherData.current.cloudCoverPct}<span className="text-xs font-normal text-stone-500">%</span>
                    </div>
                    <span className="text-[10px] text-stone-600 font-medium">
                      {weatherData.current.cloudCoverPct > 70 ? 'Overcast' : 'Sunny Spells'}
                    </span>
                  </div>

                  {/* Soil Moisture */}
                  <div className="p-3 rounded-2xl bg-stone-50 border border-stone-150">
                    <div className="flex items-center gap-1.5 text-stone-500 text-[11px] mb-1">
                      <Thermometer className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Soil Moisture</span>
                    </div>
                    <div className="text-xs font-bold text-emerald-950 mt-1 line-clamp-1">
                      {weatherData.current.soilMoistureStatus.split(' ')[0]}
                    </div>
                    <span className="text-[10px] text-emerald-700">
                      {weatherData.location.predominantSoil}
                    </span>
                  </div>

                  {/* Sunrise / Sunset */}
                  <div className="p-3 rounded-2xl bg-stone-50 border border-stone-150">
                    <div className="flex items-center gap-1.5 text-stone-500 text-[11px] mb-1">
                      <Sunrise className="w-3.5 h-3.5 text-amber-500" />
                      <span>{t.sunriseSunset}</span>
                    </div>
                    <div className="text-xs font-bold text-stone-800 mt-1">
                      🌅 {weatherData.current.sunriseTime}
                    </div>
                    <div className="text-[10px] text-stone-500">
                      🌇 {weatherData.current.sunsetTime}
                    </div>
                  </div>
                </div>
              </div>

              {/* Data source attribution */}
              <div className="mt-6 pt-4 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-400">
                <span className="line-clamp-1">Provider: {weatherData.dataSource}</span>
                <span className="shrink-0 text-emerald-700 font-medium">Nepal Standard Time</span>
              </div>
            </div>

            {/* Weather Alerts & Warnings (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600" />
                  <span>{t.alertsAndWarnings}</span>
                </h3>
                <span className="text-xs text-stone-500">
                  {weatherData.alerts.length} Active Advisories
                </span>
              </div>

              <div className="space-y-3">
                {weatherData.alerts.map((alert) => {
                  const isCrit = alert.severity === 'critical';
                  const isWarn = alert.severity === 'warning';
                  const isNorm = alert.severity === 'normal';

                  return (
                    <div
                      key={alert.id}
                      className={`p-4 rounded-2xl border transition-all ${
                        isCrit
                          ? 'bg-red-50 border-red-200 text-red-950'
                          : isWarn
                          ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                          : isNorm
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                          : 'bg-stone-50 border-stone-200 text-stone-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`p-1.5 rounded-xl mt-0.5 shrink-0 ${
                              isCrit
                                ? 'bg-red-600 text-white'
                                : isWarn
                                ? 'bg-amber-500 text-white'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {isCrit ? (
                              <ShieldAlert className="w-4 h-4" />
                            ) : isWarn ? (
                              <AlertTriangle className="w-4 h-4" />
                            ) : (
                              <CheckCircle className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm">
                                {lang === 'en' ? alert.title : alert.nepaliTitle}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                                  isCrit
                                    ? 'bg-red-200 text-red-900'
                                    : isWarn
                                    ? 'bg-amber-200 text-amber-900'
                                    : 'bg-emerald-200 text-emerald-900'
                                }`}
                              >
                                {alert.severity}
                              </span>
                              {alert.isProviderOfficial ? (
                                <span className="text-[10px] bg-stone-200/80 text-stone-700 px-2 py-0.5 rounded-md font-medium">
                                  Provider Official Alert
                                </span>
                              ) : (
                                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md font-medium">
                                  AgriSense Agronomic Advisory
                                </span>
                              )}
                            </div>

                            <p className="text-xs mt-1.5 leading-relaxed text-stone-700">
                              {lang === 'en' ? alert.explanation : alert.nepaliExplanation}
                            </p>

                            <div className="mt-2.5 p-2.5 rounded-xl bg-white/80 border border-stone-200/60 text-xs">
                              <span className="font-bold text-stone-900 block mb-0.5">
                                💡 {lang === 'en' ? 'Recommended Precaution:' : 'सुझाव गरिएको सावधानी:'}
                              </span>
                              <span className="text-stone-800 font-medium">
                                {lang === 'en' ? alert.precautionaryAction : alert.nepaliPrecautionaryAction}
                              </span>
                            </div>

                            <div className="mt-2 text-[11px] text-stone-500 flex items-center gap-3">
                              <span>📍 {alert.affectedLocation}</span>
                              <span>•</span>
                              <span>⏳ {lang === 'en' ? alert.expectedDuration : alert.nepaliDuration}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Action Banner to sync with Crop Recommendation */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-800 to-teal-850 text-white flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
                <div>
                  <div className="font-bold text-sm flex items-center gap-1.5">
                    <Sprout className="w-4 h-4 text-emerald-300" />
                    <span>{t.syncWeatherWithCrop}</span>
                  </div>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    {lang === 'en'
                      ? `Automatically evaluate crop suitability using live ${weatherData.current.temperature}°C, ${weatherData.current.relativeHumidity}% humidity, and ${weatherData.rainfallSummary.next7DaysMm}mm forecast.`
                      : `हालको ${weatherData.current.temperature}°C तापक्रम, ${weatherData.current.relativeHumidity}% आद्रता र ${weatherData.rainfallSummary.next7DaysMm}मि.मी. वर्षा बाली योजनामा प्रयोग गर्नुहोस्।`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (onNavigateToCropPlan) {
                      onNavigateToCropPlan({
                        temp: weatherData.current.temperature,
                        humidity: weatherData.current.relativeHumidity,
                        rain: Math.round(weatherData.rainfallSummary.next7DaysMm * 4), // seasonal projection
                        district: selectedDistrict,
                      });
                    }
                  }}
                  className="shrink-0 px-4 py-2 rounded-xl bg-white text-emerald-950 font-bold text-xs hover:bg-emerald-50 transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>{lang === 'en' ? 'Open Crop Planning →' : 'बाली योजना खोल्नुहोस् →'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Section 2: Farm Operations Suitability Checklist */}
          <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-7 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-stone-100 gap-2">
              <div>
                <h3 className="font-bold text-stone-900 text-base flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-emerald-700" />
                  <span>{t.farmOperationsSuitability}</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {lang === 'en'
                    ? 'Rule-based agricultural suitability based on upcoming 48-hour rainfall, wind speed, and temperature conditions'
                    : 'आगामी ४८ घण्टाको वर्षा, हावा र तापक्रमको आधारमा कृषि कार्यहरूको उपयुक्तता'}
                </p>
              </div>
              <span className="text-xs text-stone-400 bg-stone-100 px-3 py-1 rounded-full w-fit">
                48-Hour Field Windows
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {weatherData.farmingSuitability.map((op) => {
                const isIdeal = op.status === 'ideal';
                const isCaution = op.status === 'caution';
                return (
                  <div
                    key={op.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      isIdeal
                        ? 'bg-emerald-50/50 border-emerald-200/80 hover:border-emerald-300'
                        : isCaution
                        ? 'bg-amber-50/50 border-amber-200/80 hover:border-amber-300'
                        : 'bg-rose-50/50 border-rose-200/80 hover:border-rose-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-sm text-stone-900">
                        {lang === 'en' ? op.name : op.nepaliName}
                      </span>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          isIdeal
                            ? 'bg-emerald-200 text-emerald-900'
                            : isCaution
                            ? 'bg-amber-200 text-amber-900'
                            : 'bg-rose-200 text-rose-900'
                        }`}
                      >
                        {lang === 'en' ? op.statusLabelEn : op.statusLabelNp}
                      </span>
                    </div>

                    <p className="text-xs text-stone-600 leading-relaxed min-h-[38px]">
                      {lang === 'en' ? op.reasonEn : op.reasonNp}
                    </p>

                    <div className="mt-3 pt-2.5 border-t border-stone-200/60 text-xs">
                      <span className="font-semibold text-stone-900 block text-[11px] mb-0.5">
                        👉 {lang === 'en' ? 'Farmer Action:' : 'कार्य सल्लाह:'}
                      </span>
                      <span className="text-stone-700">
                        {lang === 'en' ? op.actionGuidanceEn : op.actionGuidanceNp}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: Interactive Rainfall Intelligence Center */}
          <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-7 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-stone-100 gap-3">
              <div>
                <h3 className="font-bold text-stone-900 text-base flex items-center gap-2">
                  <Droplets className="w-5 h-5 text-sky-600" />
                  <span>{t.rainfallAnalysis}</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {lang === 'en'
                    ? 'Precipitation amounts, dry spell counters, and waterlogging risks for irrigation management'
                    : 'सिँचाइ व्यवस्थापनका लागि वर्षाको मात्रा, खडेरी दिनहरू र पानी जम्ने जोखिम विश्लेषण'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`text-xs font-bold px-3 py-1 rounded-full border ${
                    weatherData.rainfallSummary.waterloggingRisk === 'High'
                      ? 'bg-red-100 text-red-800 border-red-300'
                      : weatherData.rainfallSummary.waterloggingRisk === 'Moderate'
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  }`}
                >
                  Waterlogging Risk: {weatherData.rainfallSummary.waterloggingRisk}
                </span>
              </div>
            </div>

            {/* 4 Summary Stats */}
            <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-sky-50/70 border border-sky-100">
                <span className="text-[11px] text-sky-700 block font-semibold">{t.expectedRain24h}</span>
                <span className="text-2xl font-black text-sky-950 mt-1 block">
                  {weatherData.rainfallSummary.next24HoursMm} <span className="text-xs font-normal text-sky-700">mm</span>
                </span>
                <span className="text-[11px] text-stone-500 mt-1 block">Immediate field moisture</span>
              </div>

              <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-100">
                <span className="text-[11px] text-blue-700 block font-semibold">{t.expectedRain7d}</span>
                <span className="text-2xl font-black text-blue-950 mt-1 block">
                  {weatherData.rainfallSummary.next7DaysMm} <span className="text-xs font-normal text-blue-700">mm</span>
                </span>
                <span className="text-[11px] text-stone-500 mt-1 block">Weekly cumulative</span>
              </div>

              <div className="p-4 rounded-2xl bg-teal-50/70 border border-teal-100">
                <span className="text-[11px] text-teal-700 block font-semibold">{t.expectedRain14d}</span>
                <span className="text-2xl font-black text-teal-950 mt-1 block">
                  {weatherData.rainfallSummary.next14DaysMm} <span className="text-xs font-normal text-teal-700">mm</span>
                </span>
                <span className="text-[11px] text-stone-500 mt-1 block">2-week horizon total</span>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-100">
                <span className="text-[11px] text-amber-800 block font-semibold">{t.rainyDaysCount}</span>
                <span className="text-2xl font-black text-amber-950 mt-1 block">
                  {weatherData.rainfallSummary.rainyDaysCount} <span className="text-xs font-normal text-amber-700">/ 7 days</span>
                </span>
                <span className="text-[11px] text-stone-500 mt-1 block">
                  {weatherData.rainfallSummary.drySpellDaysCount} dry sunshine days
                </span>
              </div>
            </div>

            {/* Interactive Daily Rainfall Chart */}
            <div className="mt-6 pt-5 border-t border-stone-100">
              <div className="text-xs font-bold text-stone-800 mb-3 flex items-center justify-between">
                <span>Daily Rainfall Volume &amp; Rain Probability (14 Days)</span>
                <span className="text-[11px] font-normal text-stone-400">Blue bar = Rainfall (mm) · Orange badge = Probability %</span>
              </div>

              <div className="grid grid-cols-7 sm:grid-cols-14 gap-2 text-center">
                {weatherData.daily.slice(0, 14).map((d) => {
                  const maxChartHeight = 45; // mm scale cap for visual bar
                  const heightPct = Math.min(100, Math.max(8, (d.precipitationMm / maxChartHeight) * 100));

                  return (
                    <div key={d.date} className="flex flex-col items-center p-2 rounded-xl bg-stone-50/80 border border-stone-100 hover:bg-sky-50/40 transition-colors">
                      <span className="text-[10px] font-semibold text-stone-600 truncate w-full">
                        {lang === 'en' ? d.dayOfWeek.slice(0, 3) : d.nepaliDayOfWeek.slice(0, 3)}
                      </span>
                      <span className="text-[9px] text-stone-400 mb-2">{d.date.slice(5)}</span>

                      {/* Bar container */}
                      <div className="w-full h-24 bg-stone-100 rounded-lg flex flex-col justify-end p-1 relative">
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-md transition-all ${
                            d.precipitationMm > 25
                              ? 'bg-rose-500'
                              : d.precipitationMm > 10
                              ? 'bg-sky-600'
                              : d.precipitationMm > 2
                              ? 'bg-sky-400'
                              : 'bg-stone-300'
                          }`}
                        />
                      </div>

                      <span className="text-xs font-black text-stone-900 mt-1.5">
                        {d.precipitationMm} <span className="text-[9px] font-normal text-stone-400">mm</span>
                      </span>

                      <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full mt-1 ${
                        d.precipitationProbability > 50 ? 'bg-amber-100 text-amber-800' : 'bg-stone-200 text-stone-600'
                      }`}>
                        {d.precipitationProbability}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 4: 24-Hour Hourly Timeline & 7/14 Day Outlook Tabbed View */}
          <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-7 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-stone-100 gap-4">
              {/* Tab Switcher */}
              <div className="flex items-center gap-2 bg-stone-100 p-1 rounded-2xl w-fit">
                <button
                  type="button"
                  onClick={() => setActiveTab('daily')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'daily'
                      ? 'bg-white text-emerald-950 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  📅 {lang === 'en' ? 'Daily Forecast' : 'दैनिक तालिका'}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('hourly')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'hourly'
                      ? 'bg-white text-emerald-950 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  ⏱️ {t.hourlyForecast}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('crops')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    activeTab === 'crops'
                      ? 'bg-white text-emerald-950 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  🌾 {t.cropWeatherAdvice}
                </button>
              </div>

              {activeTab === 'daily' && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-stone-500 font-medium">Horizon:</span>
                  <div className="inline-flex rounded-xl bg-stone-100 p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setForecastHorizon('7')}
                      className={`px-3 py-1 rounded-lg cursor-pointer ${
                        forecastHorizon === '7' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500'
                      }`}
                    >
                      {t.sevenDayToggle}
                    </button>
                    <button
                      type="button"
                      onClick={() => setForecastHorizon('14')}
                      className={`px-3 py-1 rounded-lg cursor-pointer ${
                        forecastHorizon === '14' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500'
                      }`}
                    >
                      {t.fourteenDayToggle}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* TAB 1: DAILY FORECAST */}
            {activeTab === 'daily' && (
              <div className="mt-5 divide-y divide-stone-100">
                {activeDailyForecast.map((item, idx) => (
                  <div
                    key={item.date}
                    className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-stone-50/70 rounded-2xl px-3 transition-colors"
                  >
                    {/* Day & Condition */}
                    <div className="flex items-center gap-3.5 min-w-[220px]">
                      <div className="w-12 h-12 rounded-2xl bg-stone-100/90 flex items-center justify-center shrink-0 border border-stone-200/60 shadow-2xs">
                        {getWeatherIcon(item.iconName, 'w-6 h-6')}
                      </div>
                      <div>
                        <div className="font-bold text-sm text-stone-900 flex items-center gap-1.5">
                          <span>{lang === 'en' ? item.dayOfWeek : item.nepaliDayOfWeek}</span>
                          {idx === 0 && (
                            <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-md font-extrabold">
                              Today
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-stone-500 mt-0.5">
                          {lang === 'en' ? item.condition : item.nepaliCondition} · {item.date}
                        </div>
                      </div>
                    </div>

                    {/* Metrics: Temp, Rain, Wind */}
                    <div className="grid grid-cols-3 sm:flex sm:items-center gap-4 sm:gap-6 text-xs">
                      <div>
                        <span className="text-[10px] text-stone-400 block font-medium">Temperature</span>
                        <span className="font-black text-stone-900 text-sm">{item.tempMax}°C</span>
                        <span className="text-stone-400 text-xs ml-1">/ {item.tempMin}°C</span>
                      </div>

                      <div>
                        <span className="text-[10px] text-stone-400 block font-medium">{t.rainfall}</span>
                        <span className={`font-bold text-xs ${item.precipitationMm > 15 ? 'text-rose-600' : item.precipitationMm > 0 ? 'text-sky-700' : 'text-stone-600'}`}>
                          {item.precipitationMm} mm
                        </span>
                        <span className="text-[10px] text-stone-400 ml-1">({item.precipitationProbability}%)</span>
                      </div>

                      <div>
                        <span className="text-[10px] text-stone-400 block font-medium">{t.windSpeed}</span>
                        <span className="font-semibold text-stone-700 text-xs">
                          {item.windSpeedMaxKmh} km/h
                        </span>
                      </div>
                    </div>

                    {/* Practical Daily Farming Advisory */}
                    <div className="flex-1 lg:max-w-md bg-stone-50 lg:bg-transparent p-3 lg:p-0 rounded-xl text-xs text-stone-800 flex items-start gap-2">
                      <Lightbulb className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed font-medium">
                        {lang === 'en' ? item.advisory : item.nepaliAdvisory}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* TAB 2: HOURLY FORECAST (Next 24 Hours) */}
            {activeTab === 'hourly' && (
              <div className="mt-5">
                <div className="text-xs text-stone-500 mb-3 flex items-center justify-between">
                  <span>Horizontal scroll to view complete 24-hour progression</span>
                  <span>Swipe or drag →</span>
                </div>

                <div className="flex items-center gap-3 overflow-x-auto pb-4 pt-1">
                  {weatherData.hourly.map((h, idx) => (
                    <div
                      key={h.time}
                      className="shrink-0 w-28 p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80 hover:bg-sky-50/50 hover:border-sky-200 transition-all text-center flex flex-col justify-between"
                    >
                      <div>
                        <span className="text-xs font-bold text-stone-900 block">
                          {lang === 'en' ? h.displayTime : h.nepaliDisplayTime}
                        </span>
                        <span className="text-[10px] text-stone-400 block mt-0.5">
                          {idx === 0 ? 'Current' : `+${idx} hr`}
                        </span>
                      </div>

                      <div className="my-3 flex items-center justify-center">
                        {getWeatherIcon(h.iconName, 'w-8 h-8')}
                      </div>

                      <div>
                        <div className="text-lg font-black text-stone-900">
                          {h.temperature}°C
                        </div>
                        <div className="text-[11px] text-stone-500">
                          Feels {h.apparentTemperature}°C
                        </div>

                        <div className="mt-2 pt-2 border-t border-stone-200/60 flex items-center justify-between text-[10px]">
                          <span className="text-sky-700 font-bold">{h.precipitationMm}mm</span>
                          <span className="text-stone-500">{h.precipitationProbability}%</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: CROP-SPECIFIC WEATHER ADVISORY */}
            {activeTab === 'crops' && (
              <div className="mt-5 space-y-6">
                <div>
                  <label className="text-xs font-bold text-stone-700 mb-2 block">
                    {t.selectCropToAdvise}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {weatherData.cropAdvisories.map((c) => (
                      <button
                        key={c.cropId}
                        type="button"
                        onClick={() => setSelectedCropFilter(c.cropId)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          selectedCropFilter === c.cropId
                            ? 'bg-emerald-800 text-white shadow-xs'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        {lang === 'en' ? c.cropName : c.nepaliCropName}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Selected Crop Detail Card */}
                {(() => {
                  const cropDetail =
                    weatherData.cropAdvisories.find((c) => c.cropId === selectedCropFilter) ||
                    weatherData.cropAdvisories[0];

                  if (!cropDetail) return null;

                  return (
                    <div className="bg-gradient-to-br from-emerald-50/60 to-stone-50 rounded-2xl border border-emerald-200/80 p-5 sm:p-6 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-emerald-200/60">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold">
                            <Sprout className="w-5 h-5" />
                          </div>
                          <div>
                            <h4 className="font-extrabold text-stone-900 text-base">
                              {lang === 'en' ? cropDetail.cropName : cropDetail.nepaliCropName}
                            </h4>
                            <span className="text-xs text-stone-500">
                              Agro-Climatic Intelligence for {activeLocation.name}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`text-xs font-bold px-3 py-1 rounded-full ${
                            cropDetail.suitabilityOutlook === 'Favorable'
                              ? 'bg-emerald-200 text-emerald-900'
                              : cropDetail.suitabilityOutlook === 'Manageable'
                              ? 'bg-amber-200 text-amber-900'
                              : 'bg-rose-200 text-rose-900'
                          }`}
                        >
                          Weather Outlook: {lang === 'en' ? cropDetail.suitabilityOutlook : cropDetail.nepaliOutlook}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                        <div className="p-3.5 rounded-xl bg-white border border-stone-200/80">
                          <span className="font-bold text-stone-900 block mb-1">
                            🌧️ {lang === 'en' ? 'Rainfall Assessment' : 'वर्षा मूल्यांकन'}
                          </span>
                          <p className="text-stone-700 leading-relaxed">
                            {lang === 'en' ? cropDetail.rainfallImpact : cropDetail.nepaliRainfallImpact}
                          </p>
                        </div>

                        <div className="p-3.5 rounded-xl bg-white border border-stone-200/80">
                          <span className="font-bold text-stone-900 block mb-1">
                            🛡️ {lang === 'en' ? 'Pest & Disease Threat' : 'रोग तथा किराको जोखिम'}
                          </span>
                          <p className="text-stone-700 leading-relaxed">
                            {lang === 'en' ? cropDetail.diseaseRisk : cropDetail.nepaliDiseaseRisk}
                          </p>
                        </div>

                        <div className="p-3.5 rounded-xl bg-white border border-stone-200/80">
                          <span className="font-bold text-stone-900 block mb-1">
                            💧 {lang === 'en' ? 'Irrigation Guidance' : 'सिँचाइ सल्लाह'}
                          </span>
                          <p className="text-stone-700 leading-relaxed">
                            {lang === 'en' ? cropDetail.irrigationGuidance : cropDetail.nepaliIrrigationGuidance}
                          </p>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl bg-white border border-stone-200/80">
                        <span className="font-bold text-stone-900 block text-xs mb-2">
                          📋 {lang === 'en' ? 'Specific Farmer Actions for Next 7 Days:' : 'आगामी ७ दिनका लागि सिफारिस कार्यहरू:'}
                        </span>
                        <ul className="space-y-1.5 text-xs text-stone-700">
                          {(lang === 'en' ? cropDetail.keyActions : cropDetail.nepaliKeyActions).map((act, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span>{act}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </>
      )}

      {/* Location Search Modal */}
      {isLocationModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-5 border-b border-stone-100 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-stone-900 text-base">
                  {lang === 'en' ? 'Select Farm District & Agro-Station' : 'आफ्नो खेतको जिल्ला वा स्टेसन छान्नुहोस्'}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {lang === 'en' ? 'Choose from 7 Provinces across Terai, Hills & Mountain ecological zones' : 'तराई, पहाड र हिमालका ७७ जिल्लाहरू'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsLocationModalOpen(false)}
                className="w-8 h-8 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 flex items-center justify-center text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Search & Filters */}
            <div className="p-4 bg-stone-50 border-b border-stone-200 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={locationSearchQuery}
                  onChange={(e) => setLocationSearchQuery(e.target.value)}
                  placeholder={t.searchLocation}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 bg-white text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  autoFocus
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {/* Province filter */}
                <select
                  value={provinceFilter}
                  onChange={(e) => setProvinceFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-xs focus:outline-none"
                >
                  <option value="all">All Provinces (सबै प्रदेश)</option>
                  {NEPAL_PROVINCES.map((p) => (
                    <option key={p.id} value={p.name}>
                      {lang === 'en' ? p.name : p.nepaliName}
                    </option>
                  ))}
                </select>

                {/* Region filter */}
                <select
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-xs focus:outline-none"
                >
                  <option value="all">All Zones (सबै क्षेत्र)</option>
                  <option value="Terai">Terai (तराई)</option>
                  <option value="Hills">Hills (पहाड)</option>
                  <option value="Mountains">Mountains (हिमाल)</option>
                </select>

                <button
                  type="button"
                  onClick={handleDetectGPS}
                  disabled={gpsDetecting}
                  className="ml-auto px-3 py-1.5 rounded-lg bg-emerald-800 text-white font-semibold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>GPS Detect</span>
                </button>
              </div>
            </div>

            {/* Locations List */}
            <div className="p-4 overflow-y-auto max-h-[50vh] divide-y divide-stone-100">
              {filteredLocations.length === 0 ? (
                <div className="py-8 text-center text-xs text-stone-500">
                  No districts found matching your search. Try another query or clear filters.
                </div>
              ) : (
                filteredLocations.map((loc) => {
                  const isSelected = selectedDistrict === loc.id;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => {
                        onSelectDistrict(loc.id);
                        setIsLocationModalOpen(false);
                      }}
                      className={`w-full py-3 px-3 text-left flex items-center justify-between rounded-xl hover:bg-stone-50 transition-colors cursor-pointer ${
                        isSelected ? 'bg-emerald-50 text-emerald-950 font-bold' : 'text-stone-800'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-stone-900 flex items-center gap-2">
                          <span>{lang === 'en' ? loc.name : loc.nepaliName}</span>
                          <span
                            className={`text-[10px] px-2 py-0.2 rounded-full ${
                              loc.region === 'Terai'
                                ? 'bg-amber-100 text-amber-800'
                                : loc.region === 'Hills'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-cyan-100 text-cyan-800'
                            }`}
                          >
                            {loc.region}
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          {lang === 'en' ? loc.province : loc.nepaliProvince} · Elevation: {loc.altitudeMeters}m
                        </div>
                      </div>

                      <div className="text-right text-[11px] text-stone-500">
                        <span>Crops: {loc.majorCrops.slice(0, 3).join(', ')}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
