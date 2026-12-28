import React, { useState, useEffect } from 'react';
import {
  Satellite,
  Layers,
  Activity,
  RefreshCw,
  AlertTriangle,
  Info,
  Droplets,
  TrendingUp,
  Sparkles,
} from 'lucide-react';
import { NDVIStatusResponse, VegetationCondition } from '../types';
import { Language } from '../data/translations';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';
import { localizeDistrictName, localizeRegion } from '../data/localization';

interface NdviViewProps {
  lang: Language;
  selectedDistrict: string;
  onSelectDistrict: (districtKey: string) => void;
  onNavigateToCropPlan?: () => void;
}

export const NdviView: React.FC<NdviViewProps> = ({
  lang,
  selectedDistrict,
  onSelectDistrict,
  onNavigateToCropPlan,
}) => {
  const [ndviData, setNdviData] = useState<NDVIStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [ndviError, setNdviError] = useState<string | null>(null);
  const [selectedMunicipality] = useState<string>('Main Ward Agro Zone');

  const activeDistrictInfo = NEPAL_DISTRICT_PRESETS[selectedDistrict] || NEPAL_DISTRICT_PRESETS.chitwan;
  const latestObservation = ndviData?.historicalTrend.at(-1);

  // Fetch NDVI data from backend API
  const fetchNdvi = async (districtKey: string) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/ndvi/status?district=${districtKey}&municipality=${encodeURIComponent(selectedMunicipality)}`);
      const data = await res.json();
      if (!res.ok || !data.success || !data.data) {
        throw new Error(data.error || 'Live satellite NDVI is unavailable');
      }
      setNdviData(data.data);
      setNdviError(null);
    } catch (error: unknown) {
      setNdviData(null);
      setNdviError(error instanceof Error ? error.message : 'Live satellite NDVI is unavailable');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNdvi(selectedDistrict);
  }, [selectedDistrict]);

  // Color helper based on NDVI value
  const getNdviColor = (val: number) => {
    if (val >= 0.6) return 'text-emerald-700 bg-emerald-100 border-emerald-300';
    if (val >= 0.4) return 'text-green-700 bg-green-100 border-green-300';
    if (val >= 0.2) return 'text-amber-700 bg-amber-100 border-amber-300';
    return 'text-rose-700 bg-rose-100 border-rose-300';
  };

  const getConditionNepali = (cond: VegetationCondition) => {
    switch (cond) {
      case 'Dense Healthy Canopy':
        return 'सघन र स्वस्थ हरियो बाली (Dense Canopy)';
      case 'Moderate Green Cover':
        return 'मध्यम हरियो बाली आवरण (Moderate Cover)';
      case 'Sparse / Stressed Vegetation':
        return 'कमजोर वा पातलो बाली (Sparse / Stressed)';
      case 'Bare Soil / Low Biomass':
        return 'बाँझो माटो वा कम जैविक वस्तु (Bare Soil)';
      default:
        return 'पानी वा धापिलो क्षेत्र';
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header Banner */}
      <div className="bg-linear-to-br from-[#0f2e20] via-[#1b4332] to-[#2d6a4f] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden border border-emerald-800/40">
        <div className="absolute right-0 top-0 translate-x-12 -translate-y-8 w-64 h-64 bg-emerald-400/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-widest bg-emerald-800/90 text-emerald-200 px-3 py-0.5 rounded-full border border-emerald-500/40 flex items-center gap-1.5">
                <Satellite className="w-3.5 h-3.5 text-emerald-300" />
                <span>{lang === 'en' ? 'Satellite data source status' : 'उपग्रह तथ्याङ्क स्रोत अवस्था'}</span>
              </span>
              <span className="text-[11px] bg-amber-400/20 text-amber-200 border border-amber-400/30 px-2.5 py-0.5 rounded-full font-bold">
                {ndviData?.spatialResolution || (lang === 'en' ? 'Not connected' : 'जडान छैन')}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
              <Layers className="w-7 h-7 text-emerald-400" />
              <span>{lang === 'en' ? 'NDVI Agricultural Monitoring' : 'NDVI उपग्रह आधारित बाली अनुगमन'}</span>
            </h1>

            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
              {lang === 'en'
                ? 'Normalized Difference Vegetation Index (NDVI) measures chlorophyll absorption and mesophyll cell reflection via multispectral satellite imagery to detect crop health, biomass vigor, and moisture stress.'
                : 'उपग्रहबाट संकलन गरिने इन्फ्रारेड र रातो प्रकाशको अनुपात नापेर खेतको हरियाली, बालीको वृद्धि र खडेरीको प्रभाव पत्ता लगाउने वैज्ञानिक प्रणाली।'}
            </p>
          </div>

          {/* District Selector & Refresh */}
          <div className="bg-black/30 backdrop-blur-md rounded-2xl p-4 border border-white/10 shrink-0 space-y-3 min-w-60">
            <div className="text-[11px] font-bold text-emerald-200 flex items-center justify-between">
              <span>{lang === 'en' ? 'Target Farm Location:' : 'खेतको स्थान:'}</span>
              <button
                type="button"
                onClick={() => fetchNdvi(selectedDistrict)}
                disabled={isLoading}
                className="text-emerald-300 hover:text-white p-1 rounded-md transition-colors cursor-pointer"
                title={lang === 'en' ? 'Refresh Satellite Observation' : 'उपग्रह अवलोकन अद्यावधिक गर्नुहोस्'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <select
              value={selectedDistrict}
              onChange={(e) => onSelectDistrict(e.target.value)}
              className="w-full text-xs font-bold text-white bg-white/10 p-2.5 rounded-xl border border-white/20 focus:outline-none focus:ring-2 focus:ring-emerald-400 cursor-pointer"
            >
              {Object.entries(NEPAL_DISTRICT_PRESETS).map(([key, item]) => (
                <option key={key} value={key} className="text-stone-900 font-semibold">
                  {localizeDistrictName(item.name, lang)} ({localizeRegion(item.region, lang)})
                </option>
              ))}
            </select>

            <div className="text-[11px] text-emerald-300/80 flex items-center justify-between pt-1 border-t border-white/10">
              <span>{lang === 'en' ? 'Observation:' : 'अवलोकन:'} {ndviData?.observationDate || '—'}</span>
              <span>{lang === 'en' ? 'Cloud:' : 'बादल:'} {ndviData ? `${ndviData.cloudCoveragePct}%` : '—'}</span>
            </div>
          </div>
        </div>
      </div>

      {ndviError && (
        <div role="status" className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-sm text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{lang === 'en' ? ndviError : 'प्रत्यक्ष उपग्रह NDVI उपलब्ध छैन। उपग्रह तथ्याङ्क प्रदायक कन्फिगर गरिएको छैन।'}</span>
        </div>
      )}

      {/* Main NDVI Metrics & Gauge Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Interactive NDVI Value & Condition Card */}
        <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between text-xs text-stone-500 font-bold mb-2">
              <span>{lang === 'en' ? 'Current Canopy Index' : 'हालको बाली सूचकांक'}</span>
              <span className="text-[10px] bg-stone-100 text-stone-600 px-2 py-0.5 rounded-md font-mono">
                {lang === 'en' ? 'Formula' : 'सूत्र'}: (NIR - Red)/(NIR + Red)
              </span>
            </div>

            <div className="flex items-baseline gap-3 my-2">
              <span className="text-5xl font-black text-stone-900 tracking-tight">
                {ndviData ? `${ndviData.currentNDVI >= 0 ? '+' : ''}${ndviData.currentNDVI.toFixed(2)}` : '—'}
              </span>
              {ndviData && (
                <span className={`text-xs font-extrabold px-3 py-1 rounded-full border ${getNdviColor(ndviData.currentNDVI)}`}>
                  {lang === 'ne' ? getConditionNepali(ndviData.condition) : ndviData.condition}
                </span>
              )}
            </div>

            <div className="text-xs text-stone-600 font-medium mt-1">
              {lang === 'en'
                ? `Location: ${activeDistrictInfo.name} (${activeDistrictInfo.region} Agro-ecological belt)`
                : `स्थान: ${localizeDistrictName(activeDistrictInfo.name, lang)} (${localizeRegion(activeDistrictInfo.region, lang)} क्षेत्र)`}
            </div>
          </div>

          {/* Color Ramp Spectrum Bar */}
          <div className="space-y-1.5 pt-2 border-t border-stone-100">
            <div className="flex justify-between text-[10px] font-bold text-stone-500">
              <span>-0.1 ({lang === 'en' ? 'Water' : 'पानी'})</span>
              <span>0.2 ({lang === 'en' ? 'Bare Soil' : 'खाली माटो'})</span>
              <span>0.5 ({lang === 'en' ? 'Moderate' : 'मध्यम'})</span>
              <span>0.8+ ({lang === 'en' ? 'Lush Canopy' : 'घना हरियो बाली'})</span>
            </div>

            {/* Gradient bar with needle indicator */}
            <div className="relative h-4 rounded-full bg-linear-to-r from-blue-400 via-amber-300 to-emerald-700 shadow-inner">
              {ndviData && (
                <div
                  className="absolute top-0 bottom-0 w-1.5 bg-stone-900 border border-white rounded-full shadow-md"
                  style={{
                    left: `${Math.min(95, Math.max(5, ((ndviData.currentNDVI + 0.1) / 1.1) * 100))}%`,
                  }}
                />
              )}
            </div>

            <p className="text-[11px] text-stone-500 pt-1">
              {lang === 'en'
                ? 'Values above 0.60 indicate active photosynthetic vigor and dense crop canopy.'
                : '०.६० भन्दा माथिको मानले बाली धेरै हरियो र स्वस्थ रहेको जनाउँछ।'}
            </p>
          </div>

          {/* Agronomic Interpretation Callout */}
          <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs space-y-1">
            <div className="font-bold text-emerald-950 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
              <span>{lang === 'en' ? 'Field Assessment:' : 'खेतको अवस्था विश्लेषण:'}</span>
            </div>
            <p className="text-emerald-900 leading-relaxed text-[11px]">
              {lang === 'en'
                ? (ndviData?.agronomicInterpretationEn || 'No satellite observation is available for this location.')
                : (ndviData?.agronomicInterpretationNp || 'यस स्थानका लागि उपग्रह अवलोकन उपलब्ध छैन।')}
            </p>
          </div>
        </div>

        {/* Center: Multispectral Sensor Breakdown */}
        <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between text-xs text-stone-500 font-bold">
            <span className="flex items-center gap-1.5 text-stone-900">
              <Activity className="w-4 h-4 text-emerald-700" />
              <span>{lang === 'en' ? 'Spectral Bands Breakdown' : 'स्पेक्ट्रल ब्यान्ड विवरण'}</span>
            </span>
            <span className="text-[10px] text-stone-400">{ndviData?.satelliteSource || (lang === 'en' ? 'No data source' : 'तथ्याङ्क स्रोत छैन')}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Red Band */}
            <div className="p-3.5 bg-rose-50/70 rounded-2xl border border-rose-200">
              <div className="text-[11px] font-bold text-rose-800 mb-1">
                {lang === 'en' ? 'Band 4 (Red / 665nm)' : 'ब्यान्ड ४ (रातो प्रकाश)'}
              </div>
              <div className="text-xl font-black text-rose-950">
                {latestObservation ? `${(latestObservation.redBandReflectance * 100).toFixed(1)}%` : '—'} <span className="text-xs font-semibold text-rose-600">{lang === 'en' ? 'Reflectance' : 'परावर्तन'}</span>
              </div>
              <div className="text-[10px] text-rose-700 mt-1">
                {lang === 'en' ? 'Strong absorption by leaf chlorophyll' : 'क्लोरोफिलले अधिकांश रातो प्रकाश सोस्छ'}
              </div>
            </div>

            {/* NIR Band */}
            <div className="p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-200">
              <div className="text-[11px] font-bold text-emerald-800 mb-1">
                {lang === 'en' ? 'Band 8 (NIR / 842nm)' : 'ब्यान्ड ८ (इन्फ्रारेड)'}
              </div>
              <div className="text-xl font-black text-emerald-950">
                {latestObservation ? `${(latestObservation.nirBandReflectance * 100).toFixed(1)}%` : '—'} <span className="text-xs font-semibold text-emerald-600">{lang === 'en' ? 'Reflectance' : 'परावर्तन'}</span>
              </div>
              <div className="text-[10px] text-emerald-700 mt-1">
                {lang === 'en' ? 'High reflection from cellular mesophyll' : 'स्वस्थ पातको कोषले धेरै परावर्तन गर्छ'}
              </div>
            </div>

            {/* Soil Moisture Proxy */}
            <div className="p-3.5 bg-sky-50/70 rounded-2xl border border-sky-200">
              <div className="text-[11px] font-bold text-sky-800 mb-1">
                {lang === 'en' ? 'Canopy Moisture Proxy' : 'बालीमा चिस्यान'}
              </div>
              <div className="text-xl font-black text-sky-950 flex items-center gap-1">
                <Droplets className="w-4 h-4 text-sky-600" />
                <span>{latestObservation ? `${latestObservation.soilMoistureProxyPct}%` : '—'}</span>
              </div>
              <div className="text-[10px] text-sky-700 mt-1">
                {lang === 'en' ? 'Optimal cell turgidity' : 'पर्याप्त चिस्यान स्थिति'}
              </div>
            </div>

            {/* Drought Stress Risk */}
            <div className="p-3.5 bg-amber-50/70 rounded-2xl border border-amber-200">
              <div className="text-[11px] font-bold text-amber-800 mb-1">
                {lang === 'en' ? 'Drought Stress Risk' : 'खडेरीको जोखिम'}
              </div>
              <div className="text-xl font-black text-amber-950">
                {ndviData?.droughtStressRisk || '—'} <span className="text-xs font-semibold text-emerald-600">{ndviData ? '✓' : ''}</span>
              </div>
              <div className="text-[10px] text-amber-700 mt-1">
                {lang === 'en' ? 'No water deficit detected' : 'पानीको तनाव छैन'}
              </div>
            </div>
          </div>

          <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 text-[11px] text-stone-600 space-y-1">
            <div className="font-bold text-stone-800 flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-stone-500" />
              <span>{lang === 'en' ? 'Academic Principle (PPF Phase 12):' : 'शैक्षिक सिद्धान्त:'}</span>
            </div>
            <p>
              {lang === 'en'
                ? 'Healthy vegetation absorbs visible red light for photosynthesis while cell walls scatter near-infrared radiation. A wide difference yields a high NDVI score (+0.6 to +0.9).'
                : 'स्वस्थ बालीले प्रकाश संश्लेषणका लागि रातो प्रकाश सोस्छ र इन्फ्रारेड किरण फिर्ता पठाउँछ। यसले गर्दा NDVI सूचकांक धनात्मक र उच्च हुन्छ।'}
            </p>
          </div>
        </div>

        {/* Right: 6-Month Historical NDVI Trend Chart */}
        <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between text-xs text-stone-500 font-bold">
            <span className="flex items-center gap-1.5 text-stone-900">
              <TrendingUp className="w-4 h-4 text-emerald-700" />
              <span>{lang === 'en' ? '6-Month Vegetative Cycle' : '६ महिनाको बाली वृद्धि चक्र'}</span>
            </span>
            <span className="text-[10px] text-stone-400">
              {ndviData?.historicalTrend.length ? `${ndviData.historicalTrend[0].date} - ${ndviData.observationDate}` : (lang === 'en' ? 'No observations' : 'अवलोकन छैन')}
            </span>
          </div>

          {/* Simple Clean Bar/Line Visualization */}
          <div className="space-y-3 pt-2">
            {ndviData?.historicalTrend.map((pt, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-600 font-medium">
                    {pt.date.split('-').slice(1).join('/')}
                  </span>
                  <span className="font-extrabold text-stone-900 font-mono">
                    +{pt.ndviValue.toFixed(2)}
                  </span>
                </div>
                <div className="h-2 w-full bg-stone-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-linear-to-r from-emerald-500 to-green-600 rounded-full transition-all duration-500"
                    style={{ width: `${Math.round(pt.ndviValue * 100)}%` }}
                  />
                </div>
              </div>
            ))}
            {!ndviData?.historicalTrend.length && (
              <p className="text-xs text-stone-500">
                {lang === 'en' ? 'Historical satellite observations will appear after a provider is configured.' : 'प्रदायक कन्फिगर गरेपछि ऐतिहासिक उपग्रह अवलोकन देखिनेछ।'}
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
            <span>{ndviData ? `${ndviData.historicalTrend.length} ${lang === 'en' ? 'observations' : 'अवलोकन'}` : (lang === 'en' ? 'Satellite data unavailable' : 'उपग्रह तथ्याङ्क उपलब्ध छैन')}</span>
            {onNavigateToCropPlan && (
              <button
                type="button"
                onClick={onNavigateToCropPlan}
                className="text-emerald-800 font-bold hover:underline cursor-pointer"
              >
                {lang === 'en' ? 'Plan Next Crop →' : 'नयाँ बाली योजना →'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
