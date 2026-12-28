import React, { useState, useEffect } from 'react';
import {
  Sprout,
  TrendingUp,
  CloudSun,
  MapPin,
  Clock,
  ArrowRight,
  Droplets,
  Thermometer,
  Sparkles,
  ChevronRight,
  Lightbulb,
  CheckCircle2,
  Circle,
  CalendarCheck,
  RotateCcw,
  Check,
  Wheat,
  Cpu,
  Users,
} from 'lucide-react';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';
import { Language, TRANSLATIONS } from '../data/translations';
import { getCropVisual } from '../data/crop_assets';
import { CropPicture } from './CropPicture';
import { ActiveTabType } from './Navbar';
import { AppUser, CropRecommendationItem, ForecastResponse, WeatherForecastData } from '../types';
import { getAgroWeatherForecast } from '../services/weather_service';

export type TaskStage = 'planting' | 'watering' | 'harvest';

export interface FarmTaskItem {
  id: string;
  cropId: string;
  cropNameEn: string;
  cropNameNp: string;
  stage: TaskStage;
  titleEn: string;
  titleNp: string;
  timingEn: string;
  timingNp: string;
  actionEn: string;
  actionNp: string;
  priority: 'high' | 'normal';
}

const STORAGE_KEY_TASKS = 'agrisense_farm_tasks_completed';
const MARKET_HIGHLIGHT_IDS = ['tomato-big', 'potato-red', 'onion-green', 'cauli-local'];

interface MarketHighlight {
  id: string;
  name: string;
  nepaliName: string;
  latestPrice: number;
  latestDate: string;
  unit: string;
}

