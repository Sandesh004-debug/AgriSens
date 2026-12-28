import React, { useState, useEffect } from 'react';
import {
  Sprout,
  Scale,
  Bell,
  Trash2,
  Building,
  Save,
  CheckCircle,
  Sparkles,
  BookOpen,
  Plus,
  Layers,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';
import { Language } from '../data/translations';
import { CropPicture } from './CropPicture';
import { AppUser, FarmActivityType, FarmDiaryEntry, SavedPrediction } from '../types';
import { INITIAL_FARM_DIARY, INITIAL_SAVED_PREDICTIONS } from '../data/mock_iot_auth';
import type { CropPriceAlert } from './MarketIntelligence';

const PRICE_ALERTS_STORAGE_KEY = 'agrisense_price_alert_rules';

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

interface MyFarmViewProps {
  lang: Language;
  selectedDistrict: string;
  onSelectDistrict: (district: string) => void;
  onNavigate: (tab: any) => void;
  currentUser?: AppUser | null;
}

export const MyFarmView: React.FC<MyFarmViewProps> = ({
  lang,
  selectedDistrict,
  onNavigate,
  currentUser,
}) => {
  const activeDistrictInfo = NEPAL_DISTRICT_PRESETS[selectedDistrict] || NEPAL_DISTRICT_PRESETS.chitwan;
  const currentFarmerId = currentUser?.farmerId || '';
  const diaryStorageKey = `agrisense_farm_diary_${currentFarmerId}`;
  const predictionsStorageKey = `agrisense_saved_predictions_${currentFarmerId}`;
  const profileStorageKey = `agrisense_farm_profile_${currentFarmerId}`;
  const savedProfile: { farmName: string; landArea: string } | null = (() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(profileStorageKey) ?? 'null');
      if (
        value &&
        typeof value === 'object' &&
        'farmName' in value &&
        typeof value.farmName === 'string' &&
        'landArea' in value &&
        typeof value.landArea === 'string'
      ) {
        return { farmName: value.farmName, landArea: value.landArea };
      }
    } catch (error) {
      console.error('[MyFarmView] Failed to read saved farm profile:', error);
    }
    return null;
  })();

  // Sub-tabs in My Farm: overview | diary | saved | alerts
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'diary' | 'saved' | 'alerts'>('overview');

  // Farm Profile State
  const [farmName, setFarmName] = useState<string>(() => {
    return savedProfile?.farmName || currentUser?.farmName || '';
  });
  const [landArea, setLandArea] = useState<string>(() => {
    return savedProfile?.landArea || (currentUser?.landAreaRopani ? `${currentUser.landAreaRopani} Ropani` : '');
  });
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  // Farm Diary State
  const [diaryEntries, setDiaryEntries] = useState<FarmDiaryEntry[]>(() => {
    const saved = localStorage.getItem(diaryStorageKey);
    if (saved) {
      try {
        const entries: unknown = JSON.parse(saved);
        if (Array.isArray(entries)) {
          return entries.filter((entry): entry is FarmDiaryEntry =>
            entry && typeof entry === 'object' && 'farmerId' in entry && entry.farmerId === currentFarmerId
          );
        }
      } catch (error) {
        console.error('[MyFarmView] Failed to read saved diary entries:', error);
      }
    }
    return INITIAL_FARM_DIARY.filter((entry) => entry.farmerId === currentFarmerId);
  });

  // New Diary Entry Form Modal
  const [isDiaryModalOpen, setIsDiaryModalOpen] = useState<boolean>(false);
  const [newActivity, setNewActivity] = useState<FarmActivityType>('Seed Sowing / Transplanting');
  const [newCropName, setNewCropName] = useState<string>('');
  const [newPlotName, setNewPlotName] = useState<string>('');
  const [newCost, setNewCost] = useState<string>('');
  const [newLabor, setNewLabor] = useState<string>('');
  const [newDate, setNewDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [newNotes, setNewNotes] = useState<string>('');

  // Saved Predictions
  const [savedPredictions, setSavedPredictions] = useState<SavedPrediction[]>(() => {
    const saved = localStorage.getItem(predictionsStorageKey);
    if (saved) {
      try {
        const predictions: unknown = JSON.parse(saved);
        if (Array.isArray(predictions)) {
          return predictions.filter((prediction): prediction is SavedPrediction =>
            prediction && typeof prediction === 'object' && 'farmerId' in prediction && prediction.farmerId === currentFarmerId
          );
        }
      } catch (error) {
        console.error('[MyFarmView] Failed to read saved predictions:', error);
      }
    }
    return INITIAL_SAVED_PREDICTIONS.filter((prediction) => prediction.farmerId === currentFarmerId);
  });

  const [alerts, setAlerts] = useState<CropPriceAlert[]>(() => {
    try {
      const stored = localStorage.getItem(PRICE_ALERTS_STORAGE_KEY);
      if (!stored) return [];
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.every(isCropPriceAlert)) return parsed;
      throw new Error('Saved alert rules have an invalid format.');
    } catch (error) {
      console.error('[MyFarmView] Failed to read saved alert rules:', error);
      return [];
    }
  });
  const [alertStorageError, setAlertStorageError] = useState<string | null>(null);

  useEffect(() => {
    if (activeSubTab !== 'alerts') return;
    try {
      const stored = localStorage.getItem(PRICE_ALERTS_STORAGE_KEY);
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(parsed) || !parsed.every(isCropPriceAlert)) {
        throw new Error('Saved alert rules have an invalid format.');
      }
      setAlerts(parsed);
      setAlertStorageError(null);
    } catch (error) {
      console.error('[MyFarmView] Failed to refresh saved alert rules:', error);
      setAlertStorageError('Could not read saved alert rules from this browser.');
    }
  }, [activeSubTab]);

  // Fetch diary and predictions from server
  useEffect(() => {
    if (!currentFarmerId) return;
    const fetchDiary = async () => {
      try {
        const res = await fetch(`/api/farmer/diary/${currentFarmerId}`);
        const data = await res.json();
        if (res.ok && data.success && Array.isArray(data.entries) && data.entries.length > 0) {
          setDiaryEntries(data.entries);
          localStorage.setItem(diaryStorageKey, JSON.stringify(data.entries));
        }
      } catch (e) {
        // fallback to local
      }
    };
    fetchDiary();
  }, [currentFarmerId]);

  const handleSaveProfile = () => {
    localStorage.setItem(profileStorageKey, JSON.stringify({ farmName, landArea }));
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleAddDiaryEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const newEntry: FarmDiaryEntry = {
      id: `diary-${Date.now().toString(36)}`,
      farmerId: currentFarmerId,
      date: newDate,
      activityType: newActivity,
      cropName: newCropName,
      plotName: newPlotName,
      ...(newCost.trim() ? { costNpr: Number(newCost) } : {}),
      ...(newLabor.trim() ? { laborCount: Number(newLabor) } : {}),
      notes: newNotes,
      createdAt: new Date().toISOString(),
    };

    try {
      await fetch('/api/farmer/diary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newEntry),
      });
    } catch (e) {
      console.warn('API sync failed, saved locally');
    }

    const updated = [newEntry, ...diaryEntries];
    setDiaryEntries(updated);
    localStorage.setItem(diaryStorageKey, JSON.stringify(updated));
    setIsDiaryModalOpen(false);
    setNewNotes('');
  };

  const handleDeleteDiaryEntry = async (id: string) => {
    try {
      await fetch(`/api/farmer/diary/${id}`, { method: 'DELETE' });
    } catch (e) {
      // ignore
    }
    const updated = diaryEntries.filter((d) => d.id !== id);
    setDiaryEntries(updated);
    localStorage.setItem(diaryStorageKey, JSON.stringify(updated));
  };

  const handleDeletePrediction = async (id: string) => {
    try {
      await fetch(`/api/farmer/saved-predictions/${id}`, { method: 'DELETE' });
    } catch (e) {
      // ignore
    }
    const updated = savedPredictions.filter((p) => p.id !== id);
    setSavedPredictions(updated);
    localStorage.setItem(predictionsStorageKey, JSON.stringify(updated));
  };

  const handleDeleteAlert = (id: string) => {
    const updated = alerts.filter((a) => a.id !== id);
    try {
      localStorage.setItem(PRICE_ALERTS_STORAGE_KEY, JSON.stringify(updated));
      setAlerts(updated);
      setAlertStorageError(null);
    } catch (error) {
      console.error('[MyFarmView] Failed to save alert rule changes:', error);
      setAlertStorageError('Could not save alert rule changes in this browser.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Permanent Farmer ID Header Card */}
      <div className="bg-linear-to-br from-[#1b4332] via-[#245e45] to-[#2d6a4f] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden border border-emerald-800/40">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-widest bg-emerald-950/80 text-emerald-200 px-3 py-0.5 rounded-full border border-emerald-500/40">
                Farmer Workspace
              </span>
              <span className="text-xs bg-amber-400 text-stone-900 font-black px-2.5 py-0.5 rounded-full shadow-xs">
                Farmer ID: {currentFarmerId || '—'}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
              <Sprout className="w-8 h-8 text-emerald-400" />
              <span>
                {currentUser ? currentUser.name : (lang === 'en' ? 'My Farm & Agro-Diary' : 'मेरो खेत तथा कृषि दैनिकी')}
              </span>
            </h1>

            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
              {lang === 'en'
                ? `Active Farmer Profile for ${currentUser?.municipality || activeDistrictInfo.name}, ${activeDistrictInfo.name} (${activeDistrictInfo.region} Zone). Maintain your farm log, recall saved predictions, and manage harvest alerts.`
                : `${activeDistrictInfo.name} जिल्लाको आधिकारिक किसान प्रोफाइल। खेतको विवरण, दैनिक कृषि कार्यहरू र बजार मूल्य अलर्ट व्यवस्थापन गर्नुहोस्।`}
            </p>
          </div>

          <div className="bg-black/30 backdrop-blur-md rounded-2xl p-4 border border-white/10 shrink-0 space-y-2 min-w-50">
            <div className="text-[11px] font-bold text-emerald-300">Account:</div>
            <div className="text-xs text-white flex items-center gap-1.5 font-bold">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Registered farmer</span>
            </div>
            <div className="text-[11px] text-emerald-200/80 pt-1 border-t border-white/10">
              Registered Phone: {currentUser?.phone || 'Not provided'}
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-stone-200/70 rounded-2xl border border-stone-300/60 text-xs font-bold">
        <button
          type="button"
          onClick={() => setActiveSubTab('overview')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl transition-all cursor-pointer ${
            activeSubTab === 'overview'
              ? 'bg-white text-emerald-950 shadow-xs scale-102 font-extrabold'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Building className="w-3.5 h-3.5 text-emerald-700" />
          <span>{lang === 'en' ? 'Farm Profile & Land' : 'खेतको विवरण'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('diary')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl transition-all cursor-pointer ${
            activeSubTab === 'diary'
              ? 'bg-white text-emerald-950 shadow-xs scale-102 font-extrabold'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
          <span>{lang === 'en' ? 'Farm Diary (दैनिकी)' : 'कृषि दैनिकी'}</span>
          <span className="text-[10px] bg-emerald-100 text-emerald-900 px-1.5 rounded-full font-bold">
            {diaryEntries.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('saved')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl transition-all cursor-pointer ${
            activeSubTab === 'saved'
              ? 'bg-white text-emerald-950 shadow-xs scale-102 font-extrabold'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
          <span>{lang === 'en' ? 'Saved Predictions' : 'संग्रहित सिफारिसहरू'}</span>
          <span className="text-[10px] bg-emerald-100 text-emerald-900 px-1.5 rounded-full font-bold">
            {savedPredictions.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('alerts')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl transition-all cursor-pointer ${
            activeSubTab === 'alerts'
              ? 'bg-white text-emerald-950 shadow-xs scale-102 font-extrabold'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Bell className="w-3.5 h-3.5 text-emerald-700" />
          <span>{lang === 'en' ? 'Price Alerts' : 'मूल्य सूचनाहरू'}</span>
          <span className="text-[10px] bg-emerald-100 text-emerald-900 px-1.5 rounded-full font-bold">
            {alerts.length}
          </span>
        </button>
      </div>

      {/* ==================================================== */}
      {/* 1. OVERVIEW & PLOT SPECIFICATION */}
      {/* ==================================================== */}
      {activeSubTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="font-extrabold text-base text-stone-900 flex items-center gap-2">
                <Building className="w-5 h-5 text-emerald-700" />
                <span>{lang === 'en' ? 'Farm Enterprise Details' : 'खेत तथा फार्मको विवरण'}</span>
              </h2>
              {savedSuccess && (
                <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircle className="w-4 h-4" />
                  <span>Profile updated</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-stone-700 block mb-1">
                  {lang === 'en' ? 'Farm / Holding Name' : 'फार्मको नाम'}
                </label>
                <input
                  type="text"
                  value={farmName}
                  onChange={(e) => setFarmName(e.target.value)}
                  className="w-full text-xs font-semibold text-stone-900 p-2.5 rounded-xl border border-stone-300 bg-stone-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700 block mb-1">
                  {lang === 'en' ? 'Cultivated Land Area' : 'जग्गाको क्षेत्रफल'}
                </label>
                <input
                  type="text"
                  value={landArea}
                  onChange={(e) => setLandArea(e.target.value)}
                  className="w-full text-xs font-semibold text-stone-900 p-2.5 rounded-xl border border-stone-300 bg-stone-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700 block mb-1">
                  {lang === 'en' ? 'Municipality / Local Ward' : 'नगरपालिका वा गाउँपालिका'}
                </label>
                <input
                  type="text"
                  readOnly
                  value={currentUser?.municipality || 'Not provided'}
                  className="w-full text-xs font-semibold text-stone-600 p-2.5 rounded-xl border border-stone-200 bg-stone-100"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700 block mb-1">
                  {lang === 'en' ? 'District & Agro-Ecological Belt' : 'जिल्ला र भौगोलिक क्षेत्र'}
                </label>
                <input
                  type="text"
                  readOnly
                  value={`${activeDistrictInfo.name} (${activeDistrictInfo.region} Belt)`}
                  className="w-full text-xs font-semibold text-stone-600 p-2.5 rounded-xl border border-stone-200 bg-stone-100"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleSaveProfile}
                className="px-4 py-2.5 rounded-xl bg-[#1b4332] hover:bg-emerald-900 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Save Profile Changes' : 'विवरण सुरक्षित गर्नुहोस्'}</span>
              </button>
            </div>
          </div>

          {/* Quick Actions & Navigation to Tools */}
          <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-4">
            <h3 className="font-extrabold text-sm text-stone-900">
              {lang === 'en' ? 'Integrated Farm Services' : 'कृषि सेवाहरू'}
            </h3>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('crops')}
                className="w-full p-3 bg-emerald-50/70 hover:bg-emerald-100/70 rounded-2xl border border-emerald-200 text-left transition-colors flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Sprout className="w-4 h-4 text-emerald-700" />
                  <div>
                    <div className="text-xs font-bold text-stone-900">AI Crop Planner</div>
                    <div className="text-[10px] text-stone-500">Run soil NPK crop prediction</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-emerald-700" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('market')}
                className="w-full p-3 bg-amber-50/70 hover:bg-amber-100/70 rounded-2xl border border-amber-200 text-left transition-colors flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Scale className="w-4 h-4 text-amber-700" />
                  <div>
                    <div className="text-xs font-bold text-stone-900">Market Forecasts</div>
                    <div className="text-[10px] text-stone-500">Historical dataset 4-week projection</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-amber-700" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('ndvi')}
                className="w-full p-3 bg-sky-50/70 hover:bg-sky-100/70 rounded-2xl border border-sky-200 text-left transition-colors flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-sky-700" />
                  <div>
                    <div className="text-xs font-bold text-stone-900">NDVI Status</div>
                    <div className="text-[10px] text-stone-500">Satellite provider not configured</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-sky-700" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* 2. FARM DIARY (OPERATIONAL LOGGING) */}
      {/* ==================================================== */}
      {activeSubTab === 'diary' && (
        <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
            <div>
              <h2 className="font-extrabold text-base text-stone-900 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-emerald-700" />
                <span>{lang === 'en' ? 'Farmer Farm Diary & Activity Log' : 'कृषि दैनिकी तथा कार्य अभिलेख'}</span>
              </h2>
              <p className="text-xs text-stone-500 mt-1">
                {lang === 'en'
                  ? 'Track every agricultural event: ploughing, sowing, irrigation, fertilizer, spraying, and harvest.'
                  : 'खेत जोत्ने, बीउ रोप्ने, मल राख्ने, सिँचाइ र बाली भित्र्याउने मिति तथा खर्चको अभिलेख।'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsDiaryModalOpen(true)}
              className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'en' ? '+ Log Farm Operation' : '+ नयाँ कार्य दर्ता'}</span>
            </button>
          </div>

          {/* Diary Entries List */}
          {diaryEntries.length === 0 ? (
            <div className="p-8 text-center text-stone-500 text-xs">
              No farm diary entries yet. Click "+ Log Farm Operation" to record your first field task.
            </div>
          ) : (
            <div className="space-y-3">
              {diaryEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="p-4 rounded-2xl bg-stone-50 border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-100/70 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-emerald-950 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                        {entry.activityType}
                      </span>
                      <span className="text-xs font-bold text-stone-800">{entry.cropName}</span>
                      <span className="text-xs text-stone-400">• {entry.date}</span>
                    </div>

                    <div className="text-xs text-stone-600 font-medium flex items-center gap-3">
                      <span>Plot: {entry.plotName}</span>
                      {entry.costNpr ? <span>Cost: Rs {entry.costNpr}</span> : null}
                      {entry.laborCount ? <span>Labor: {entry.laborCount} persons</span> : null}
                    </div>

                    {entry.notes && (
                      <p className="text-[11px] text-stone-500 italic mt-1">"{entry.notes}"</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteDiaryEntry(entry.id)}
                    className="text-stone-400 hover:text-red-700 p-2 rounded-lg hover:bg-red-50 transition-colors cursor-pointer self-end sm:self-auto"
                    title="Remove Entry"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================================================== */}
      {/* 3. SAVED PREDICTIONS */}
      {/* ==================================================== */}
      {activeSubTab === 'saved' && (
        <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-6">
          <div className="border-b border-stone-200 pb-4">
            <h2 className="font-extrabold text-base text-stone-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-700" />
              <span>{lang === 'en' ? 'Saved Predictions & Agronomic Bookmarks' : 'संग्रहित बाली तथा बजार सिफारिसहरू'}</span>
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              {lang === 'en'
                ? 'Your bookmarked crop recommendations and 4-week market price forecasts.'
                : 'तपाईंले सुरक्षित गर्नुभएका बाली योजना र चार हप्ते बजार मूल्य प्रक्षेपणहरू।'}
            </p>
          </div>

          {savedPredictions.length === 0 ? (
            <div className="p-8 text-center text-stone-500 text-xs">
              No saved predictions. Run a crop recommendation or market forecast to bookmark it here.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {savedPredictions.map((pred) => (
                <div
                  key={pred.id}
                  className="p-5 rounded-2xl bg-stone-50 border border-stone-200 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${
                        pred.type === 'crop_plan' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {pred.type === 'crop_plan' ? 'Crop Recommendation' : 'Market Forecast'}
                      </span>
                      <span className="text-[11px] text-stone-400">{pred.date}</span>
                    </div>

                    <div className="flex items-start gap-3 mt-1">
                      <CropPicture cropName={pred.title} className="w-11 h-11 shrink-0" showBadge={false} />
                      <div>
                        <h3 className="font-bold text-sm text-stone-900">{pred.title}</h3>
                        <p className="text-xs text-stone-600 leading-relaxed mt-0.5">{pred.summary}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-stone-200 text-xs">
                    <button
                      type="button"
                      onClick={() => onNavigate(pred.type === 'crop_plan' ? 'crops' : 'market')}
                      className="text-emerald-800 font-bold hover:underline cursor-pointer"
                    >
                      Open Live Module →
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePrediction(pred.id)}
                      className="text-stone-400 hover:text-red-700 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================================================== */}
      {/* 4. PRICE ALERTS */}
      {/* ==================================================== */}
      {activeSubTab === 'alerts' && (
        <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-6">
          <div className="border-b border-stone-200 pb-4">
            <h2 className="font-extrabold text-base text-stone-900 flex items-center gap-2">
              <Bell className="w-5 h-5 text-emerald-700" />
              <span>{lang === 'en' ? 'Saved Price Alert Rules' : 'सुरक्षित मूल्य अलर्ट नियम'}</span>
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              {lang === 'en'
                ? 'Rules are stored in this browser for manual reference. Prices are not checked automatically and no notifications are sent.'
                : 'नियम यस ब्राउजरमा सन्दर्भका लागि सुरक्षित हुन्छन्। मूल्य स्वतः जाँच वा सूचना पठाइँदैन।'}
            </p>
          </div>

          {alertStorageError && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {alertStorageError}
            </p>
          )}

          <div className="space-y-3">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="p-4 rounded-2xl bg-stone-50 border border-stone-200 flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-xs text-stone-900">{alert.commodityName}</div>
                  <div className="text-[11px] text-stone-500 mt-0.5">
                    {alert.condition === 'rises_above' && `Price above Rs ${alert.targetPrice}`}
                    {alert.condition === 'drops_below' && `Price below Rs ${alert.targetPrice}`}
                    {alert.condition === 'selling_window' && 'Selling-window reference'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${alert.active ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-700'}`}>
                    {alert.active ? 'Active' : 'Paused'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteAlert(alert.id)}
                    className="text-stone-400 hover:text-red-700 p-1 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
            {alerts.length === 0 && (
              <p className="rounded-xl border border-dashed border-stone-300 p-4 text-xs text-stone-500">
                {lang === 'en' ? 'No saved price rules yet.' : 'Үнэний дүрэм хараахан хадгाइएको छैन।'}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Diary Modal Form */}
      {isDiaryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl max-w-lg w-full p-6 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="font-black text-stone-900 text-base flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-emerald-700" />
                <span>Log New Farm Activity</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsDiaryModalOpen(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddDiaryEntry} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-stone-700 block mb-1">Activity Type *</label>
                <select
                  value={newActivity}
                  onChange={(e) => setNewActivity(e.target.value as FarmActivityType)}
                  className="w-full p-2.5 rounded-xl border border-stone-300 font-semibold text-stone-900 bg-white"
                >
                  <option value="Ploughing / Land Prep">Ploughing / Land Prep (खेत जोत्ने)</option>
                  <option value="Seed Sowing / Transplanting">Seed Sowing / Transplanting (बीउ रोप्ने / बेर्ना सार्ने)</option>
                  <option value="Manure & Fertilizer Application">Manure & Fertilizer Application (मल राख्ने)</option>
                  <option value="Weeding & Intercultural">Weeding & Intercultural (गोडमेल)</option>
                  <option value="Irrigation / Watering">Irrigation / Watering (सिँचाइ)</option>
                  <option value="Pest / Disease Spraying">Pest / Disease Spraying (औषधि छर्कने)</option>
                  <option value="Harvesting & Threshing">Harvesting & Threshing (बाली भित्र्याउने)</option>
                  <option value="Post-Harvest Curing & Storage">Post-Harvest Curing & Storage (भण्डारण)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-stone-700 block mb-1">Crop Name *</label>
                  <input
                    type="text"
                    required
                    value={newCropName}
                    onChange={(e) => setNewCropName(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-stone-300 font-medium text-stone-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-700 block mb-1">Plot Name</label>
                  <input
                    type="text"
                    value={newPlotName}
                    onChange={(e) => setNewPlotName(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-stone-300 font-medium text-stone-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-stone-700 block mb-1">Date</label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-stone-300 font-medium text-stone-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-700 block mb-1">Cost (Rs)</label>
                  <input
                    type="number"
                    min="0"
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-stone-300 font-medium text-stone-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-700 block mb-1">Labor</label>
                  <input
                    type="number"
                    min="0"
                    value={newLabor}
                    onChange={(e) => setNewLabor(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-stone-300 font-medium text-stone-900"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-stone-700 block mb-1">Agronomic Notes</label>
                <textarea
                  rows={2}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Seed variety, fertilizer dosage, weather observation..."
                  className="w-full p-2.5 rounded-xl border border-stone-300 font-medium text-stone-900"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDiaryModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-stone-600 font-bold hover:bg-stone-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                >
                  Save to Diary
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
