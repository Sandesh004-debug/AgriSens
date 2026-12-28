import React, { useState } from 'react';
import {
  BarChart3,
  Building2,
  ChartNoAxesCombined,
  ChevronRight,
  CloudSun,
  Cpu,
  Database,
  Languages,
  Leaf,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sprout,
  Sun,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { AppUser, ColorTheme } from '../types';
import type { Language } from '../data/translations';
import { AdminOverview } from './AdminOverview';
import { AdminDashboardPages } from './AdminDashboardPages';

type AdminPage =
  | 'dashboard'
  | 'users'
  | 'farms'
  | 'recommendations'
  | 'markets'
  | 'weather'
  | 'iot'
  | 'models'
  | 'reports'
  | 'settings'
  | 'profile';

interface AdminDashboardProps {
  currentUser: AppUser;
  lang: Language;
  setLang: (lang: Language) => void;
  theme: ColorTheme;
  onToggleTheme: () => void;
  onLogout: () => void;
}

const navigation: Array<{
  label: string;
  items: Array<{ id: AdminPage; title: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    label: 'Administration',
    items: [{ id: 'dashboard', title: 'Dashboard', icon: BarChart3 }],
  },
  {
    label: 'Platform management',
    items: [
      { id: 'users', title: 'User Management', icon: Users },
      { id: 'farms', title: 'Farm Management', icon: Building2 },
      { id: 'recommendations', title: 'Crop Recommendations', icon: Sprout },
      { id: 'markets', title: 'Market Prices', icon: ChartNoAxesCombined },
      { id: 'weather', title: 'Weather Management', icon: CloudSun },
      { id: 'iot', title: 'IoT & Soil Monitoring', icon: Cpu },
    ],
  },
  {
    label: 'Insights & system',
    items: [
      { id: 'models', title: 'Datasets & ML Models', icon: Database },
      { id: 'reports', title: 'Reports & Analytics', icon: Leaf },
      { id: 'settings', title: 'System Settings', icon: Settings },
      { id: 'profile', title: 'Admin Profile', icon: UserRound },
    ],
  },
];

const pageTitles: Record<AdminPage, string> = {
  dashboard: 'Dashboard',
  users: 'User Management',
  farms: 'Farm Management',
  recommendations: 'Crop Recommendations',
  markets: 'Market Price Management',
  weather: 'Weather Management',
  iot: 'IoT & Soil Monitoring',
  models: 'Datasets & ML Models',
  reports: 'Reports & Analytics',
  settings: 'System Settings',
  profile: 'Admin Profile',
};

const pageTitlesNp: Record<AdminPage, string> = {
  dashboard: 'ड्यासबोर्ड',
  users: 'प्रयोगकर्ता व्यवस्थापन',
  farms: 'खेत व्यवस्थापन',
  recommendations: 'बाली सिफारिस',
  markets: 'बजार मूल्य व्यवस्थापन',
  weather: 'मौसम व्यवस्थापन',
  iot: 'IoT तथा माटो अनुगमन',
  models: 'डेटासेट तथा ML मोडेल',
  reports: 'प्रतिवेदन तथा विश्लेषण',
  settings: 'प्रणाली सेटिङ',
  profile: 'प्रशासक प्रोफाइल',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  lang,
  setLang,
  theme,
  onToggleTheme,
  onLogout,
}) => {
  const [activePage, setActivePage] = useState<AdminPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDistrict, setSelectedDistrict] = useState(currentUser.assignedDistrict || 'chitwan');
  const isEnglish = lang === 'en';

  const selectPage = (page: AdminPage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  const renderNavigation = () => (
    <nav aria-label={isEnglish ? 'Admin navigation' : 'प्रशासन नेभिगेसन'} className="space-y-5">
      {navigation.map((group) => (
        <section key={group.label}>
          <h2 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-stone-400">
            {isEnglish ? group.label : group.label === 'Administration' ? 'प्रशासन' : group.label === 'Platform management' ? 'प्लेटफर्म व्यवस्थापन' : 'प्रणाली तथा विश्लेषण'}
          </h2>
          <div className="space-y-1">
            {group.items.map(({ id, title, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={activePage === id ? 'page' : undefined}
                onClick={() => selectPage(id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                  activePage === id
                    ? 'bg-emerald-50 font-semibold text-emerald-950'
                    : 'font-medium text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${activePage === id ? 'text-emerald-800' : 'text-stone-400'}`} />
                <span className="min-w-0 flex-1 truncate">{isEnglish ? title : pageTitlesNp[id]}</span>
                {activePage === id && <ChevronRight className="h-4 w-4 text-emerald-800" />}
              </button>
            ))}
          </div>
        </section>
      ))}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-stone-100 px-5">
        <img src="/agrisense-logo.png" alt="" aria-hidden="true" className="h-12 w-12 shrink-0 rounded-xl object-contain sm:h-14 sm:w-14" />
        <div className="min-w-0">
          <p className="font-display truncate text-base font-extrabold text-stone-900">AgriSense</p>
          <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-emerald-800">{isEnglish ? 'Administration Panel' : 'प्रशासन प्यानल'}</p>
        </div>
        <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label={isEnglish ? 'Close menu' : 'मेनु बन्द गर्नुहोस्'} className="ml-auto rounded-lg p-2 text-stone-500 hover:bg-stone-100 lg:hidden"><X className="h-5 w-5" /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-5">{renderNavigation()}</div>
      <div className="shrink-0 border-t border-stone-100 p-3">
        <div className="mb-2 flex items-center gap-3 rounded-xl px-2 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-900">
            {currentUser.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-bold text-stone-900">{currentUser.name}</span>
            <span className="block truncate text-[10px] capitalize text-stone-500">{currentUser.role}</span>
          </span>
        </div>
        <button type="button" onClick={onLogout} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-red-50 hover:text-red-800">
          <LogOut className="h-4 w-4" />{isEnglish ? 'Log out' : 'लगआउट'}
        </button>
      </div>
    </div>
  );

  return (
    <div className={`app-shell min-h-screen bg-[#F7FAF5] font-sans text-stone-900 antialiased theme-${theme}`}>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-stone-200 bg-white lg:block">{sidebar}</aside>
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={isEnglish ? 'Admin navigation' : 'प्रशासन नेभिगेसन'}>
          <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label={isEnglish ? 'Close menu' : 'मेनु बन्द गर्नुहोस्'} className="absolute inset-0 bg-stone-950/40" />
          <aside className="relative h-full w-[min(20rem,85vw)] shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <div className="min-h-screen lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setMobileMenuOpen(true)} aria-label={isEnglish ? 'Open admin navigation' : 'प्रशासन नेभिगेसन खोल्नुहोस्'} className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 lg:hidden"><Menu className="h-5 w-5" /></button>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-stone-500">AgriSense / Administration</p>
              <h1 className="truncate text-sm font-bold text-stone-900 sm:text-base">{isEnglish ? pageTitles[activePage] : pageTitlesNp[activePage]}</h1>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button type="button" onClick={() => setLang(lang === 'en' ? 'ne' : 'en')} aria-label={isEnglish ? 'Switch language to Nepali' : 'Switch language to English'} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"><Languages className="hidden h-4 w-4 text-emerald-700 sm:block" />{isEnglish ? 'नेपाली' : 'English'}</button>
            <button type="button" onClick={onToggleTheme} aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'} className="rounded-lg p-2 text-stone-600 hover:bg-stone-100">{theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-500" />}</button>
            <button type="button" onClick={onLogout} aria-label={isEnglish ? 'Log out' : 'लगआउट'} className="rounded-lg p-2 text-stone-600 hover:bg-red-50 hover:text-red-800 lg:hidden"><LogOut className="h-4 w-4" /></button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6 lg:p-8">
          {activePage === 'dashboard'
            ? <AdminOverview lang={lang} />
            : <AdminDashboardPages
                page={activePage}
                lang={lang}
                currentUser={currentUser}
                selectedDistrict={selectedDistrict}
                onSelectDistrict={setSelectedDistrict}
                onNavigate={setActivePage}
                onOpenModelMetrics={() => setActivePage('models')}
              />}
        </main>
      </div>
    </div>
  );
};