export const FARM_TASKS_DATA: FarmTaskItem[] = [
  // --- RICE / PADDY TASKS ---
  {
    id: 'rice-seedbed-prep',
    cropId: 'rice',
    cropNameEn: 'Rice (Paddy)',
    cropNameNp: 'धान (Paddy)',
    stage: 'planting',
    titleEn: 'Seed Selection & Wet Nursery Preparation',
    titleNp: 'बीउ उपचार र हिलो ब्याड तयारी',
    timingEn: 'Week 1 - 2 (Nursery)',
    timingNp: 'पहिलो हप्ता (ब्याड)',
    actionEn: 'Treat certified seed with warm salt water flotation to remove empty husk. Sow sprouted seeds on raised pulverized nursery beds.',
    actionNp: 'खोक्रो बीउ छुट्याउन नुन पानीको घोलमा उभाउनुहोस्। टुसाएको बीउलाई राम्रोसँग हिलो बनाएको ब्याडमा समान रूपमा छर्नुहोस्।',
    priority: 'high',
  },
  {
    id: 'rice-transplanting',
    cropId: 'rice',
    cropNameEn: 'Rice (Paddy)',
    cropNameNp: 'धान (Paddy)',
    stage: 'planting',
    titleEn: 'Line Transplanting (2-3 Seedlings/Hill)',
    titleNp: 'लाइनमा बेर्ना सार्ने (प्रति गाँज २-३ बेर्ना)',
    timingEn: 'Day 21 - 25 Seedlings',
    timingNp: '२१ देखि २५ दिने बेर्ना',
    actionEn: 'Transplant 21-25 day seedlings in straight rows (20cm × 15cm). Ensures sunlight penetration and simplifies mechanical weeding.',
    actionNp: '२१ देखि २५ दिनको कलिलो बेर्ना २०×१५ से.मी. को फरकमा लाइन मिलाएर रोप्नुहोस्। यसले गोडमेल गर्न र घाम लाग्न सजिलो बनाउँछ।',
    priority: 'high',
  },
  {
    id: 'rice-water-tillering',
    cropId: 'rice',
    cropNameEn: 'Rice (Paddy)',
    cropNameNp: 'धान (Paddy)',
    stage: 'watering',
    titleEn: 'Maintain 2-3 cm Standing Water at Tillering',
    titleNp: 'गाँज आउने बेला खेतमा २-३ से.मी. पानी कायम राख्ने',
    timingEn: 'Day 20 - 45 After Transplant',
    timingNp: 'रोपेको २०-४५ दिन (टुसाउने बेला)',
    actionEn: 'Critical water stage: Keep 2-3 cm standing water during maximum tillering and panicle initiation. Water deficit here reduces yield by over 30%.',
    actionNp: 'गाँज आउने र गर्भधारण हुने समयमा खेतमा २-३ सेन्टिमिटर पानी सुक्न नदिनुहोस्। यो बेला खडेरी परेमा ३०% सम्म उब्जनी घट्न सक्छ।',
    priority: 'high',
  },
  {
    id: 'rice-harvest-drain',
    cropId: 'rice',
    cropNameEn: 'Rice (Paddy)',
    cropNameNp: 'धान (Paddy)',
    stage: 'harvest',
    titleEn: 'Drain Water 10 Days Before Harvest & Cut at 85% Golden',
    titleNp: 'कटानीभन्दा १० दिनअघि पानी सुकाउने र ८५% पहेँलो भएपछि काट्ने',
    timingEn: '10-14 Days Pre-Harvest (Day 115-125)',
    timingNp: 'बाली काट्नुभन्दा १०-१४ दिन अघि',
    actionEn: 'Drain standing field water completely 10-12 days before cutting. Harvest when 85% of grains turn straw-golden to prevent shattering losses.',
    actionNp: 'बाली काट्नु १०-१२ दिन अघि खेतको सबै पानी निकास गर्नुहोस्। बालाको ८०-८५% दाना पहेँलो भई पाकेपछि झर्नुअघि नै दाउनी गर्नुहोस्।',
    priority: 'normal',
  },

  // --- POTATO RED TASKS ---
  {
    id: 'potato-chitting-ridge',
    cropId: 'potato-red',
    cropNameEn: 'Potato Red',
    cropNameNp: 'आलु रातो',
    stage: 'planting',
    titleEn: 'Tuber Chitting & Ridge Planting (60cm Spacing)',
    titleNp: 'टुसाएको बीउ आलु र ड्याङ (Ridge) बनाउने',
    timingEn: 'Planting Week 1',
    timingNp: 'रोप्ने पहिलो हप्ता',
    actionEn: 'Pre-sprout 40-50g seed tubers in indirect sunlight. Plant along 60cm wide ridges at 20cm tuber spacing with organic manure.',
    actionNp: '४०-५० ग्रामका टुसाएका स्वस्थ बीउ आलुलाई छाँयामा राखेर हरियो टुसा बनाउनुहोस्। ६० से.मी. फरकको ड्याङमा २० से.मी. को दुरीमा रोप्नुहोस्।',
    priority: 'high',
  },
  {
    id: 'potato-tuber-watering',
    cropId: 'potato-red',
    cropNameEn: 'Potato Red',
    cropNameNp: 'आलु रातो',
    stage: 'watering',
    titleEn: 'Furrow Irrigation at Tuber Initiation & Bulking',
    titleNp: 'दाना लाग्ने र फुल्ने बेला ड्याङको कुलेसोमा सिँचाइ',
    timingEn: 'Day 30 - 65 (Critical Bulking)',
    timingNp: 'रोपेको ३० देखि ६५ दिन',
    actionEn: 'Irrigate via furrows without submerging ridge tops. Moisture stress causes misshapen or cracked tubers; withhold water 10 days before harvest.',
    actionNp: 'आलुको ड्याङ नडुब्ने गरी कुलेसोबाट सिँचाइ गर्नुहोस्। माटो धेरै सुक्खा र धेरै चिसो हुनाले आलु फुट्ने जोखिम हुन्छ।',
    priority: 'high',
  },
  {
    id: 'potato-dehaulm-curing',
    cropId: 'potato-red',
    cropNameEn: 'Potato Red',
    cropNameNp: 'आलु रातो',
    stage: 'harvest',
    titleEn: 'Dehaulming (Cut Vines) & 10-Day Skin Curing',
    titleNp: 'मुन्टा काट्ने (Dehaulming) र १० दिन छाँयामा क्युरिङ',
    timingEn: 'Day 85 - 95 (10 Days Before Digging)',
    timingNp: 'खनन गर्नुभन्दा १० दिन अघि',
    actionEn: 'Cut stems at ground level 8-10 days before harvest to harden the tuber skin. Cure harvested tubers in a cool, dark room for long shelf life.',
    actionNp: 'खनन गर्नुभन्दा ८-१० दिन अघि जमिनबाट मुन्टा काटिदिनुहोस्, जसले गर्दा आलुको बोक्रा कडा हुन्छ। खनेपछि १० दिन छाँयामा सुकाएर भण्डारण गर्नुहोस्।',
    priority: 'high',
  },

  // --- TOMATO BIG TASKS ---
  {
    id: 'tomato-nursery-transplant',
    cropId: 'tomato-big',
    cropNameEn: 'Tomato Big (Nepali)',
    cropNameNp: 'गोलभेंडा ठूलो',
    stage: 'planting',
    titleEn: 'Ridge Transplanting & Staking Support Setup',
    titleNp: 'ड्याङमा बेर्ना सार्ने र बाँसको टेको लगाउने',
    timingEn: 'Week 3 - 4 (Evening Sowing)',
    timingNp: 'साँझपख बेर्ना सार्ने',
    actionEn: 'Transplant healthy 4-leaf seedlings in the late afternoon on raised beds (60cm × 45cm). Erect bamboo stakes early to support vines.',
    actionNp: '४-५ पात भएका बलिया बेर्नाहरू साँझपख ६०×४५ से.मी. को ड्याङमा सार्नुहोस्। बोट ढल्न र पात भुइँमा छोएर रोग लाग्न नदिन बाँसको टेको दिनुहोस्।',
    priority: 'high',
  },
  {
    id: 'tomato-irrigation-flowering',
    cropId: 'tomato-big',
    cropNameEn: 'Tomato Big (Nepali)',
    cropNameNp: 'गोलभेंडा ठूलो',
    stage: 'watering',
    titleEn: 'Basal Furrow/Drip Watering at Flowering Stage',
    titleNp: 'फूल फुल्दा फेदमा मात्र सिँचाइ (पात नभिजाउने)',
    timingEn: 'Flowering & Early Fruit Set',
    timingNp: 'फूल फुल्ने र फल लाग्ने बेला',
    actionEn: 'Water regularly at ground level using drip or shallow furrows. Avoid overhead splashing on foliage to prevent fungal blight.',
    actionNp: 'फेदमा मात्र कुलेसो वा थोपा विधिबाट पानी दिनुहोस्। पातमा पानी छर्किंदा डढुवा (Blight) रोग फैलिने खतरा हुन्छ।',
    priority: 'normal',
  },
  {
    id: 'tomato-harvest-breaker',
    cropId: 'tomato-big',
    cropNameEn: 'Tomato Big (Nepali)',
    cropNameNp: 'गोलभेंडा ठूलो',
    stage: 'harvest',
    titleEn: 'Harvest at Breaker Stage (Pinkish Blush) for Market',
    titleNp: 'कालीमाटी बजारका लागि रङ बदलिँदो (Breaker) अवस्थामा टिप्ने',
    timingEn: 'Day 70 - 85 (Morning Harvest)',
    timingNp: 'बिहानको चिसो समयमा',
    actionEn: 'Pick tomatoes when bottom begins turning pale pink/yellow (breaker stage). Increases transport durability and reduces post-harvest rot.',
    actionNp: 'टाढाको बजार पठाउन फलको तल्लो भाग हल्का गुलाबी र पहेँलो हुन थालेपछि बिहानको चिसोमा टिप्नुहोस्। यसले ढुवानीमा फल कुहिन दिँदैन।',
    priority: 'normal',
  },

  // --- MAIZE / CORN TASKS ---
  {
    id: 'maize-sowing-ridge',
    cropId: 'maize',
    cropNameEn: 'Maize (Corn)',
    cropNameNp: 'मकै (Maize)',
    stage: 'planting',
    titleEn: 'Ridge Line Sowing & Basal DAP Placement',
    titleNp: 'लाइनमा बीउ रोप्ने र डीएपी मल राख्ने',
    timingEn: 'Pre-Monsoon / Week 1',
    timingNp: 'पहिलो हप्ता (बीउ रोप्ने)',
    actionEn: 'Sow 1-2 seeds per hole at 60cm row and 25cm plant spacing. Place DAP 5cm away from seed to prevent chemical burn.',
    actionNp: '६० से.मी. लाइन र २५ से.मी. बोटको दुरीमा १-२ दाना बीउ रोप्नुहोस्। बीउ भन्दा ५ से.मी. पर डीएपी र पोटास मलको पहिलो मात्रा दिनुहोस्।',
    priority: 'normal',
  },
  {
    id: 'maize-water-tasseling',
    cropId: 'maize',
    cropNameEn: 'Maize (Corn)',
    cropNameNp: 'मकै (Maize)',
    stage: 'watering',
    titleEn: 'Critical Watering at Tasseling & Silking Stage',
    titleNp: 'चमर र जुँगा आउने बेला अनिवार्य सिँचाइ',
    timingEn: 'Day 50 - 65 (Silking Window)',
    timingNp: 'रोपेको ५०-६५ दिन (जुँगा आउँदा)',
    actionEn: 'Moisture deficit during pollination causes poor kernel filling and loose cobs. Ensure soil stays moist during silking.',
    actionNp: 'मकैमा जुँगा र चमर आउने समयमा खडेरी परेमा घोगामा दाना लाग्दैन। यो संवेदनशील समयमा खेतमा सिँचाइ अनिवार्य गर्नुहोस्।',
    priority: 'high',
  },
  {
    id: 'maize-harvest-drying',
    cropId: 'maize',
    cropNameEn: 'Maize (Corn)',
    cropNameNp: 'मकै (Maize)',
    stage: 'harvest',
    titleEn: 'Harvest at Black Layer Formation & Sun-Dry Cobs',
    titleNp: 'कालो चिन्ह (Black Layer) देखिनासाथ घोगा टिप्ने र सुकाउने',
    timingEn: 'Day 105 - 115 (Dry Bracts)',
    timingNp: 'घोगाको खोस्टा सुकेपछि',
    actionEn: 'Harvest when outer husk leaves turn dry papery and black layer forms at grain base. Sun-dry immediately to reduce moisture under 14%.',
    actionNp: 'मकैको खोस्टा खैरो भएर सुकेपछि र दानाको फेदमा कालो चिन्ह देखिएपछि घोगा भाँच्नुहोस् र तत्काल त्रिपालमा घाममा सुकाउनुहोस्।',
    priority: 'normal',
  },
];


