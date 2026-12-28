import React, { useState, useEffect, useRef } from 'react';
import { cropBounds, CROP_SCHEMA, cropWeather, parseCropRequest, soilTypes } from '../data/crop_contract';
import {
  Sprout,
  Droplets,
  Thermometer,
  CloudRain,
  MapPin,
  Calendar,
  AlertCircle,
  CheckCircle,
  Scale,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Info,
  Save,
  TrendingUp,
  ShieldAlert,
  CloudSun,
  RefreshCw,
  Cpu,
  Download,
  Printer,
  Radio,
  Trash2,
} from 'lucide-react';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';
import { localizeCropName, localizeDistrictName, localizeRegion } from '../data/localization';
import { Language, TRANSLATIONS } from '../data/translations';
import { getCropVisual } from '../data/crop_assets';
import { CropPicture } from './CropPicture';
import {
  CropRecommendationItem,
  NepalRegion,
  NepalSeason,
  SoilAndClimateInputs,
  SoilType,
  SoilTelemetryReading,
  SavedPrediction,
} from '../types';

interface CropRecommendationProps {
  lang: Language;
  selectedDistrict?: string;
  onSelectDistrict?: (districtKey: string) => void;
  onNavigateToMarket?: (commodityId: string) => void;
  initialTelemetry?: SoilTelemetryReading | null;
  onClearTelemetry?: () => void;
  farmerId?: string;
}

