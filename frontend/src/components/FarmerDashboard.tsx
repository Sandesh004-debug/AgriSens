import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronRight,
  CloudSun,
  Languages,
  Leaf,
  Menu,
  Moon,
  Sprout,
  Sun,
  Tractor,
  UserRound,
  Wheat,
  X,
} from 'lucide-react';
import type { AppUser, ColorTheme, FarmerFarm, SoilTelemetryReading } from '../types';
import type { Language } from '../data/translations';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';
import { CropRecommendation } from './CropRecommendation';
import { MarketIntelligence } from './MarketIntelligence';
import { WeatherView } from './WeatherView';
import { FarmerDashboardPages } from './FarmerDashboardPages';
import { ModelEvaluationModal } from './ModelEvaluationModal';

export type FarmerPage =
  | 'overview'
  | 'farms'
  | 'recommendations'
  | 'market'
  | 'weather'
  | 'soil'
  | 'crops'
  | 'diary'
  | 'advice'
  | 'notifications'
  | 'profile'
  | 'plan';

interface FarmerDashboardProps {
  currentUser: AppUser;
  lang: Language;
  setLang: (lang: Language) => void;
  theme: ColorTheme;
  onToggleTheme: () => void;
  onLogout: () => void;
  selectedDistrict: string;
  onSelectDistrict: (district: string) => void;
}

const groups: Array<{
  label: string;
  items: Array<{ id: FarmerPage; en: string; ne: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    label: 'Farm workspace',
    items: [
      { id: 'overview', en: 'Dashboard Overview', ne: 'ड्यासबोर्ड', icon: BarChart3 },
      { id: 'farms', en: 'My Farm', ne: 'मेरो खेत', icon: Building2 },
      { id: 'crops', en: 'Crop Management', ne: 'बाली व्यवस्थापन', icon: Wheat },
      { id: 'recommendations', en: 'Crop Recommendation', ne: 'बाली सिफारिस', icon: Sprout },
      { id: 'plan', en: 'Farming Plan', ne: 'कृषि योजना', icon: CalendarDays },
      { id: 'diary', en: 'Farm Diary', ne: 'कृषि दैनिकी', icon: BookOpen },
    ],
  },
  {
    label: 'Farm information',
    items: [
      { id: 'market', en: 'Market Intelligence', ne: 'बजार जानकारी', icon: BarChart3 },
      { id: 'weather', en: 'Weather Forecast', ne: 'मौसम पूर्वानुमान', icon: CloudSun },
      { id: 'soil', en: 'Soil Monitoring', ne: 'माटो अनुगमन', icon: Leaf },
      { id: 'advice', en: 'Smart Farming Advice', ne: 'कृषि सुझाव', icon: Tractor },
    ],
  },
  {
    label: 'Account',
    items: [
      { id: 'notifications', en: 'Notifications', ne: 'सूचनाहरू', icon: Bell },
      { id: 'profile', en: 'Profile & Settings', ne: 'प्रोफाइल र सेटिङ', icon: UserRound },
    ],
  },
];

const titleNp: Record<FarmerPage, string> = {
  overview: 'ड्यासबोर्ड',
  farms: 'मेरो खेत',
  recommendations: 'बाली सिफारिस',
  market: 'बजार जानकारी',
  weather: 'मौसम पूर्वानुमान',
  soil: 'माटो अनुगमन',
  crops: 'बाली व्यवस्थापन',
  diary: 'कृषि दैनिकी',
  advice: 'कृषि सुझाव',
  notifications: 'सूचनाहरू',
  profile: 'प्रोफाइल र सेटिङ',
  plan: 'कृषि योजना',
};

function districtKey(value: string | undefined): string | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return Object.entries(NEPAL_DISTRICT_PRESETS).find(([key, item]) =>
    key.toLowerCase() === normalized || item.name.split(' (')[0].toLowerCase() === normalized,
  )?.[0] ?? null;
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    throw new Error('The AgriSense API returned a web page instead of JSON. Restart the backend so its API routes are loaded.');
  }
  let result: T & { success?: boolean; error?: string };
  try {
    result = await response.json() as T & { success?: boolean; error?: string };
  } catch {
    throw new Error('The AgriSense API returned invalid JSON.');
  }
  if (!response.ok || result.success === false) {
    throw new Error(result.error || `Request failed (HTTP ${response.status}).`);
  }
  return result;
}