interface HomeDashboardProps {
  lang: Language;
  selectedDistrict: string;
  onSelectDistrict: (districtKey: string) => void;
  onNavigate: (tab: ActiveTabType) => void;
  onSelectCommodityForMarket?: (commodityId: string) => void;
  currentUser?: AppUser | null;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  lang,
  selectedDistrict,
  onSelectDistrict,
  onNavigate,
  onSelectCommodityForMarket,
  currentUser,
}) => {
  const t = TRANSLATIONS[lang];
  const activeDistrictInfo = NEPAL_DISTRICT_PRESETS[selectedDistrict] || NEPAL_DISTRICT_PRESETS.chitwan;
  const [marketHighlights, setMarketHighlights] = useState<MarketHighlight[]>([]);
  const [marketHighlightsError, setMarketHighlightsError] = useState<string | null>(null);
  const [marketForecasts, setMarketForecasts] = useState<Record<string, ForecastResponse>>({});
  const [weatherSnapshot, setWeatherSnapshot] = useState<WeatherForecastData | null>(null);
  const [weatherSnapshotError, setWeatherSnapshotError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/market/commodities')
      .then(async (response) => {
        if (!response.ok) throw new Error(`Market data request failed (HTTP ${response.status})`);
        const result = await response.json();
        if (!result.success || !Array.isArray(result.commodities)) {
          throw new Error('Market data response was invalid');
        }
        return result.commodities as MarketHighlight[];
      })
      .then((commodities) => {
        if (!active) return;
        const byId = new Map(commodities.map((commodity) => [commodity.id, commodity]));
        setMarketHighlights(
          MARKET_HIGHLIGHT_IDS.flatMap((id) => {
            const commodity = byId.get(id);
            return commodity ? [commodity] : [];
          }),
        );
        setMarketHighlightsError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        console.error('[HomeDashboard] Failed to load market highlights:', message);
        setMarketHighlightsError(message);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled(
      MARKET_HIGHLIGHT_IDS.map(async (commodityId) => {
        const response = await fetch(`/api/market/forecast/${encodeURIComponent(commodityId)}`);
        if (!response.ok) throw new Error(`Market forecast request failed (HTTP ${response.status})`);
        const result = await response.json();
        if (!result.success || !Array.isArray(result.data?.forecasts)) {
          throw new Error('Market forecast response was invalid');
        }
        return [commodityId, result.data as ForecastResponse] as const;
      }),
    ).then((results) => {
      if (!active) return;
      const forecasts: Record<string, ForecastResponse> = {};
      for (const result of results) {
        if (result.status === 'fulfilled') {
          forecasts[result.value[0]] = result.value[1];
        } else {
          console.warn('[HomeDashboard] A market forecast is unavailable:', result.reason);
        }
      }
      setMarketForecasts(forecasts);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/weather/forecast?locationId=${encodeURIComponent(selectedDistrict)}&refresh=false`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Weather forecast request failed (HTTP ${response.status})`);
        return (await response.json()) as WeatherForecastData;
      })
      .catch(async (error: unknown) => {
        try {
          return await getAgroWeatherForecast(selectedDistrict);
        } catch (fallbackError: unknown) {
          console.error('[HomeDashboard] Weather forecast unavailable:', fallbackError);
          throw error;
        }
      })
      .then((data) => {
        if (!active) return;
        setWeatherSnapshot(data);
        setWeatherSnapshotError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setWeatherSnapshot(null);
        setWeatherSnapshotError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
    };
  }, [selectedDistrict]);

  const [topSeasonalCrops, setTopSeasonalCrops] = useState<CropRecommendationItem[]>([]);
  const [cropPreviewError, setCropPreviewError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const inputs = activeDistrictInfo;
    fetch('/api/crops/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nitrogen: inputs.defaultNPK.n,
        phosphorus: inputs.defaultNPK.p,
        potassium: inputs.defaultNPK.k,
        ph: inputs.defaultNPK.ph,
        soilType: inputs.predominantSoil,
        temperature: inputs.avgTemp,
        humidity: inputs.avgHumidity,
        rainfall: Math.min(300, Math.round(inputs.annualRainfall / 4)),
        region: inputs.region,
        season: 'Kharif (Monsoon/Summer)',
        irrigation: 'Full Irrigation',
        district: inputs.name,
      }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Crop recommendation request failed (HTTP ${response.status})`);
        const result = await response.json();
        if (!result.success || !Array.isArray(result.topRecommendations)) {
          throw new Error('Crop recommendation response was invalid');
        }
        return result.topRecommendations as CropRecommendationItem[];
      })
      .then((recommendations) => {
        if (!active) return;
        setTopSeasonalCrops(recommendations.slice(0, 3));
        setCropPreviewError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        console.error('[HomeDashboard] Failed to load crop recommendations:', message);
        setCropPreviewError(message);
      });

    return () => {
      active = false;
    };
  }, [selectedDistrict]);

  // Upcoming farm tasks state & persistence
  const [activeStageFilter, setActiveStageFilter] = useState<'all' | TaskStage>('all');
  const [activeCropFilter, setActiveCropFilter] = useState<string>('all');
  const [completedTaskIds, setCompletedTaskIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_TASKS);
      return saved ? JSON.parse(saved) : ['rice-seedbed-prep', 'potato-chitting-ridge'];
    } catch {
      return ['rice-seedbed-prep', 'potato-chitting-ridge'];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_TASKS, JSON.stringify(completedTaskIds));
    } catch {
      // storage unavailable
    }
  }, [completedTaskIds]);

  const handleToggleTask = (taskId: string) => {
    setCompletedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const handleResetTasks = () => {
    setCompletedTaskIds([]);
  };

  const filteredTasks = FARM_TASKS_DATA.filter((task) => {
    const stageMatch = activeStageFilter === 'all' || task.stage === activeStageFilter;
    const cropMatch = activeCropFilter === 'all' || task.cropId === activeCropFilter;
    return stageMatch && cropMatch;
  });

  const handleMarkAllFilteredDone = () => {
    const ids = filteredTasks.map((t) => t.id);
    setCompletedTaskIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const completedCount = FARM_TASKS_DATA.filter((t) => completedTaskIds.includes(t.id)).length;
  const progressPercent = Math.round((completedCount / FARM_TASKS_DATA.length) * 100);

  const stageCounts = {
    all: FARM_TASKS_DATA.length,
    planting: FARM_TASKS_DATA.filter((t) => t.stage === 'planting').length,
    watering: FARM_TASKS_DATA.filter((t) => t.stage === 'watering').length,
    harvest: FARM_TASKS_DATA.filter((t) => t.stage === 'harvest').length,
  };

  const cropFilterOptions = [
    { id: 'all', label: t.allCrops, emoji: '🌱' },
    { id: 'rice', label: lang === 'en' ? 'Rice (Paddy)' : 'धान (Paddy)', emoji: '🌾' },
    { id: 'potato-red', label: lang === 'en' ? 'Potato Red' : 'आलु रातो', emoji: '🥔' },
    { id: 'tomato-big', label: lang === 'en' ? 'Tomato Big' : 'गोलभेंडा ठूलो', emoji: '🍅' },
    { id: 'maize', label: lang === 'en' ? 'Maize (Corn)' : 'मकै', emoji: '🌽' },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Welcome Hero Banner with Earthy Forest Palette */}
      <div className="hero-surface text-white rounded-[1.75rem] p-6 sm:p-9 shadow-xl border border-emerald-900/40 relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-xs font-semibold bg-emerald-800/80 text-emerald-200 px-3 py-1 rounded-full border border-emerald-700/60 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              <span>{activeDistrictInfo.name}</span>
              <span className="text-emerald-400 font-bold">({activeDistrictInfo.region})</span>
            </span>
            <span className="text-xs text-emerald-300">
              Altitude: {activeDistrictInfo.altitude}m · Soil: {activeDistrictInfo.predominantSoil}
            </span>
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white flex items-center gap-2 leading-tight">
              <span>
                {currentUser
                  ? `${lang === 'en' ? 'Namaste' : 'नमस्ते'}, ${currentUser.name.split(' ')[0]}! 🙏`
                  : t.farmerGreeting}
              </span>
            </h1>
            {currentUser?.farmName && (
              <div className="text-xs sm:text-sm font-semibold text-emerald-300 flex items-center gap-2">
                <span>🏡 {currentUser.farmName}</span>
                {currentUser.landAreaRopani && (
                  <span>• {currentUser.landAreaRopani} Ropani Cultivated</span>
                )}
              </div>
            )}
          </div>
          <p className="mt-2 text-sm sm:text-base text-emerald-100/90 leading-relaxed max-w-2xl">
            {t.heroDescription}
          </p>

          {/* Super Admin Quick Command Banner */}
          {(currentUser?.role === 'superadmin' || currentUser?.role === 'admin') && (
            <div className="mt-4 p-3.5 bg-purple-900/80 rounded-2xl border border-purple-400/40 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="text-xl">👨‍💼</span>
                <div>
                  <div className="font-extrabold text-white">
                    {lang === 'en' ? 'Super Admin Privileges Active' : 'सुपर एडमिन अधिकार सक्रिय'}
                  </div>
                  <div className="text-[11px] text-purple-200">
                    {lang === 'en'
                      ? 'You can add, monitor, or remove farmers across all 77 districts of Nepal.'
                      : 'तपाईं नेपालभरका किसानहरू थप्न, हेर्न वा हटाउन सक्नुहुन्छ।'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('farmers')}
                className="px-3.5 py-2 bg-white text-purple-950 font-black rounded-xl text-xs hover:bg-purple-100 transition-colors shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-purple-700" />
                <span>{lang === 'en' ? 'Farmer Management Portal →' : 'किसान व्यवस्थापन →'}</span>
              </button>
            </div>
          )}

          {/* District Quick Switcher Bar */}
          <div className="mt-5 pt-4 border-t border-emerald-800/60">
            <div className="flex items-center justify-between text-xs text-emerald-200 mb-2">
              <span className="font-semibold">{t.districtPresets}</span>
              <span className="text-[11px] text-emerald-300">Tap to switch location</span>
            </div>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {Object.entries(NEPAL_DISTRICT_PRESETS).slice(0, 7).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectDistrict(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    selectedDistrict === key
                      ? 'bg-white text-emerald-950 font-bold shadow-xs scale-102'
                      : 'bg-emerald-900/60 hover:bg-emerald-800 text-emerald-100 border border-emerald-700/50'
                  }`}
                >
                  {item.name.split(' (')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Primary Action Buttons */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate('crops')}
              className="px-5 py-3 rounded-2xl bg-linear-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white font-bold text-sm shadow-md transition-all cursor-pointer flex items-center gap-2 transform hover:-translate-y-0.5"
            >
              <Sprout className="w-4 h-4" />
              <span>{t.getStartedCrop}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => onNavigate('market')}
              className="px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-sm transition-all cursor-pointer flex items-center gap-2"
            >
              <TrendingUp className="w-4 h-4 text-emerald-300" />
              <span>{t.viewMarketPrices}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4 Large Quick Action Cards for Farmers */}
      <div>
        <h2 className="text-base sm:text-lg font-bold text-stone-900 mb-3 flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-emerald-700" />
          <span>{t.quickActionsTitle}</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Action 1: Find Best Crop */}
          <button
            onClick={() => onNavigate('crops')}
            className="surface-card p-5 rounded-2xl bg-white hover:bg-emerald-50/50 border border-stone-200 hover:border-emerald-300 text-left flex flex-col justify-between group cursor-pointer"
          >
            <div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <Sprout className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-base text-stone-900 group-hover:text-emerald-800 transition-colors">
                {t.actionFindCrop}
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                {t.actionFindCropDesc}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs font-semibold text-emerald-700">
              <span>{lang === 'en' ? 'Start Planning' : 'सुरु गर्नुहोस्'}</span>
              <ChevronRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          {/* Action 2: Check Market Prices */}
          <button
            onClick={() => onNavigate('market')}
            className="surface-card p-5 rounded-2xl bg-white hover:bg-amber-50/50 border border-stone-200 hover:border-amber-300 text-left flex flex-col justify-between group cursor-pointer"
          >
            <div>
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <TrendingUp className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-base text-stone-900 group-hover:text-amber-900 transition-colors">
                {t.actionMarketPrices}
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                {t.actionMarketPricesDesc}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs font-semibold text-amber-800">
              <span>{lang === 'en' ? 'View market data' : 'बजार तथ्याङ्क हेर्नुहोस्'}</span>
              <ChevronRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          {/* Action 3: Weather Forecast */}
          <button
            onClick={() => onNavigate('weather')}
            className="surface-card p-5 rounded-2xl bg-white hover:bg-sky-50/50 border border-stone-200 hover:border-sky-300 text-left flex flex-col justify-between group cursor-pointer"
          >
            <div>
              <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-800 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <CloudSun className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-base text-stone-900 group-hover:text-sky-900 transition-colors">
                {t.actionWeather}
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                {t.actionWeatherDesc}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs font-semibold text-sky-700">
              <span>{lang === 'en' ? '7-Day Outlook' : '७-दिने दृष्टिकोण'}</span>
              <ChevronRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          {/* Action 4: IoT Soil Probes & Telemetry */}
          <button
            onClick={() => onNavigate('iot')}
            className="surface-card p-5 rounded-2xl bg-white hover:bg-emerald-50/50 border border-stone-200 hover:border-emerald-300 text-left flex flex-col justify-between group cursor-pointer"
          >
            <div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-900 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                <Cpu className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-base text-stone-900 group-hover:text-emerald-900 transition-colors">
                {lang === 'en' ? 'IoT Soil Probes' : 'IoT माटो सेन्सर'}
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                {lang === 'en'
                  ? 'Connect ESP32 field probes to read real-time NPK, pH, and soil moisture levels.'
                  : 'ESP32 सेन्सरबाट माटोको NPK, pH, र चिस्यान प्रत्यक्ष निगरानी गर्नुहोस्।'}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs font-semibold text-emerald-800">
              <span>{lang === 'en' ? 'Live Telemetry' : 'टेलिमेट्री हेर्नुहोस्'}</span>
              <ChevronRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
            </div>
          </button>
        </div>
      </div>

      {/* Upcoming Farm Tasks Checklist for Recommended Crops (Planting, Watering, Harvest) */}
      <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-7 shadow-xs">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-stone-100">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <CalendarCheck className="w-4 h-4 text-emerald-700" />
              </div>
              <h2 className="text-base sm:text-lg font-bold text-stone-900">
                {t.upcomingTasksTitle}
              </h2>
            </div>
            <p className="text-xs text-stone-500 mt-1 pl-10">
              {t.upcomingTasksSubtitle}
            </p>
          </div>

          {/* Progress Bar & Quick Actions */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <div className="bg-stone-50 border border-stone-200/80 rounded-2xl px-4 py-2 flex items-center gap-3 w-full sm:w-auto">
              <div>
                <div className="text-[11px] font-semibold text-stone-500 flex items-center justify-between gap-2">
                  <span>{t.tasksProgress}</span>
                  <span className="font-extrabold text-emerald-800">{completedCount}/{FARM_TASKS_DATA.length} ({progressPercent}%)</span>
                </div>
                <div className="w-36 sm:w-44 h-2 bg-stone-200 rounded-full mt-1 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={handleMarkAllFilteredDone}
                title="Mark all shown tasks as completed"
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                <span className="hidden sm:inline">{lang === 'en' ? 'Complete All Shown' : 'सबै सम्पन्न'}</span>
                <span className="sm:hidden">{lang === 'en' ? 'All Done' : 'सबै'}</span>
              </button>

              <button
                type="button"
                onClick={handleResetTasks}
                title={t.resetTasks}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 text-stone-500" />
                <span className="hidden sm:inline">{t.resetTasks}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Filters: Stage Tabs (Planting, Watering, Harvest) & Crop Selector */}
        <div className="pt-4 space-y-3">
          {/* Stage Filter Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-stone-700 mr-1 flex items-center gap-1">
              <span>{lang === 'en' ? 'Stage:' : 'चरण:'}</span>
            </span>
            <button
              type="button"
              onClick={() => setActiveStageFilter('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeStageFilter === 'all'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
              }`}
            >
              <span>{t.filterAllStages}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                activeStageFilter === 'all' ? 'bg-emerald-950 text-emerald-200' : 'bg-stone-200 text-stone-600'
              }`}>
                {stageCounts.all}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveStageFilter('planting')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeStageFilter === 'planting'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-900 border border-emerald-200/80'
              }`}
            >
              <Sprout className="w-3.5 h-3.5" />
              <span>{t.stagePlanting}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                activeStageFilter === 'planting' ? 'bg-emerald-900 text-emerald-200' : 'bg-emerald-200/60 text-emerald-900'
              }`}>
                {stageCounts.planting}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveStageFilter('watering')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeStageFilter === 'watering'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'bg-sky-50/70 hover:bg-sky-100/70 text-sky-900 border border-sky-200/80'
              }`}
            >
              <Droplets className="w-3.5 h-3.5" />
              <span>{t.stageWatering}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                activeStageFilter === 'watering' ? 'bg-sky-900 text-sky-200' : 'bg-sky-200/60 text-sky-900'
              }`}>
                {stageCounts.watering}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveStageFilter('harvest')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeStageFilter === 'harvest'
                  ? 'bg-amber-800 text-white shadow-xs'
                  : 'bg-amber-50/70 hover:bg-amber-100/70 text-amber-900 border border-amber-200/80'
              }`}
            >
              <Wheat className="w-3.5 h-3.5" />
              <span>{t.stageHarvest}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                activeStageFilter === 'harvest' ? 'bg-amber-950 text-amber-200' : 'bg-amber-200/60 text-amber-900'
              }`}>
                {stageCounts.harvest}
              </span>
            </button>
          </div>

          {/* Crop Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs font-bold text-stone-700 mr-1">
              {lang === 'en' ? 'Crop:' : 'बाली:'}
            </span>
            {cropFilterOptions.map((cropOpt) => {
              const isSelected = activeCropFilter === cropOpt.id;
              return (
                <button
                  key={cropOpt.id}
                  type="button"
                  onClick={() => setActiveCropFilter(cropOpt.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1 ${
                    isSelected
                      ? 'bg-stone-900 text-white font-bold shadow-2xs'
                      : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                  }`}
                >
                  <span>{cropOpt.emoji}</span>
                  <span>{cropOpt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Task Cards Grid */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTasks.map((task) => {
            const isCompleted = completedTaskIds.includes(task.id);
            const cropVisual = getCropVisual(task.cropId);

            // Stage-specific badge configurations
            const stageConfig = {
              planting: {
                label: lang === 'en' ? 'Planting' : 'रोपण',
                bg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
                icon: <Sprout className="w-3.5 h-3.5 text-emerald-700" />,
              },
              watering: {
                label: lang === 'en' ? 'Watering' : 'सिँचाइ',
                bg: 'bg-sky-50 text-sky-800 border-sky-200',
                icon: <Droplets className="w-3.5 h-3.5 text-sky-700" />,
              },
              harvest: {
                label: lang === 'en' ? 'Harvest' : 'कटानी',
                bg: 'bg-amber-50 text-amber-800 border-amber-200',
                icon: <Wheat className="w-3.5 h-3.5 text-amber-700" />,
              },
            }[task.stage];

            return (
              <div
                key={task.id}
                className={`rounded-2xl border p-4 sm:p-5 transition-all flex flex-col justify-between ${
                  isCompleted
                    ? 'bg-emerald-50/40 border-emerald-200/80 shadow-2xs'
                    : 'bg-white border-stone-200/90 hover:border-emerald-300 shadow-xs hover:shadow-sm'
                }`}
              >
                <div>
                  {/* Top Badges Row */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* Stage Badge */}
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold border ${stageConfig.bg}`}>
                        {stageConfig.icon}
                        <span>{stageConfig.label}</span>
                      </span>

                      {/* Crop Indicator */}
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-stone-100 text-stone-700 border border-stone-200">
                        <span>{cropVisual.emoji}</span>
                        <span>{lang === 'en' ? task.cropNameEn : task.cropNameNp}</span>
                      </span>
                    </div>

                    {/* Priority Badge */}
                    {task.priority === 'high' ? (
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full shrink-0">
                        {t.highPriority}
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium bg-stone-100 text-stone-500 px-2 py-0.5 rounded-full shrink-0">
                        {t.timelyAction}
                      </span>
                    )}
                  </div>

                  {/* Task Header with Interactive Checkbox */}
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task.id)}
                      aria-label={isCompleted ? t.markIncomplete : t.markCompleted}
                      className={`w-6 h-6 sm:w-7 sm:h-7 rounded-xl border flex items-center justify-center transition-all cursor-pointer shrink-0 mt-0.5 ${
                        isCompleted
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                          : 'bg-white border-stone-300 hover:border-emerald-500 hover:bg-emerald-50 text-stone-300'
                      }`}
                    >
                      {isCompleted ? (
                        <Check className="w-4 h-4 stroke-3" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-stone-300" />
                      )}
                    </button>

                    <div className="flex-1 min-w-0">
                      <h4
                        onClick={() => handleToggleTask(task.id)}
                        className={`font-bold text-sm sm:text-base cursor-pointer select-none leading-snug transition-colors ${
                          isCompleted
                            ? 'text-stone-400 line-through'
                            : 'text-stone-900 hover:text-emerald-800'
                        }`}
                      >
                        {lang === 'en' ? task.titleEn : task.titleNp}
                      </h4>

                      {/* Timing Tag */}
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] font-medium text-stone-500">
                        <Clock className="w-3 h-3 text-stone-400 shrink-0" />
                        <span>{lang === 'en' ? task.timingEn : task.timingNp}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actionable Field Guidance Description */}
                  <p className={`text-xs mt-3 leading-relaxed ${
                    isCompleted ? 'text-stone-400' : 'text-stone-600'
                  }`}>
                    {lang === 'en' ? task.actionEn : task.actionNp}
                  </p>
                </div>

                {/* Card Footer with Quick Jump Link */}
                <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs">
                  <span
                    onClick={() => handleToggleTask(task.id)}
                    className={`font-medium cursor-pointer text-[11px] ${
                      isCompleted ? 'text-emerald-700 font-bold' : 'text-stone-400 hover:text-stone-600'
                    }`}
                  >
                    {isCompleted ? `✓ ${t.markCompleted}` : `○ ${t.markIncomplete}`}
                  </span>

                  {task.stage === 'harvest' ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (onSelectCommodityForMarket) {
                          onSelectCommodityForMarket(task.cropId);
                        }
                        onNavigate('market');
                      }}
                      className="font-semibold text-emerald-800 hover:text-emerald-950 flex items-center gap-1 cursor-pointer text-[11px]"
                    >
                      <span>{lang === 'en' ? 'Selling Advice' : 'बिक्री सल्लाह'}</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('crops')}
                      className="font-semibold text-emerald-800 hover:text-emerald-950 flex items-center gap-1 cursor-pointer text-[11px]"
                    >
                      <span>{lang === 'en' ? 'Crop Advice' : 'बाली सल्लाह'}</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Empty State when filters yield no matches */}
        {filteredTasks.length === 0 && (
          <div className="text-center py-10 bg-stone-50 rounded-2xl border border-stone-200/80 my-4">
            <CalendarCheck className="w-8 h-8 text-stone-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-stone-700">{t.noTasksForFilter}</p>
            <button
              type="button"
              onClick={() => {
                setActiveStageFilter('all');
                setActiveCropFilter('all');
              }}
              className="mt-3 px-4 py-1.5 rounded-xl text-xs font-bold bg-emerald-800 text-white cursor-pointer"
            >
              {lang === 'en' ? 'Show All Tasks' : 'सबै कार्य देखाउनुहोस्'}
            </button>
          </div>
        )}
      </div>

      {/* Main Two-Column Split: District Climate Profile & Historical Market Highlights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: District Climate Profile (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-3xl border border-stone-200 p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-stone-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  <CloudSun className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900 text-sm">
                    {lang === 'en' ? 'District Climate Profile' : 'जिल्लाको जलवायु विवरण'}
                  </h3>
                  <p className="text-xs text-stone-500">
                    {activeDistrictInfo.name} · {lang === 'en' ? 'baseline, not current weather' : 'औसत विवरण, हालको मौसम होइन'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('weather')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <span>Details</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* District baseline values */}
            <div className="mt-4 flex items-center justify-between p-4 bg-linear-to-r from-sky-50 to-blue-50/50 rounded-2xl border border-sky-100">
              <div>
                <div className="text-3xl font-extrabold text-stone-900">
                  {activeDistrictInfo.avgTemp}°C
                </div>
                <div className="text-xs font-semibold text-sky-800 mt-0.5">
                  {lang === 'en' ? 'Average temperature' : 'औसत तापक्रम'}
                </div>
              </div>
              <div className="text-right space-y-1 text-xs text-stone-600">
                <div className="flex items-center justify-end gap-1.5 font-medium">
                  <Droplets className="w-3.5 h-3.5 text-sky-600" />
                  <span>
                    {lang === 'en' ? 'Annual rainfall' : 'वार्षिक वर्षा'}: {activeDistrictInfo.annualRainfall} mm
                  </span>
                </div>
                <div className="flex items-center justify-end gap-1.5 font-medium">
                  <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                  <span>Soil: {activeDistrictInfo.predominantSoil}</span>
                </div>
                <div>{lang === 'en' ? 'Average humidity' : 'औसत आर्द्रता'}: {activeDistrictInfo.avgHumidity}%</div>
              </div>
            </div>

            <p className="mt-4 text-[11px] text-stone-500">
              {lang === 'en'
                ? 'For current conditions and forecasts, open the weather page.'
                : 'हालको अवस्था र पूर्वानुमानका लागि मौसम पृष्ठ खोल्नुहोस्।'}
            </p>
          </div>

          {/* Farmer Tip of the Day */}
          <div className="bg-[#FAF6EF] rounded-3xl border border-[#E7DECD] p-5 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-200/80 text-amber-900 flex items-center justify-center shrink-0">
                <Lightbulb className="w-5 h-5 text-amber-800" />
              </div>
              <div>
                <h4 className="font-bold text-stone-900 text-xs tracking-wide uppercase">
                  {t.tipOfTheDayTitle}
                </h4>
                <p className="text-xs text-stone-700 mt-1 leading-relaxed">
                  {t.tipOfTheDayText}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Historical Market Highlights & Seasonal Crops (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Dataset Market Rates Card */}
          <div className="bg-white rounded-3xl border border-stone-200 p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-stone-100">
              <div>
                <h3 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-700" />
                  <span>{lang === 'en' ? 'Market price highlights' : t.liveMarketHighlights}</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {lang === 'en' ? 'Historical dataset • latest available observation' : 'ऐतिहासिक तथ्याङ्क • पछिल्लो उपलब्ध अवलोकन'}
                </p>
              </div>
              <button
                onClick={() => onNavigate('market')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <span>{lang === 'en' ? 'View market data' : t.viewAllMarkets}</span>
              </button>
            </div>

            {/* List of commodities */}
            <div className="mt-3 divide-y divide-stone-100">
              {marketHighlights.map((crop) => (
                <div
                  key={crop.id}
                  onClick={() => {
                    if (onSelectCommodityForMarket) {
                      onSelectCommodityForMarket(crop.id);
                    }
                    onNavigate('market');
                  }}
                  className="py-3.5 flex items-center justify-between hover:bg-stone-50/80 rounded-xl px-2 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <CropPicture
                      cropName={crop.id}
                      className="w-10 h-10"
                      showBadge={false}
                    />
                    <div>
                      <div className="font-bold text-stone-900 text-sm group-hover:text-emerald-800 transition-colors">
                        {lang === 'ne' ? crop.nepaliName : crop.name}
                      </div>
                      <div className="text-xs text-stone-500 flex items-center gap-2 mt-0.5">
                        <span>Rs / {crop.unit}</span>
                        <span>·</span>
                        <span className="font-semibold text-stone-600">{crop.latestDate}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-base font-extrabold text-stone-900">
                      Rs {crop.latestPrice}
                    </div>
                  </div>
                </div>
              ))}
              {marketHighlights.length === 0 && (
                <p className="px-2 py-4 text-xs text-stone-500">
                  {marketHighlightsError
                    ? (lang === 'en' ? 'Market data is currently unavailable. Try opening the market page again.' : 'बजार तथ्याङ्क उपलब्ध छैन। बजार पृष्ठमा पुनः प्रयास गर्नुहोस्।')
                    : (lang === 'en' ? 'Loading historical market data…' : 'ऐतिहासिक बजार तथ्याङ्क लोड हुँदैछ…')}
                </p>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>
                  {lang === 'en'
                    ? 'Historical prices only; check current local rates before selling.'
                    : 'ऐतिहासिक मूल्य मात्र; बिक्रीअघि स्थानीय हालको दर जाँच गर्नुहोस्।'}
                </span>
              </span>
              <button
                onClick={() => onNavigate('market')}
                className="font-bold text-emerald-800 hover:underline cursor-pointer"
              >
                Inspect 4-Week Forecasts &rarr;
              </button>
            </div>
          </div>

          {/* Dataset-backed crop recommendation preview */}
          <div className="bg-white rounded-3xl border border-stone-200 p-6 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div>
                <h3 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                  <Sprout className="w-4 h-4 text-emerald-700" />
                  <span>{t.recommendedForSeason}</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {lang === 'en'
                    ? `Dataset matches using default soil/climate inputs for ${activeDistrictInfo.name} (${activeDistrictInfo.region})`
                    : `${activeDistrictInfo.name} (${activeDistrictInfo.region}) का पूर्वनिर्धारित माटो/मौसमका आधारमा तथ्याङ्क मेल`}
                </p>
              </div>
              <button
                onClick={() => onNavigate('crops')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <span>Customize Plan</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {topSeasonalCrops.map((crop) => {
                return (
                  <div
                    key={crop.cropName}
                    onClick={() => onNavigate('crops')}
                    className="p-3.5 rounded-2xl border border-stone-200 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <CropPicture
                        cropName={crop.cropName}
                        className="w-12 h-12"
                        showBadge={false}
                      />
                      <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                        {Math.round(crop.neighborAgreement * 100)}% RF vote share
                      </span>
                    </div>
                    <div className="font-bold text-sm text-stone-900 group-hover:text-emerald-800 transition-colors">
                      {lang === 'ne' ? crop.nepaliName : crop.cropName}
                    </div>
                    <div className="text-xs text-stone-500 mt-1 space-y-0.5">
                      <div>
                        {lang === 'en' ? 'Yield' : 'उत्पादन'}: {crop.estimatedYieldPerRopani}
                      </div>
                      <div>
                        {lang === 'en' ? 'Duration' : 'अवधि'}:{' '}
                        {crop.growthDurationDays > 0 ? `${crop.growthDurationDays} days` : 'Not reported'}
                      </div>
                    </div>
                  </div>
                );
              })}
              {topSeasonalCrops.length === 0 && (
                <p className="col-span-full rounded-xl border border-dashed border-stone-300 p-4 text-xs text-stone-500">
                  {cropPreviewError
                    ? (lang === 'en' ? 'Crop recommendations are unavailable. Open the crop planner to retry.' : 'बाली सिफारिस उपलब्ध छैन। पुनः प्रयास गर्न बाली योजनामा जानुहोस्।')
                    : (lang === 'en' ? 'Loading crop recommendations…' : 'बाली सिफारिस लोड हुँदैछ…')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