export const CropRecommendation: React.FC<CropRecommendationProps> = ({
  lang,
  selectedDistrict: propDistrict = 'chitwan',
  onSelectDistrict,
  onNavigateToMarket,
  initialTelemetry,
  onClearTelemetry,
  farmerId,
}) => {
  const t = TRANSLATIONS[lang];

  // Wizard Step: 1 = Soil, 2 = Weather/Climate, 3 = Location/Season, 4 = Results
  const [activeStep, setActiveStep] = useState<number>(1);

  // Selected district key
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    Object.hasOwn(NEPAL_DISTRICT_PRESETS, propDistrict) ? propDistrict : ''
  );

  const initialPreset = NEPAL_DISTRICT_PRESETS[selectedDistrict] ?? NEPAL_DISTRICT_PRESETS.chitwan;
  const weatherRequest = useRef(0);
  const cropRequest = useRef(0);
  const [resultInputs, setResultInputs] = useState<SoilAndClimateInputs | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  // Input states
  const [region, setRegion] = useState<NepalRegion>(initialPreset.region);
  const [season, setSeason] = useState<NepalSeason>('Kharif (Monsoon/Summer)');
  const [soilType, setSoilType] = useState<SoilType>(initialPreset.predominantSoil);
  const [irrigation, setIrrigation] = useState<
    'Full Irrigation' | 'Partial / Rainfed' | 'Rainfed Only'
  >('Full Irrigation');

  const [nitrogen, setNitrogen] = useState<number>(initialPreset.defaultNPK.n);
  const [phosphorus, setPhosphorus] = useState<number>(initialPreset.defaultNPK.p);
  const [potassium, setPotassium] = useState<number>(initialPreset.defaultNPK.k);
  const [ph, setPh] = useState<number>(initialPreset.defaultNPK.ph);

  const [temperature, setTemperature] = useState<number>(initialPreset.avgTemp);
  const [humidity, setHumidity] = useState<number>(initialPreset.avgHumidity);
  const [rainfall, setRainfall] = useState<number | ''>('');
  const [plantingMonth, setPlantingMonth] = useState<string>('Asadh (June-July)');

  // Output states
  const [modelMode, setModelMode] = useState<'core30' | 'all102'>('core30');
  const [loading, setLoading] = useState<boolean>(false);
  const [recommendations, setRecommendations] = useState<CropRecommendationItem[]>([]);
  const [modelVersion, setModelVersion] = useState<string>('');
  const [validationNotice, setValidationNotice] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [expandedReasons, setExpandedReasons] = useState<Record<string, boolean>>({});
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState<boolean>(false);
  const [savedHistory, setSavedHistory] = useState<SavedPrediction[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [comparisonIds, setComparisonIds] = useState<string[]>([]);

  // Weather Sync States
  const [syncingWeather, setSyncingWeather] = useState<boolean>(false);
  const [weatherSyncToast, setWeatherSyncToast] = useState<string | null>(null);
  const [liveWeatherSummary, setLiveWeatherSummary] = useState<{
    temperature: number;
    humidity: number;
    rain7dMm: number | null;
    condition: string;
    source: string;
  } | null>(null);

  // IoT Sensor Telemetry State
  const [appliedTelemetry, setAppliedTelemetry] = useState<SoilTelemetryReading | null>(
    initialTelemetry || null
  );
  const [isFetchingProbe, setIsFetchingProbe] = useState<boolean>(false);

  function applyReading(reading: SoilTelemetryReading) {
    setAppliedTelemetry(reading);
    if (reading.nitrogen != null) setNitrogen(reading.nitrogen);
    if (reading.phosphorus != null) setPhosphorus(reading.phosphorus);
    if (reading.potassium != null) setPotassium(reading.potassium);
    if (reading.ph != null) setPh(reading.ph);
    if (reading.humidity != null) setHumidity(reading.humidity);
    if (reading.airTemperature != null) setTemperature(reading.airTemperature);
  }

  // Sync prop changes
  useEffect(() => {
    if (Object.hasOwn(NEPAL_DISTRICT_PRESETS, propDistrict) && propDistrict !== selectedDistrict) {
      handleApplyDistrictPreset(propDistrict);
    }
  }, [propDistrict]);

  useEffect(() => {
    if (initialTelemetry) applyReading(initialTelemetry);
    else setAppliedTelemetry(null);
  }, [initialTelemetry]);

  useEffect(() => {
    if (!farmerId) {
      setSavedHistory([]);
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }
    let active = true;
    setHistoryLoading(true);
    fetch(`/api/farmer/saved-predictions/${encodeURIComponent(farmerId)}`)
      .then(async (response) => {
        const data = await response.json() as { success?: boolean; predictions?: SavedPrediction[]; error?: string };
        if (!response.ok || !data.success || !Array.isArray(data.predictions)) {
          throw new Error(data.error || `Could not load recommendation history (HTTP ${response.status}).`);
        }
        return data.predictions;
      })
      .then((predictions) => {
        if (!active) return;
        setSavedHistory(predictions.filter((prediction) => prediction.type === 'crop_plan'));
        setHistoryError(null);
      })
      .catch((historyLoadError: unknown) => {
        if (active) setHistoryError(historyLoadError instanceof Error ? historyLoadError.message : 'Could not load saved recommendations.');
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => { active = false; };
  }, [farmerId]);

  // Invalidate responses and saved-plan actions when the user changes the inputs.
  useEffect(() => {
    cropRequest.current++;
    setLoading(false);
    setResultInputs(null);
    setRecommendations([]);
    setValidationNotice('');
    setWarnings([]);
    setError(null);
    setSaveSuccessMsg(null);
    setActiveStep(step => step === 4 ? 3 : step);
  }, [nitrogen, phosphorus, potassium, ph, temperature, humidity, rainfall, soilType, region, season, irrigation, selectedDistrict]);

  // Apply district preset
  const handleApplyDistrictPreset = (districtKey: string) => {
    weatherRequest.current++;
    setSyncingWeather(false);
    setLiveWeatherSummary(null);
    setWeatherSyncToast(null);
    setSelectedDistrict(districtKey);
    if (districtKey && onSelectDistrict) onSelectDistrict(districtKey);
    const preset = NEPAL_DISTRICT_PRESETS[districtKey];
    if (preset) {
      setRegion(preset.region);
      setSoilType(preset.predominantSoil);
      setNitrogen(preset.defaultNPK.n);
      setPhosphorus(preset.defaultNPK.p);
      setPotassium(preset.defaultNPK.k);
      setPh(preset.defaultNPK.ph);
      setTemperature(preset.avgTemp);
      setHumidity(preset.avgHumidity);
      // The source rainfall interval is unknown. Preserve the user's manual value.
    }
  };

  // Sync real-time weather from Open-Meteo / agro-station endpoint
  const handleSyncLiveWeather = async () => {
    const request = ++weatherRequest.current;
    setSyncingWeather(true);
    setWeatherSyncToast(null);
    try {
      const resp = await fetch(`/api/weather/forecast?locationId=${encodeURIComponent(selectedDistrict)}`);
      if (!resp.ok) throw new Error('Failed to fetch weather');
      const data = await resp.json();
      if (request !== weatherRequest.current) return;
      if (!data?.current) throw new Error('Missing weather observation');
      const weather = cropWeather(data.current.temperature, data.current.relativeHumidity, data.rainfallSummary?.next7DaysMm);
      setTemperature(weather.temperature);
      setHumidity(weather.humidity);
      setLiveWeatherSummary({
        ...weather,
        condition: lang === 'en' ? data.current.condition : data.current.nepaliCondition,
        source: data.dataSource || 'Open-Meteo / DHM Nepal',
      });
      setWeatherSyncToast(lang === 'en'
        ? 'Temperature and humidity updated. Rainfall stays manual.'
        : 'तापक्रम र आर्द्रता अद्यावधिक भयो। वर्षा आफैँ प्रविष्ट गर्नुहोस्।');
      setTimeout(() => setWeatherSyncToast(null), 5000);
    } catch {
      if (request !== weatherRequest.current) return;
      setWeatherSyncToast(
        lang === 'en'
          ? 'Could not load a weather forecast. Your crop inputs were left unchanged.'
          : 'मौसम पूर्वानुमान लोड भएन। बालीका मानहरू परिवर्तन गरिएनन्।'
      );
      setTimeout(() => setWeatherSyncToast(null), 4000);
    } finally {
      if (request === weatherRequest.current) setSyncingWeather(false);
    }
  };

  const rainfallValid = rainfall !== '' && Number.isFinite(rainfall)
    && rainfall >= cropBounds.rainfall.min && rainfall <= cropBounds.rainfall.max;

  // Run recommendation fetch
  const fetchRecommendations = async (overrideMode?: 'core30' | 'all102') => {
    if (!rainfallValid) {
      setError(lang === 'en' ? 'Enter 0 to 600 mm of rainfall in the climate step.' : 'वर्षाको मान प्रविष्ट गर्नुहोस्।');
      setActiveStep(2);
      return;
    }
    const request = ++cropRequest.current;
    const activeMode = overrideMode ?? modelMode;
    setLoading(true);
    setError(null);
    try {
      const payload = parseCropRequest({
        nitrogen,
        phosphorus,
        potassium,
        ph,
        soilType,
        temperature,
        humidity,
        rainfall,
        region,
        season,
        irrigation,
        district: NEPAL_DISTRICT_PRESETS[selectedDistrict]?.name || selectedDistrict,
        mode: activeMode,
      });

      const res = await fetch('/api/crops/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (request !== cropRequest.current) return;
      if (!res.ok) throw new Error(data.error || `Server returned HTTP ${res.status}`);
      if (data.success && data.topRecommendations) {
        setModelMode(activeMode);
        setResultInputs(parseCropRequest(data.inputSummary ?? payload));
        setWarnings(data.inputWarnings ?? []);
        setRecommendations(data.topRecommendations);
        setModelVersion(data.modelVersion || 'Unknown');
        setValidationNotice(data.validationNotice || '');
        setActiveStep(4); // Switch to Results tab
      } else {
        throw new Error(data.error || 'Failed to generate recommendations');
      }
    } catch (err: unknown) {
      if (request !== cropRequest.current) return;
      const msg = err instanceof Error ? err.message : 'Error evaluating recommendation';
      setError(msg);
    } finally {
      if (request === cropRequest.current) setLoading(false);
    }
  };

  const toggleExpand = (cropName: string) => {
    setExpandedReasons((prev) => ({
      ...prev,
      [cropName]: !prev[cropName],
    }));
  };

  const handleSavePlan = async () => {
    if (!farmerId) {
      setError(lang === 'en' ? 'Sign in as a farmer to save recommendations.' : 'सिफारिस सुरक्षित गर्न किसान खाताबाट प्रवेश गर्नुहोस्।');
      return;
    }
    if (!resultInputs || loading) return;
    setSavingPlan(true);
    setError(null);
    try {
      const response = await fetch('/api/farmer/saved-predictions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmerId,
          type: 'crop_plan',
          title: `${resultInputs.district?.split(' (')[0] || resultInputs.region} ${resultInputs.season.split(' (')[0]} Plan`,
          district: resultInputs.district || resultInputs.region,
          summary: recommendations.map((item) => `${item.rank}. ${item.cropName} (${item.suitabilityScore}%)`).join(', '),
          details: {
            inputs: resultInputs,
            featureSchema: CROP_SCHEMA,
            inputWarnings: warnings,
            modelVersion,
            recommendations,
          },
        }),
      });
      const result = await response.json() as { success?: boolean; error?: string; prediction?: SavedPrediction };
      if (!response.ok || !result.success) throw new Error(result.error || `Save failed (HTTP ${response.status}).`);
      const savedPrediction = result.prediction;
      if (!savedPrediction) throw new Error('The server did not return the saved recommendation.');
      setSavedHistory((previous) => [savedPrediction, ...previous]);
      setSaveSuccessMsg(
        lang === 'en'
          ? 'Recommendation saved to your account.'
          : 'बाली सिफारिस तपाईंको खातामा सुरक्षित भयो।'
      );
      setTimeout(() => setSaveSuccessMsg(null), 3500);
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this recommendation.');
    } finally {
      setSavingPlan(false);
    }
  };

  const toggleComparison = (predictionId: string) => {
    setComparisonIds((current) => {
      if (current.includes(predictionId)) return current.filter((id) => id !== predictionId);
      return current.length >= 2 ? current : [...current, predictionId];
    });
  };

  const deleteSavedPlan = async (predictionId: string) => {
    try {
      const response = await fetch(`/api/farmer/saved-predictions/${encodeURIComponent(predictionId)}`, { method: 'DELETE' });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error || `Delete failed (HTTP ${response.status}).`);
      setSavedHistory((current) => current.filter((prediction) => prediction.id !== predictionId));
      setComparisonIds((current) => current.filter((id) => id !== predictionId));
      setHistoryError(null);
    } catch (deleteError: unknown) {
      setHistoryError(deleteError instanceof Error ? deleteError.message : 'Could not delete the saved recommendation.');
    }
  };

  const downloadSavedPlan = (prediction: SavedPrediction) => {
    const blob = new Blob([JSON.stringify(prediction, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `agrisense-recommendation-${prediction.date}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const printSavedPlan = (prediction: SavedPrediction) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setHistoryError(lang === 'en' ? 'Allow pop-ups to print this recommendation.' : 'यो सिफारिस प्रिन्ट गर्न पप-अप अनुमति दिनुहोस्।');
      return;
    }
    const body = printWindow.document.body;
    if (!body) {
      printWindow.close();
      setHistoryError(lang === 'en' ? 'Could not prepare the print view.' : 'प्रिन्ट दृश्य तयार गर्न सकिएन।');
      return;
    }
    const content = printWindow.document.createElement('pre');
    content.style.whiteSpace = 'pre-wrap';
    content.textContent = [
      prediction.title,
      `${lang === 'en' ? 'Saved' : 'सुरक्षित गरिएको'}: ${prediction.date}`,
      `${lang === 'en' ? 'District' : 'जिल्ला'}: ${prediction.district}`,
      '',
      prediction.summary,
      '',
      `${lang === 'en' ? 'Inputs' : 'इनपुटहरू'}:`,
      JSON.stringify(prediction.details.inputs ?? {}, null, 2),
      '',
      `${lang === 'en' ? 'Recommended crops' : 'सिफारिस गरिएका बालीहरू'}:`,
      getSavedCropNames(prediction).join(', ') || (lang === 'en' ? 'Not available' : 'उपलब्ध छैन'),
    ].join('\n');
    body.replaceChildren(content);
    printWindow.document.title = prediction.title;
    printWindow.focus();
    printWindow.print();
  };

  const getSavedCropNames = (prediction: SavedPrediction): string[] => {
    const records = prediction.details.recommendations;
    if (!Array.isArray(records)) return [];
    return records.reduce<string[]>((names, record) => {
      if (record && typeof record === 'object' && 'cropName' in record && typeof record.cropName === 'string') {
        names.push(record.cropName);
      }
      return names;
    }, []);
  };

  const steps = [
    { num: 1, title: t.wizardStep1, short: lang === 'en' ? 'Soil' : 'माटो' },
    { num: 2, title: t.wizardStep2, short: lang === 'en' ? 'Climate' : 'मौसम' },
    { num: 3, title: t.wizardStep3, short: lang === 'en' ? 'Location' : 'स्थान' },
    { num: 4, title: t.wizardStep4, short: lang === 'en' ? 'Crops' : 'बाली' },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-150">
      {/* Header Banner */}
      <div className="bg-[#1b4332] text-white rounded-3xl p-6 sm:p-8 shadow-md relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 bg-emerald-800/80 px-3 py-1 rounded-full text-xs font-medium text-emerald-200 mb-2 border border-emerald-700/60">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {lang === 'en'
                ? 'Crop ranking by soil values, climate and region'
                : 'माटो, मौसम र क्षेत्रका आधारमा बालीको क्रम'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {lang === 'en'
              ? 'Intelligent Crop Planning for Nepalese Agro-Ecological Zones'
              : 'नेपालका कृषि क्षेत्रहरूका लागि उपयुक्त बाली योजना'}
          </h1>
          <p className="mt-2 text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
            {lang === 'en'
              ? 'Recommendations compare your soil nutrients and local climate with similar labeled records from the Nepal crop dataset. Nearby-sample agreement is a guide, not a yield or profit guarantee.'
              : 'माटोको एनपिके (NPK), पिएच (pH), तराई-पहाड-हिमाल भौगोलिक क्षेत्र, सिजन र सिँचाइको आधारमा सबैभन्दा बढी उत्पादन दिने उपयुक्त बाली सिफारिस गर्दछ।'}
          </p>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">{error}</div>}
      {/* Step Indicator Wizard Bar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-3 shadow-xs">
        <div className="grid grid-cols-4 gap-2">
          {steps.map((s) => {
            const isActive = activeStep === s.num;
            const isCompleted = activeStep > s.num;
            return (
              <button
                key={s.num}
                type="button"
                disabled={s.num === 4 && !resultInputs}
                onClick={() => setActiveStep(s.num)}
                className={`py-2 px-2 sm:px-3 rounded-xl text-left transition-all cursor-pointer flex items-center gap-2 ${
                  isActive
                    ? 'bg-emerald-700 text-white shadow-xs font-bold'
                    : isCompleted
                    ? 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 font-semibold'
                    : 'text-stone-500 hover:bg-stone-50'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                    isActive
                      ? 'bg-white text-emerald-900'
                      : isCompleted
                      ? 'bg-emerald-600 text-white'
                      : 'bg-stone-200 text-stone-600'
                  }`}
                >
                  {isCompleted ? '✓' : s.num}
                </span>
                <div className="hidden sm:block truncate">
                  <div className="text-xs leading-tight truncate">{s.title}</div>
                </div>
                <span className="sm:hidden text-xs font-bold truncate">{s.short}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 1: Soil Information */}
      {activeStep === 1 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-stone-100">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-stone-900 flex items-center gap-2">
                <Scale className="w-5 h-5 text-emerald-700" />
                <span>{t.wizardStep1}</span>
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">{t.step1Subtitle}</p>
            </div>
            <span className="text-xs text-stone-400">{lang === 'en' ? 'Step 1 of 4' : 'चरण १ / ४'}</span>
          </div>

          {/* Active IoT Sensor Telemetry Banner */}
          {appliedTelemetry && (
            <div className="p-4 bg-linear-to-r from-emerald-900 to-stone-900 text-white rounded-2xl shadow-md border border-emerald-700/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold bg-emerald-500/30 text-emerald-200 px-2 py-0.5 rounded-full uppercase tracking-wider text-[10px]">
                      {lang === 'en' ? 'Latest linked sensor reading' : 'जडित सेन्सरको पछिल्लो विवरण'}
                    </span>
                    <span className="text-[11px] text-stone-300">
                      {new Date(appliedTelemetry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-xs text-stone-200 mt-1">
                    {appliedTelemetry.quality === 'simulated' && <strong>Simulated · </strong>}
                    {[
                      ['N', appliedTelemetry.nitrogen], ['P', appliedTelemetry.phosphorus], ['K', appliedTelemetry.potassium],
                      ['pH', appliedTelemetry.ph], ['Moisture (%)', appliedTelemetry.soilMoisture],
                      ['Soil °C', appliedTelemetry.soilTemperature], ['Air °C', appliedTelemetry.airTemperature],
                      ['Humidity (%)', appliedTelemetry.humidity],
                    ].filter(([, value]) => value != null).map(([label, value]) => label + ' ' + value).join(' · ')}
                    <br />Unreported inputs keep their current values.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAppliedTelemetry(null);
                  if (onClearTelemetry) onClearTelemetry();
                  handleApplyDistrictPreset(selectedDistrict);
                }}
                className="text-xs font-semibold text-stone-300 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-xl border border-white/20 transition-all shrink-0 cursor-pointer"
              >
                {lang === 'en' ? 'Clear & Use District Default' : 'हटाएर जिल्लाको प्रयोग गर्नुहोस्'}
              </button>
            </div>
          )}

          {/* District Presets Quick Bar */}
          <div className="p-4 bg-[#FAF6EF] rounded-2xl border border-[#E7DECD]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                <span>{t.districtPresets}</span>
              </label>

              <button
                type="button"
                disabled={isFetchingProbe}
                onClick={() => {
                  setIsFetchingProbe(true);
                  setError(null);
                  if (initialTelemetry) {
                    applyReading(initialTelemetry);
                  } else {
                    setError(lang === 'en'
                      ? 'No sensor reading is linked to the selected farm. You can enter measured values manually.'
                      : 'छानिएको खेतमा सेन्सर जोडिएको छैन। मापन गरिएका मानहरू आफैं राख्न सक्नुहुन्छ।');
                  }
                  setIsFetchingProbe(false);
                }}
                className="px-3 py-1 rounded-xl text-xs font-bold bg-emerald-800 text-emerald-100 hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer shadow-2xs transition-all"
              >
                <Cpu className={`w-3.5 h-3.5 text-emerald-300 ${isFetchingProbe ? 'animate-spin' : ''}`} />
                <span>{lang === 'en' ? 'Load linked sensor reading' : 'जडित सेन्सरको विवरण लोड गर्नुहोस्'}</span>
              </button>
            </div>
            <p className="mb-2 text-[11px] text-stone-600">
              {lang === 'en'
                ? 'District presets are reference estimates. Check each value and its unit before using it.'
                : 'जिल्लाका मानहरू सन्दर्भ अनुमान हुन्, तपाईंको खेतको मापन होइनन्। सम्भव भए माटो परीक्षण वा जडित सेन्सर प्रयोग गर्नुहोस्।'}
            </p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(NEPAL_DISTRICT_PRESETS).map(([key, val]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleApplyDistrictPreset(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    selectedDistrict === key
                      ? 'bg-emerald-700 text-white font-bold shadow-xs scale-102'
                      : 'bg-white hover:bg-stone-100 text-stone-700 border border-stone-200'
                  }`}
                >
                  {val.name.split(' (')[0]} ({val.region})
                </button>
              ))}
            </div>
          </div>

          {/* Soil NPK Sliders with Educational Explanations */}
          <div className="space-y-6 pt-2">
            <p className="text-xs text-stone-600">
              {lang === 'en' ? 'Use N, P and K on the dataset scale. The source does not specify units. These values cannot determine fertilizer doses.'
                : 'स्रोतमा N, P र K को एकाइ खुलेको छैन। यी मानबाट मलको मात्रा निर्धारण नगर्नुहोस्।'}
            </p>
            {/* Nitrogen */}
            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex justify-between items-center text-xs font-bold text-stone-900 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                  <span>{t.nitrogen}</span>
                </span>
                <span className="text-base text-emerald-800 font-extrabold">{nitrogen}</span>
              </div>
              <p className="text-[11px] text-stone-600 mb-2 leading-relaxed">{t.nitrogenHelp}</p>
              <input
                type="range"
                aria-label={t.nitrogen}
                min={cropBounds.nitrogen.min}
                max={cropBounds.nitrogen.max}
                step="1"
                value={nitrogen}
                onChange={(e) => setNitrogen(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400 font-medium mt-1">
                <span>{cropBounds.nitrogen.min}</span>
                <span>{cropBounds.nitrogen.max}</span>
              </div>
            </div>

            {/* Phosphorus */}
            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex justify-between items-center text-xs font-bold text-stone-900 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" />
                  <span>{t.phosphorus}</span>
                </span>
                <span className="text-base text-emerald-800 font-extrabold">{phosphorus}</span>
              </div>
              <p className="text-[11px] text-stone-600 mb-2 leading-relaxed">{t.phosphorusHelp}</p>
              <input
                type="range"
                aria-label={t.phosphorus}
                min={cropBounds.phosphorus.min}
                max={cropBounds.phosphorus.max}
                step="1"
                value={phosphorus}
                onChange={(e) => setPhosphorus(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400 font-medium mt-1">
                <span>{cropBounds.phosphorus.min}</span>
                <span>{cropBounds.phosphorus.max}</span>
              </div>
            </div>

            {/* Potassium */}
            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex justify-between items-center text-xs font-bold text-stone-900 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600 inline-block" />
                  <span>{t.potassium}</span>
                </span>
                <span className="text-base text-emerald-800 font-extrabold">{potassium}</span>
              </div>
              <p className="text-[11px] text-stone-600 mb-2 leading-relaxed">{t.potassiumHelp}</p>
              <input
                type="range"
                aria-label={t.potassium}
                min={cropBounds.potassium.min}
                max={cropBounds.potassium.max}
                step="1"
                value={potassium}
                onChange={(e) => setPotassium(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400 font-medium mt-1">
                <span>{cropBounds.potassium.min}</span>
                <span>{cropBounds.potassium.max}</span>
              </div>
            </div>

            {/* Soil pH */}
            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex justify-between items-center text-xs font-bold text-stone-900 mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                  <span>{t.soilPh}</span>
                </span>
                <span className="text-base text-emerald-800 font-extrabold">{ph.toFixed(1)} pH</span>
              </div>
              <p className="text-[11px] text-stone-600 mb-2 leading-relaxed">{t.soilPhHelp}</p>
              <input
                type="range"
                aria-label={t.soilPh}
                min={cropBounds.ph.min}
                max={cropBounds.ph.max}
                step="0.1"
                value={ph}
                onChange={(e) => setPh(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400 font-medium mt-1">
                <span>{lang === 'en' ? 'Acidic' : 'अम्लीय'} (&lt; 5.5)</span>
                <span className="text-emerald-700 font-bold">{lang === 'en' ? 'Optimal' : 'उत्तम'} (6.0 - 7.0)</span>
                <span>{lang === 'en' ? 'Alkaline' : 'क्षारीय'} (&gt; 7.5)</span>
              </div>
            </div>

            {/* Soil Type / Texture */}
            <div>
              <label className="text-xs font-bold text-stone-800 block mb-2">
                {t.soilType}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {soilTypes.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSoilType(type)}
                    className={`py-2 px-3 rounded-xl text-xs font-medium text-left transition-all cursor-pointer border ${
                      soilType === type
                        ? 'bg-emerald-700 text-white font-bold border-emerald-700 shadow-2xs'
                        : 'bg-white hover:bg-stone-50 text-stone-700 border-stone-200'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-stone-100 flex justify-end">
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className="px-6 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
            >
              <span>{t.nextStep}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Weather & Climate */}
      {activeStep === 2 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-stone-100">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-stone-900 flex items-center gap-2">
                <CloudRain className="w-5 h-5 text-sky-600" />
                <span>{t.wizardStep2}</span>
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">{t.step2Subtitle}</p>
            </div>
            <span className="text-xs text-stone-400">{lang === 'en' ? 'Step 2 of 4' : 'चरण २ / ४'}</span>
          </div>

          <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <Info className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{t.autoFilledNotice}</span>
          </div>

          {/* Real-time Weather Sync Card */}
          <div className="p-4 rounded-2xl bg-linear-to-r from-sky-50 via-teal-50 to-emerald-50 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <CloudSun className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold text-stone-900">
                    {lang === 'en' ? 'Live Agro-Met Station Sync' : 'ताजा मौसम विवरण अद्यावधिक'}
                  </h4>
                  <span className="text-[10px] bg-sky-200/80 text-sky-900 font-extrabold px-2 py-0.2 rounded-full">
                    {NEPAL_DISTRICT_PRESETS[selectedDistrict]?.name.split(' (')[0] || selectedDistrict}
                  </span>
                </div>
                <p className="text-[11px] text-stone-600 mt-0.5">
                  {lang === 'en'
                    ? 'Use current air temperature and humidity as estimates. The seven-day rainfall forecast is shown for reference only.'
                    : 'हालको तापक्रम र आर्द्रता अनुमानका लागि प्रयोग हुन्छन्। सात दिनको वर्षा जानकारीका लागि मात्र हो।'}
                </p>
                {liveWeatherSummary && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-sky-900 font-semibold bg-white/80 px-2 py-1 rounded-lg border border-sky-100">
                    <span>🌡️ {liveWeatherSummary.temperature}°C</span>
                    <span>•</span>
                    <span>💧 {liveWeatherSummary.humidity}%</span>
                    <span>•</span>
                    <span>{lang === 'en' ? '7-day rain' : '७ दिनको वर्षा'} {liveWeatherSummary.rain7dMm === null ? '—' : `${liveWeatherSummary.rain7dMm} mm`}</span>
                    <span>•</span>
                    <span>{liveWeatherSummary.condition}</span>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSyncLiveWeather}
              disabled={syncingWeather || !selectedDistrict}
              className="shrink-0 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingWeather ? 'animate-spin' : ''}`} />
              <span>{syncingWeather ? (lang === 'en' ? 'Syncing...' : 'भर्दैछ...') : (lang === 'en' ? 'Sync Live Forecast' : 'ताजा मौसम भर्नुहोस्')}</span>
            </button>
          </div>

          {weatherSyncToast && (
            <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900 flex items-center gap-2 animate-in fade-in">
              <CheckCircle className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{weatherSyncToast}</span>
            </div>
          )}

          <div className="space-y-6">
            {/* Seasonal Rainfall */}
            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex justify-between items-center text-xs font-bold text-stone-900 mb-1">
                <span className="flex items-center gap-1.5">
                  <CloudRain className="w-4 h-4 text-sky-600" />
                  <span>{t.rainfall}</span>
                </span>
              </div>
              <input type="number" step="any" aria-label={t.rainfall} required
                min={cropBounds.rainfall.min} max={cropBounds.rainfall.max} aria-invalid={rainfall !== '' && !rainfallValid}
                value={rainfall} placeholder="0–600 mm"
                onChange={e => setRainfall(e.target.value === '' ? '' : e.target.valueAsNumber)}
                className="w-full rounded-lg border border-stone-300 bg-white p-2 text-sm" />
              <p className="mt-2 text-xs text-stone-600">
                {lang === 'en' ? 'Enter a rainfall scenario in mm. The source period is unknown. District and weather updates leave this value unchanged.'
                  : 'वर्षाको मान मिमिमा लेख्नुहोस्। स्रोतको समयावधि अज्ञात छ। जिल्ला वा मौसम बदल्दा यो मान बदलिँदैन।'}
              </p>
            </div>

            {/* Average Temperature */}
            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex justify-between items-center text-xs font-bold text-stone-900 mb-1">
                <span className="flex items-center gap-1.5">
                  <Thermometer className="w-4 h-4 text-amber-600" />
                  <span>{t.temperature}</span>
                </span>
                <span className="text-base text-amber-800 font-extrabold">{temperature}°C</span>
              </div>
              <input
                type="range"
                aria-label={t.temperature}
                min={cropBounds.temperature.min}
                max={cropBounds.temperature.max}
                step="0.1"
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
                className="w-full accent-amber-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400 font-medium mt-1">
                <span>{lang === 'en' ? 'Cool Mountain' : 'चिसो हिमाली क्षेत्र'} (8-16°C)</span>
                <span>{lang === 'en' ? 'Mid-Hills' : 'मध्य पहाडी क्षेत्र'} (18-24°C)</span>
                <span>{lang === 'en' ? 'Warm Terai' : 'तातो तराई'} (26-36°C)</span>
              </div>
            </div>

            {/* Relative Humidity */}
            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex justify-between items-center text-xs font-bold text-stone-900 mb-1">
                <span className="flex items-center gap-1.5">
                  <Droplets className="w-4 h-4 text-blue-600" />
                  <span>{t.humidity}</span>
                </span>
                <span className="text-base text-blue-800 font-extrabold">{humidity}%</span>
              </div>
              <input
                type="range"
                aria-label={t.humidity}
                min={cropBounds.humidity.min}
                max={cropBounds.humidity.max}
                step="0.1"
                value={humidity}
                onChange={(e) => setHumidity(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400 font-medium mt-1">
                <span>{lang === 'en' ? 'Dry Spring' : 'सुख्खा वसन्त'} (&lt; 40%)</span>
                <span>{lang === 'en' ? 'Moderate' : 'मध्यम'} (50-70%)</span>
                <span>{lang === 'en' ? 'High Monsoon' : 'उच्च मनसुन'} (75-95%)</span>
              </div>
            </div>

            {/* Irrigation & Water Supply Availability */}
            <div>
              <label className="text-xs font-bold text-stone-800 mb-2 flex items-center gap-1.5">
                <Droplets className="w-4 h-4 text-emerald-700" />
                <span>{t.irrigation}</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    id: 'Full Irrigation',
                    label: 'Full Irrigation',
                    desc: 'Year-round canal, boring, or river pump access',
                  },
                  {
                    id: 'Partial / Rainfed',
                    label: 'Partial / Rainfed',
                    desc: 'Supplementary watering during dry spells',
                  },
                  {
                    id: 'Rainfed Only',
                    label: 'Rainfed Only',
                    desc: 'Strictly dependent on natural monsoon rains',
                  },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setIrrigation(
                        item.id as 'Full Irrigation' | 'Partial / Rainfed' | 'Rainfed Only'
                      )
                    }
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      irrigation === item.id
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950 shadow-2xs font-bold'
                        : 'bg-white hover:bg-stone-50 border-stone-200 text-stone-700'
                    }`}
                  >
                    <div className="text-xs font-bold">{item.label}</div>
                    <div className="text-[11px] text-stone-500 font-normal mt-1 leading-snug">
                      {item.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-stone-100 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveStep(1)}
              className="px-4 py-2.5 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold text-xs flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{t.prevStep}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (rainfallValid) setActiveStep(3);
                else setError(lang === 'en' ? 'Enter rainfall from 0 to 600 mm.' : '० देखि ६०० मिमि वर्षा लेख्नुहोस्।');
              }}
              className="px-6 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
            >
              <span>{t.nextStep}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Farm Location & Season */}
      {activeStep === 3 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-stone-100">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-stone-900 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-emerald-700" />
                <span>{t.wizardStep3}</span>
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">{t.step3Subtitle}</p>
            </div>
            <span className="text-xs text-stone-400">{lang === 'en' ? 'Step 3 of 4' : 'चरण ३ / ४'}</span>
          </div>

          <div className="space-y-6">
            {/* District Selector */}
            <div>
              <label className="text-xs font-bold text-stone-800 block mb-1.5">
                District / Production Pocket
              </label>
              <select
                value={selectedDistrict}
                onChange={(e) => handleApplyDistrictPreset(e.target.value)}
                className="w-full text-xs p-3 rounded-2xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-white"
              >
                {!NEPAL_DISTRICT_PRESETS[selectedDistrict] && <option value={selectedDistrict}>{selectedDistrict || 'Manual region'}</option>}
                {Object.entries(NEPAL_DISTRICT_PRESETS).map(([key, item]) => (
                  <option key={key} value={key}>
                    {item.name} ({item.region} Zone)
                  </option>
                ))}
              </select>
            </div>

            {/* Ecological Zone (Terai, Hills, Mountains) */}
            <div>
              <label className="text-xs font-bold text-stone-800 block mb-2">
                {t.region}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: 'Terai',
                    title: 'Terai (Southern Plains)',
                    elev: '60m - 500m',
                    desc: 'Hot humid summers, fertile alluvial soil',
                  },
                  {
                    id: 'Hills',
                    title: 'Mid-Hills (Pahar)',
                    elev: '500m - 2,200m',
                    desc: 'Mild temperate, terraced farming, high rainfall',
                  },
                  {
                    id: 'Mountains',
                    title: 'High Mountains (Himal)',
                    elev: '2,200m - 3,500m',
                    desc: 'Cold arid, short summer, apple & cold crops',
                  },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id !== region) {
                        weatherRequest.current++;
                        setSyncingWeather(false);
                        setLiveWeatherSummary(null);
                        setWeatherSyncToast(null);
                        setSelectedDistrict('');
                        setRegion(item.id as NepalRegion);
                      }
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      region === item.id
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950 font-bold shadow-2xs'
                        : 'bg-white hover:bg-stone-50 border-stone-200 text-stone-700'
                    }`}
                  >
                    <div className="text-xs font-bold">{item.title}</div>
                    <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                      Elevation: {item.elev}
                    </div>
                    <div className="text-[11px] text-stone-500 font-normal mt-1 leading-snug">
                      {item.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Sowing Season */}
            <div>
              <label className="text-xs font-bold text-stone-800 mb-2 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-700" />
                <span>{t.season}</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: 'Kharif (Monsoon/Summer)',
                    title: 'Kharif (Monsoon / Summer)',
                    months: 'Asadh - Kartik (Jun - Nov)',
                    desc: 'Paddy, Maize, Finger Millet, Soybean',
                  },
                  {
                    id: 'Rabi (Winter)',
                    title: 'Rabi (Winter Season)',
                    months: 'Mangsir - Chaitra (Nov - Apr)',
                    desc: 'Wheat, Potato, Mustard, Lentils, Cauliflower',
                  },
                  {
                    id: 'Zaid (Spring/Pre-Monsoon)',
                    title: 'Zaid (Spring / Chaite)',
                    months: 'Chaitra - Jestha (Mar - Jun)',
                    desc: 'Chaite Rice, Spring Maize, Vegetables',
                  },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSeason(s.id as NepalSeason)}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      season === s.id
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950 font-bold shadow-2xs'
                        : 'bg-white hover:bg-stone-50 border-stone-200 text-stone-700'
                    }`}
                  >
                    <div className="text-xs font-bold">{s.title}</div>
                    <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                      {s.months}
                    </div>
                    <div className="text-[11px] text-stone-500 font-normal mt-1 leading-snug">
                      {s.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Target Planting Month */}
            <div>
              <label className="text-xs font-bold text-stone-800 block mb-1.5">
                Target Planting Month
              </label>
              <select
                value={plantingMonth}
                onChange={(e) => setPlantingMonth(e.target.value)}
                className="w-full text-xs p-3 rounded-2xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-white"
              >
                {[
                  'Baisakh (April-May)',
                  'Jestha (May-June)',
                  'Asadh (June-July)',
                  'Shrawan (July-August)',
                  'Bhadra (August-September)',
                  'Ashwin (September-October)',
                  'Kartik (October-November)',
                  'Mangsir (November-December)',
                  'Poush (December-January)',
                  'Magh (January-February)',
                  'Falgun (February-March)',
                  'Chaitra (March-April)',
                ].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
            <h3 className="font-bold">{lang === 'en' ? 'Inputs used for ranking' : 'क्रम निर्धारणका मानहरू'}</h3>
            <p className="mt-1">{lang === 'en'
              ? 'Changing the district loads new soil and climate estimates. Check the values before continuing.'
              : 'जिल्ला बदल्दा माटो र मौसमका अनुमान बदलिन्छन्। अघि बढ्नुअघि मान जाँच्नुहोस्।'}</p>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[[t.nitrogen, nitrogen], [t.phosphorus, phosphorus], [t.potassium, potassium], [t.soilPh, ph],
                [t.temperature, temperature], [t.humidity, humidity],
                [t.rainfall, rainfallValid ? rainfall : (lang === 'en' ? 'Check step 2' : 'चरण २ जाँच्नुहोस्')],
                [t.region, localizeRegion(region, lang)]].map(([name, value]) => (
                  <div key={name}><dt>{name}</dt><dd className="font-bold">{value}</dd></div>
                ))}
            </dl>
          </section>

          {/* Action: Run Recommendation Analysis */}
          <div className="pt-6 border-t border-stone-100 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className="px-4 py-2.5 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold text-xs flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{t.prevStep}</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchRecommendations()}
              disabled={loading}
              className="px-6 py-3.5 rounded-2xl bg-linear-to-r from-emerald-600 to-green-700 hover:from-emerald-700 hover:to-green-800 text-white font-extrabold text-sm flex items-center gap-2 cursor-pointer shadow-md transition-all disabled:opacity-50"
            >
              <Sprout className="w-4 h-4" />
              <span>
                {loading ? t.analyzing : t.generateRecommendations}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Results (Top Recommended Crops) */}
      {activeStep === 4 && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-3xl border border-stone-200 p-6 shadow-xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs">
                  ✓
                </span>
                <h2 className="text-base sm:text-lg font-bold text-stone-900">
                  {t.topRecommendations}
                </h2>
              </div>
              <p className="text-xs text-stone-500 mt-1">
                {lang === 'en' ? 'Analyzed for ' : 'विश्लेषण गरिएको स्थान: '}
                {localizeDistrictName(NEPAL_DISTRICT_PRESETS[selectedDistrict]?.name.split(' (')[0] || selectedDistrict || 'Manual', lang)} ·{' '}
                {localizeRegion(region, lang)} {lang === 'en' ? 'Zone' : 'क्षेत्र'} · {season}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    void fetchRecommendations('core30');
                  }}
                  disabled={loading}
                  className={`rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer ${
                    modelMode === 'core30'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {lang === 'en' ? 'Core 30' : 'मुख्य ३०'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void fetchRecommendations('all102');
                  }}
                  disabled={loading}
                  className={`rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer ${
                    modelMode === 'all102'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {lang === 'en' ? 'All 102 Varieties' : 'सबै १०२ जात'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleSavePlan()}
                disabled={savingPlan || !farmerId || !resultInputs || loading}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                title={lang === 'en' ? 'Save this recommendation plan to My Farm records' : 'यो बाली सिफारिस मेरो खेतको अभिलेखमा सुरक्षित गर्नुहोस्'}
              >
                <Save className="w-3.5 h-3.5 text-emerald-700" />
                <span>{savingPlan ? (lang === 'en' ? 'Saving…' : 'सुरक्षित हुँदैछ…') : (lang === 'en' ? 'Save Plan' : 'योजना सुरक्षित गर्नुहोस्')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveStep(1)}
                className="px-3.5 py-2 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold text-xs flex items-center gap-1 cursor-pointer"
              >
                <span>{lang === 'en' ? 'Edit Parameters' : 'मानहरू सम्पादन गर्नुहोस्'}</span>
              </button>
            </div>
          </div>

          {saveSuccessMsg && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-2xl text-xs text-emerald-900 font-semibold flex items-center gap-2 animate-in fade-in">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{saveSuccessMsg}</span>
            </div>
          )}

          {validationNotice && (
            <div className={`p-4 border rounded-2xl text-xs flex items-start gap-2 ${
              validationNotice.includes('does not meet')
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-sky-50 border-sky-200 text-sky-950'
            }`}>
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{validationNotice}</span>
            </div>
          )}

          {warnings.length > 0 && (
            <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <strong>Limited regional data for these inputs</strong>
              <ul className="list-disc pl-4">{warnings.map(w => <li key={w}>{w}</li>)}</ul>
            </div>
          )}

          {/* Cards List for Top Recommended Crops */}
          <div className="space-y-4">
            {recommendations.map((crop, idx) => {
              const visual = getCropVisual(crop.cropName);
              const isExpanded = !!expandedReasons[crop.cropName];
              const isTopPick = idx === 0;

              return (
                <div
                  key={crop.cropName}
                  className={`bg-white rounded-3xl border p-6 transition-all shadow-xs ${
                    isTopPick
                      ? 'border-emerald-500/70 ring-2 ring-emerald-500/10'
                      : 'border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    {/* Left: Crop Identity with Photo / Illustration Badge */}
                    <div className="flex items-start gap-4">
                      <CropPicture
                        cropName={crop.cropName}
                        rank={crop.rank}
                        className="w-16 h-16 sm:w-20 sm:h-20"
                      />

                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base sm:text-lg font-bold text-stone-900">
                            {localizeCropName(crop.cropName, lang)}
                          </h3>
                          {isTopPick && (
                            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full border border-emerald-200">
                              {lang === 'en' ? 'Top Match' : 'उत्कृष्ट मेल'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-emerald-800 mt-0.5">
                          {crop.nepaliName}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mt-2">
                          <span>{visual.category}</span>
                          <span>·</span>
                          <span>{crop.regionalSuitability}</span>
                          <span>·</span>
                          <span>
                            {lang === 'en' ? 'Duration: ' : 'अवधि: '}
                            {crop.growthDurationDays > 0
                              ? `${crop.growthDurationDays} ${lang === 'en' ? 'days' : 'दिन'}`
                              : lang === 'en' ? 'Not reported' : 'उपलब्ध छैन'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Model ranking score, not a probability */}
                    <div className="flex md:flex-col items-center md:items-end justify-between border-t md:border-t-0 pt-3 md:pt-0 border-stone-100 gap-1 shrink-0">
                      <div className="text-right">
                        <div className="text-2xl font-extrabold text-emerald-800">
                          {crop.suitabilityScore}%
                        </div>
                        <span className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider block">
                          {lang === 'en' ? 'Suitability score' : 'उपयुक्तता अङ्क'}
                        </span>
                      </div>

                      <div className="text-right text-[10px] text-stone-500">
                        {lang === 'en' ? 'Ranking score, not a probability' : 'क्रमाङ्कन अङ्क, सम्भाव्यता होइन'}
                      </div>
                    </div>
                  </div>

                  {/* Key Metrics Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-stone-100 text-xs">
                    <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-100">
                      <span className="text-[10px] text-stone-400 block font-medium">{lang === 'en' ? 'Water Need' : 'पानीको आवश्यकता'}</span>
                      <span className="font-bold text-stone-800 mt-0.5 block">{crop.waterRequirement}</span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-100">
                      <span className="text-[10px] text-stone-400 block font-medium">{lang === 'en' ? 'Est. Yield / Ropani' : 'प्रति रोपनी अनुमानित उत्पादन'}</span>
                      <span className="font-bold text-stone-800 mt-0.5 block">{crop.estimatedYieldPerRopani}</span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-100">
                      <span className="text-[10px] text-stone-400 block font-medium">{lang === 'en' ? 'Soil Status' : 'माटोको अवस्था'}</span>
                      <span className="font-bold text-emerald-700 mt-0.5 block">{crop.soilCompatibility}</span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-100">
                      <span className="text-[10px] text-stone-400 block font-medium">{lang === 'en' ? 'Season Window' : 'खेतीको समय'}</span>
                      <span className="font-bold text-emerald-700 mt-0.5 block">{crop.seasonalSuitability}</span>
                    </div>
                  </div>

                  {/* Primary Agronomic Justification */}
                  <div className="mt-4 p-3.5 bg-[#FAF6EF] rounded-2xl border border-[#E7DECD] text-xs">
                    <div className="font-bold text-stone-800 flex items-center gap-1.5 mb-1">
                      <CheckCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>{t.whyRecommended}</span>
                    </div>
                    <ul className="pl-4 space-y-1 list-disc text-stone-700">
                      {crop.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Forecast context is displayed only after an actual weather response loads. */}
                  <div className="mt-3 p-3 bg-linear-to-r from-sky-50 to-blue-50/50 rounded-2xl border border-sky-150 text-xs">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-bold text-sky-950 flex items-center gap-1.5">
                        <CloudSun className="w-4 h-4 text-sky-600" />
                        <span>
                          {lang === 'en' ? 'Weather information' : 'मौसमको जानकारी'}
                        </span>
                      </span>
                      {liveWeatherSummary && <span className="text-[10px] font-bold text-sky-800 bg-sky-100 px-2 py-0.5 rounded-full">{lang === 'en' ? 'Forecast loaded' : 'पूर्वानुमान लोड भयो'}</span>}
                    </div>
                    <p className="text-stone-700 leading-relaxed text-[11px]">
                      {liveWeatherSummary
                        ? `${liveWeatherSummary.condition}: ${liveWeatherSummary.temperature}°C, ${liveWeatherSummary.humidity}% ${lang === 'en' ? 'humidity' : 'आर्द्रता'}, ${liveWeatherSummary.rain7dMm ?? "—"} mm ${lang === 'en' ? 'forecast rain over 7 days' : '७ दिनको अनुमानित वर्षा'}.`
                        : lang === 'en'
                          ? 'No weather forecast is loaded. This crop result does not include weather alignment.'
                          : 'हाल मौसम पूर्वानुमान लोड गरिएको छैन। यो बाली नतिजामा मौसमको अनुकूलता समावेश छैन।'}
                    </p>
                    <div className="mt-2 text-[10px] text-stone-500">
                      {lang === 'en' ? `Source: ${liveWeatherSummary?.source ?? 'No forecast source loaded'}` : `स्रोत: ${liveWeatherSummary?.source ?? 'पूर्वानुमान स्रोत लोड छैन'}`}
                    </div>
                  </div>

                  {/* Expandable Section: Expert Agronomic Guidance & Critical Risks */}
                  {isExpanded && (
                    <div className="mt-4 space-y-3 pt-3 border-t border-stone-100 text-xs animate-in fade-in">
                      {crop.agronomicTips && crop.agronomicTips.length > 0 && (
                        <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                          <span className="font-bold text-emerald-950 block mb-1">
                            {t.agronomicAdvice}:
                          </span>
                          <ul className="pl-4 list-disc space-y-0.5 text-emerald-900 leading-relaxed">
                            {crop.agronomicTips.map((tip, i) => (
                              <li key={i}>{tip}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {crop.riskFactors && crop.riskFactors.length > 0 && (
                        <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900">
                          <span className="font-bold flex items-center gap-1 mb-1">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                            <span>{t.risksAlerts}:</span>
                          </span>
                          <ul className="pl-4 list-disc space-y-0.5 text-amber-950">
                            {crop.riskFactors.map((w, i) => (
                              <li key={i}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Card Bottom Actions: Expand Toggle & Direct Market Shortcut */}
                  <div className="mt-4 pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => toggleExpand(crop.cropName)}
                      className="text-stone-600 hover:text-stone-900 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <span>
                        {isExpanded
                          ? lang === 'en' ? 'Hide Details' : 'विवरण लुकाउनुहोस्'
                          : lang === 'en' ? 'View Expert Agronomic Guidance' : 'विज्ञ कृषि सल्लाह हेर्नुहोस्'}
                      </span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>

                    {onNavigateToMarket && (
                      <button
                        type="button"
                        onClick={() => onNavigateToMarket(crop.cropName.toLowerCase())}
                        className="text-emerald-800 hover:text-emerald-950 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                      >
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{t.checkMarketForCrop}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Advisory Notice */}
          <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 text-[11px] text-stone-500 leading-relaxed">
            <strong>{t.disclaimerTitle}</strong>{' '}
            {lang === 'en'
              ? 'Ranking uses N, P, K, air temperature, humidity, pH, rainfall and region. Soil texture and season inform profile guidance. Irrigation and planting month do not change the ranking. Verify suitability locally.'
              : 'क्रम निर्धारणमा N, P, K, तापक्रम, आर्द्रता, पीएच, वर्षा र क्षेत्र प्रयोग हुन्छन्। माटोको प्रकार र मौसम सुझावका लागि हुन्। सिँचाइ र रोप्ने महिनाले क्रम बदल्दैनन्। स्थानीय उपयुक्तता जाँच्नुहोस्।'}
          </div>
        </div>
      )}

      {farmerId && (
        <section className="mt-8 space-y-4 rounded-3xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6" aria-labelledby="saved-recommendations-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="saved-recommendations-heading" className="text-lg font-bold text-stone-900">
                {lang === 'en' ? 'Saved recommendation history' : 'सुरक्षित सिफारिस इतिहास'}
              </h2>
              <p className="mt-1 text-xs text-stone-500">
                {lang === 'en'
                  ? 'Review, compare up to two, print, or download recommendations saved to your account.'
                  : 'तपाईंको खातामा सुरक्षित सिफारिस हेर्नुहोस्, दुईवटासम्म तुलना गर्नुहोस्, प्रिन्ट वा डाउनलोड गर्नुहोस्।'}
              </p>
            </div>
            <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-600">
              {savedHistory.length} {lang === 'en' ? 'saved' : 'सुरक्षित'}
            </span>
          </div>

          {historyError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {historyError}
            </div>
          )}

          {historyLoading ? (
            <p className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5 text-center text-sm text-stone-500">
              {lang === 'en' ? 'Loading saved recommendations…' : 'सुरक्षित सिफारिसहरू लोड हुँदैछन्…'}
            </p>
          ) : savedHistory.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5 text-center text-sm text-stone-500">
              {lang === 'en' ? 'No saved crop recommendations yet.' : 'अहिलेसम्म कुनै बाली सिफारिस सुरक्षित गरिएको छैन।'}
            </p>
          ) : (
            <>
              {comparisonIds.length > 0 && (
                <div className="grid gap-3 md:grid-cols-2" aria-label={lang === 'en' ? 'Recommendation comparison' : 'सिफारिस तुलना'}>
                  {comparisonIds.map((id) => {
                    const prediction = savedHistory.find((record) => record.id === id);
                    if (!prediction) return null;
                    return (
                      <div key={id} className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                        <div className="text-sm font-bold text-stone-900">{prediction.title}</div>
                        <div className="mt-1 text-xs text-stone-500">{prediction.district} · {prediction.date}</div>
                        <p className="mt-2 text-xs leading-relaxed text-stone-700">{prediction.summary}</p>
                        <div className="mt-2 text-xs text-emerald-900">
                          <span className="font-semibold">{lang === 'en' ? 'Crops: ' : 'बालीहरू: '}</span>
                          {getSavedCropNames(prediction).join(', ') || (lang === 'en' ? 'Not available' : 'उपलब्ध छैन')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <ul className="space-y-3">
                {savedHistory.map((prediction) => {
                  const cropNames = getSavedCropNames(prediction);
                  return (
                    <li key={prediction.id} className="rounded-2xl border border-stone-200 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-stone-900">{prediction.title}</h3>
                            <span className="text-xs text-stone-500">{prediction.date}</span>
                          </div>
                          <p className="mt-1 text-xs text-stone-500">{prediction.district}</p>
                          <p className="mt-2 text-sm text-stone-700">{prediction.summary}</p>
                          {cropNames.length > 0 && (
                            <p className="mt-2 text-xs text-emerald-900">
                              <span className="font-semibold">{lang === 'en' ? 'Recommended: ' : 'सिफारिस: '}</span>
                              {cropNames.join(', ')}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-2 text-xs font-medium text-stone-700">
                            <input
                              type="checkbox"
                              checked={comparisonIds.includes(prediction.id)}
                              disabled={comparisonIds.length >= 2 && !comparisonIds.includes(prediction.id)}
                              onChange={() => toggleComparison(prediction.id)}
                              aria-label={`${lang === 'en' ? 'Compare' : 'तुलना'} ${prediction.title}`}
                            />
                            {lang === 'en' ? 'Compare' : 'तुलना'}
                          </label>
                          <button
                            type="button"
                            onClick={() => printSavedPlan(prediction)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            {lang === 'en' ? 'Print' : 'प्रिन्ट'}
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadSavedPlan(prediction)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {lang === 'en' ? 'Download' : 'डाउनलोड'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteSavedPlan(prediction.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {lang === 'en' ? 'Delete' : 'मेटाउनुहोस्'}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
};