export const FarmerDashboard: React.FC<FarmerDashboardProps> = ({
  currentUser,
  lang,
  setLang,
  theme,
  onToggleTheme,
  onLogout,
  selectedDistrict,
  onSelectDistrict,
}) => {
  const [activePage, setActivePage] = useState<FarmerPage>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [farms, setFarms] = useState<FarmerFarm[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [weatherDistrict, setWeatherDistrict] = useState(selectedDistrict);
  const [weatherDistrictManuallySelected, setWeatherDistrictManuallySelected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [farmError, setFarmError] = useState<string | null>(null);
  const [farmVersion, setFarmVersion] = useState(0);
  const [selectedCommodityId, setSelectedCommodityId] = useState('tomato-big');
  const [isModelModalOpen, setIsModelModalOpen] = useState(false);
  const [sensorReading, setSensorReading] = useState<SoilTelemetryReading | null>(null);
  const isEnglish = lang === 'en';

  useEffect(() => {
    let active = true;
    const loadFarmerSummary = async () => {
      try {
        const [farmResponse, notificationResponse] = await Promise.all([
          fetch('/api/farmer/farms'),
          fetch('/api/farmer/notifications'),
        ]);
        const [farmData, notificationData] = await Promise.all([
          readJson<{ farms: FarmerFarm[] }>(farmResponse),
          readJson<{ unreadCount: number }>(notificationResponse),
        ]);
        if (!active) return;
        setFarms(farmData.farms);
        setUnreadCount(notificationData.unreadCount);
        setFarmError(null);
        setSelectedFarmId((current) => {
          if (current && farmData.farms.some((farm) => farm.id === current)) return current;
          return farmData.farms.find((farm) => farm.isPrimary)?.id ?? farmData.farms[0]?.id ?? '';
        });
      } catch (error) {
        if (!active) return;
        setFarmError(error instanceof Error ? error.message : 'Could not load your farm information.');
      }
    };
    void loadFarmerSummary();
    return () => {
      active = false;
    };
  }, [farmVersion]);

  useEffect(() => {
    let active = true;
    const refreshUnreadCount = async () => {
      try {
        const response = await fetch('/api/farmer/notifications');
        const data = await readJson<{ unreadCount: number }>(response);
        if (active) setUnreadCount(data.unreadCount);
      } catch (error) {
        if (active) console.error('[FarmerDashboard] Could not refresh notification count:', error);
      }
    };
    const intervalId = window.setInterval(() => void refreshUnreadCount(), 30_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const selectedFarm = useMemo(
    () => farms.find((farm) => farm.id === selectedFarmId) ?? null,
    [farms, selectedFarmId],
  );
  const selectedFarmDistrict = districtKey(selectedFarm?.district);

  useEffect(() => {
    const normalizedDistrict = districtKey(selectedDistrict) ?? 'chitwan';
    if (normalizedDistrict !== selectedDistrict) onSelectDistrict(normalizedDistrict);
  }, [selectedDistrict, onSelectDistrict]);

  useEffect(() => {
    if (!weatherDistrictManuallySelected) setWeatherDistrict(selectedDistrict);
  }, [selectedDistrict, weatherDistrictManuallySelected]);

  useEffect(() => {
    if (selectedFarmDistrict) onSelectDistrict(selectedFarmDistrict);
  }, [selectedFarmId, selectedFarmDistrict, onSelectDistrict]);

  useEffect(() => {
    if (activePage !== 'recommendations' || !selectedFarmId) {
      setSensorReading(null);
      return;
    }
    let active = true;
    fetch(`/api/farmer/soil/${encodeURIComponent(selectedFarmId)}`)
      .then(async (response) => {
        const data = await readJson<{ device?: { status: string }; reading?: SoilTelemetryReading | null }>(response);
        return data.device?.status === 'online' ? data.reading ?? null : null;
      })
      .then((reading) => { if (active) setSensorReading(reading); })
      .catch((error: unknown) => {
        if (active) setSensorReading(null);
        console.error('[FarmerDashboard] Farm sensor reading unavailable:', error);
      });
    return () => { active = false; };
  }, [activePage, selectedFarmId]);

  const activeTitle = groups.flatMap((group) => group.items).find((item) => item.id === activePage);
  const selectPage = (page: FarmerPage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };
  const refreshFarms = () => setFarmVersion((version) => version + 1);
  const handleFarmSelect = (farmId: string) => {
    setSensorReading(null);
    setSelectedFarmId(farmId);
    const farm = farms.find((item) => item.id === farmId);
    const farmDistrict = districtKey(farm?.district);
    if (farmDistrict) {
      onSelectDistrict(farmDistrict);
      setWeatherDistrict(farmDistrict);
      setWeatherDistrictManuallySelected(false);
    }
  };
  const handleWeatherDistrictSelect = (district: string) => {
    setWeatherDistrict(district);
    setWeatherDistrictManuallySelected(true);
  };
  const navigateToMarket = (commodityId: string) => {
    setSelectedCommodityId(commodityId);
    setActivePage('market');
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-stone-100 px-5">
        <img src="/agrisense-logo.png" alt="" aria-hidden="true" className="h-12 w-12 shrink-0 rounded-xl object-contain sm:h-14 sm:w-14" />
        <div className="min-w-0">
          <p className="truncate text-base font-extrabold text-stone-900">AgriSense</p>
          <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-emerald-800">{isEnglish ? 'Farmer Dashboard' : 'किसान ड्यासबोर्ड'}</p>
        </div>
        <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label={isEnglish ? 'Close menu' : 'मेनु बन्द गर्नुहोस्'} className="ml-auto rounded-lg p-2 text-stone-500 hover:bg-stone-100 lg:hidden"><X className="h-5 w-5" /></button>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5" aria-label={isEnglish ? 'Farmer navigation' : 'किसान नेभिगेसन'}>
        {groups.map((group) => (
          <section key={group.label}>
            <h2 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-stone-400">
              {isEnglish ? group.label : group.label === 'Farm workspace' ? 'कृषि कार्यक्षेत्र' : group.label === 'Farm information' ? 'कृषि जानकारी' : 'खाता'}
            </h2>
            <div className="space-y-1">
              {group.items.map(({ id, en, ne, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-current={activePage === id ? 'page' : undefined}
                  onClick={() => selectPage(id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                    activePage === id ? 'bg-emerald-50 font-semibold text-emerald-950' : 'font-medium text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${activePage === id ? 'text-emerald-800' : 'text-stone-400'}`} />
                  <span className="min-w-0 flex-1 truncate">{isEnglish ? en : ne}</span>
                  {id === 'notifications' && unreadCount > 0 && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">{unreadCount}</span>
                  )}
                  {activePage === id && <ChevronRight className="h-4 w-4 text-emerald-800" />}
                </button>
              ))}
            </div>
          </section>
        ))}
      </nav>
      <div className="shrink-0 space-y-1 border-t border-stone-100 p-3">
        <button type="button" onClick={onLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium text-stone-600 hover:bg-stone-50">
          <UserRound className="h-4 w-4" />{isEnglish ? 'Sign out' : 'बाहिरिनुहोस्'}
        </button>
        <div className="truncate px-3 pb-1 pt-2 text-xs text-stone-500">{currentUser.name} · {currentUser.farmerId}</div>
      </div>
    </div>
  );

  return (
    <div className="app-shell flex min-h-screen bg-[#F7FAF5] text-stone-900">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-stone-200 bg-white lg:block">{sidebar}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setMobileMenuOpen(true)} aria-label={isEnglish ? 'Open navigation menu' : 'नेभिगेसन मेनु खोल्नुहोस्'} className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-stone-400">AgriSense /</p>
              <h1 className="truncate text-lg font-bold text-stone-900">{activeTitle ? (isEnglish ? activeTitle.en : titleNp[activePage]) : 'AgriSense'}</h1>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <label className="hidden items-center gap-2 sm:flex">
              <span className="sr-only">{isEnglish ? 'Selected farm' : 'छानिएको खेत'}</span>
              <Building2 className="h-4 w-4 text-emerald-700" />
              <select value={selectedFarmId} onChange={(event) => handleFarmSelect(event.target.value)} className="max-w-44 rounded-lg border border-stone-200 bg-white px-2 py-2 text-xs font-medium text-stone-700">
                {farms.length === 0 && <option value="">{isEnglish ? 'No farm registered' : 'खेत दर्ता छैन'}</option>}
                {farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}{farm.isPrimary ? ` (${isEnglish ? 'Primary' : 'मुख्य'})` : ''}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => selectPage('notifications')} aria-label={isEnglish ? `Notifications, ${unreadCount} unread` : `सूचनाहरू, ${unreadCount} नपढिएको`} className="relative rounded-lg p-2 text-stone-600 hover:bg-stone-100">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" />}
            </button>
            <button type="button" onClick={() => setLang(isEnglish ? 'ne' : 'en')} aria-label={isEnglish ? 'Switch to Nepali' : 'Switch to English'} className="flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100">
              <Languages className="hidden h-4 w-4 sm:block" />{isEnglish ? 'नेपाली' : 'English'}
            </button>
            <button type="button" onClick={onToggleTheme} aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'} className="rounded-lg p-2 text-stone-600 hover:bg-stone-100">
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-500" />}
            </button>
            <button type="button" onClick={() => selectPage('profile')} className="hidden max-w-36 truncate rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 sm:block">{currentUser.name}</button>
          </div>
        </header>

        {farmError && (
          <div role="alert" className="mx-4 mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:mx-6">
            {farmError}
          </div>
        )}
        {selectedFarmId && (
          <div className="border-b border-stone-100 bg-white px-4 py-2 sm:hidden">
            <label className="flex items-center gap-2 text-xs text-stone-600">
              <Building2 className="h-4 w-4 text-emerald-700" />
              <select value={selectedFarmId} onChange={(event) => handleFarmSelect(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-2 py-2">
                {farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}
              </select>
            </label>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-10 sm:px-6 lg:px-8">
          {activePage === 'recommendations' && (
            <CropRecommendation key={selectedFarmId}
              lang={lang}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={onSelectDistrict}
              onNavigateToMarket={navigateToMarket}
              farmerId={currentUser.farmerId}
              initialTelemetry={sensorReading}
              onClearTelemetry={() => setSensorReading(null)}
            />
          )}
          {activePage === 'market' && (
            <MarketIntelligence
              lang={lang}
              onOpenModelModal={() => setIsModelModalOpen(true)}
              initialCommodityId={selectedCommodityId}
              priceAlertsEnabled
            />
          )}
          {activePage === 'weather' && (
            <WeatherView lang={lang} selectedDistrict={weatherDistrict} onSelectDistrict={handleWeatherDistrictSelect} onNavigateToCropPlan={() => selectPage('recommendations')} />
          )}
          {!['recommendations', 'market', 'weather'].includes(activePage) && (
            <FarmerDashboardPages
              page={activePage}
              currentUser={currentUser}
              lang={lang}
              selectedDistrict={selectedDistrict}
              selectedFarmId={selectedFarmId}
              farms={farms}
              onSelectFarm={handleFarmSelect}
              onNavigate={selectPage}
              onFarmChanged={refreshFarms}
              onUnreadCountChange={setUnreadCount}
              onSetLang={setLang}
              theme={theme}
              onToggleTheme={onToggleTheme}
            />
          )}
        </main>
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={isEnglish ? 'Farmer navigation' : 'किसान नेभिगेसन'}>
          <button type="button" onClick={() => setMobileMenuOpen(false)} className="absolute inset-0 bg-stone-950/40" aria-label={isEnglish ? 'Close menu' : 'मेनु बन्द गर्नुहोस्'} />
          <aside className="relative h-full w-[min(21rem,88vw)] shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <ModelEvaluationModal isOpen={isModelModalOpen} onClose={() => setIsModelModalOpen(false)} lang={lang} />
    </div>
  );
};
