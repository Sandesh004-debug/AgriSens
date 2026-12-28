import React, { useState } from 'react';
import {
  BookOpen,
  Building,
  ChevronRight,
  CloudSun,
  Cpu,
  HelpCircle,
  Home,
  Languages,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Satellite,
  ShieldCheck,
  Sprout,
  Sun,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { Language, TRANSLATIONS } from '../data/translations';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';
import { localizeDistrictName } from '../data/localization';
import { AppUser } from '../types';

export type ActiveTabType =
  | 'home'
  | 'crops'
  | 'market'
  | 'weather'
  | 'iot'
  | 'ndvi'
  | 'myfarm'
  | 'admin'
  | 'farmers'
  | 'about'
  | 'tam'
  | 'help'
  | 'auth'
  | 'features'
  | 'how'
  | 'services'
  | 'contact';

interface NavbarProps {
  activeTab: ActiveTabType;
  setActiveTab: (tab: ActiveTabType) => void;
  lang: Language;
  setLang: (lang: Language) => void;
  onOpenModelModal: () => void;
  selectedDistrict: string;
  onSelectDistrict: (districtKey: string) => void;
  currentUser: AppUser | null;
  onOpenLoginModal: () => void;
  onLogout: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  children: React.ReactNode;
}

type NavItem = {
  id: ActiveTabType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  lang,
  setLang,
  onOpenModelModal,
  selectedDistrict,
  onSelectDistrict,
  currentUser,
  onOpenLoginModal,
  onLogout,
  theme,
  onToggleTheme,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const t = TRANSLATIONS[lang];
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const sections: Array<{ title: string; items: NavItem[] }> = [
    {
      title: lang === 'en' ? 'Farm workspace' : 'कृषि कार्यक्षेत्र',
      items: [
        { id: 'home', label: t.navHome, icon: Home },
        { id: 'crops', label: t.navCrops, icon: Sprout },
        { id: 'market', label: t.navMarket, icon: TrendingUp },
        { id: 'weather', label: t.navWeather, icon: CloudSun },
        { id: 'myfarm', label: t.navMyFarm, icon: Building },
      ],
    },
    {
      title: lang === 'en' ? 'Sensors & remote data' : 'सेन्सर तथा रिमोट डाटा',
      items: [
        { id: 'iot', label: lang === 'en' ? 'IoT Sensors' : 'IoT सेन्सर', icon: Cpu },
        { id: 'ndvi', label: lang === 'en' ? 'NDVI Satellite' : 'NDVI उपग्रह', icon: Satellite },
      ],
    },
    {
      title: lang === 'en' ? 'Study & support' : 'अध्ययन तथा सहयोग',
      items: [
      ...(!currentUser
        ? [
            { id: 'features' as const, label: lang === 'en' ? 'Features' : 'विशेषताहरू', icon: Sprout },
            { id: 'how' as const, label: lang === 'en' ? 'How It Works' : 'कसरी काम गर्छ', icon: BookOpen },
            { id: 'services' as const, label: lang === 'en' ? 'Services' : 'सेवाहरू', icon: Building },
            { id: 'contact' as const, label: lang === 'en' ? 'Contact' : 'सम्पर्क', icon: HelpCircle },
          ]
        : []),
        ...(isAdmin
        ? [
            { id: 'admin' as const, label: lang === 'en' ? 'Admin Overview' : 'प्रशासन अवलोकन', icon: ShieldCheck },
            { id: 'farmers' as const, label: lang === 'en' ? 'Farmers (Admin)' : 'किसान (प्रशासन)', icon: Users },
          ]
          : []),
        { id: 'about', label: lang === 'en' ? 'About AgriSense' : 'एग्रीसेन्स बारे', icon: BookOpen },
        { id: 'tam', label: lang === 'en' ? 'TAM Usability' : 'TAM उपयोगिता', icon: ShieldCheck },
        { id: 'help', label: t.navHelp, icon: HelpCircle },
      ],
    },
  ];

  const pageTitles: Record<ActiveTabType, string> = {
    home: t.navHome,
    crops: t.navCrops,
    market: t.navMarket,
    weather: t.navWeather,
    iot: lang === 'en' ? 'IoT Sensors' : 'IoT सेन्सर',
    ndvi: lang === 'en' ? 'NDVI Satellite' : 'NDVI उपग्रह',
    myfarm: t.navMyFarm,
    admin: lang === 'en' ? 'Admin Overview' : 'प्रशासन अवलोकन',
    farmers: lang === 'en' ? 'Farmers (Admin)' : 'किसान (प्रशासन)',
    about: lang === 'en' ? 'About AgriSense' : 'एग्रीसेन्स बारे',
    tam: lang === 'en' ? 'TAM Usability' : 'TAM उपयोगिता',
    help: t.navHelp,
    auth: lang === 'en' ? 'Sign In / Register' : 'प्रवेश / दर्ता',
    features: lang === 'en' ? 'Features' : 'विशेषताहरू',
    how: lang === 'en' ? 'How It Works' : 'कसरी काम गर्छ',
    services: lang === 'en' ? 'Services' : 'सेवाहरू',
    contact: lang === 'en' ? 'Contact' : 'सम्पर्क',
  };

  const closeMenu = () => setMobileMenuOpen(false);

  const handleItemClick = (id: ActiveTabType) => {
    setActiveTab(id);
    closeMenu();
  };

  const handleSignIn = () => {
    onOpenLoginModal();
    closeMenu();
  };

  const renderNavSections = (mobile = false) => (
    <nav className="space-y-4" aria-label={lang === 'en' ? 'Main navigation' : 'मुख्य नेभिगेसन'}>
      {sections.map((section) => (
        <section key={section.title}>
          <h2 className="mb-1.5 px-3 text-[11px] font-medium text-stone-400">
            {section.title}
          </h2>
          <div className="space-y-0.5">
            {section.items.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleItemClick(id)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-900 font-semibold'
                      : 'text-stone-600 font-medium hover:bg-stone-50 hover:text-stone-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-emerald-700' : 'text-stone-500'}`} />
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  {isActive && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-emerald-700" />}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {mobile && (
        <div className="border-t border-stone-200 pt-3">
          <button
            type="button"
            onClick={() => {
              onOpenModelModal();
              closeMenu();
            }}
            className="flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-sm font-medium text-stone-600 hover:bg-stone-50 hover:text-stone-900"
          >
            <ShieldCheck className="h-4 w-4 text-stone-500" />
            {t.modelTransparency}
          </button>
          {currentUser && (
            <button
              type="button"
              onClick={() => {
                onLogout();
                closeMenu();
              }}
              className="mt-1 flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-sm font-medium text-stone-600 hover:bg-stone-50 hover:text-stone-900"
            >
              <LogOut className="h-4 w-4 text-stone-500" />
              {lang === 'en' ? 'Sign Out' : 'बाहिरिनुहोस्'}
            </button>
          )}
        </div>
      )}
    </nav>
  );

  return (
    <>
      <div className="flex min-h-screen w-full bg-[#F7F8F6] text-stone-900">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-stone-200/90 bg-white select-none lg:flex">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="flex h-14 shrink-0 cursor-pointer items-center gap-2 border-b border-stone-100 px-5 text-left"
        >
          <img src="/agrisense-logo.png" alt="" aria-hidden="true" className="h-8 w-8 shrink-0 rounded-lg object-contain" />
          <span className="font-display whitespace-nowrap text-lg font-bold tracking-tight text-stone-900">
            AgriSense
          </span>
        </button>

        <div className="flex-1 overflow-y-auto px-3 py-3.5">{renderNavSections()}</div>

        <div className="shrink-0 space-y-2 border-t border-stone-100 p-3">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-left text-xs font-medium text-stone-600 hover:bg-stone-50"
          >
            {theme === 'light' ? <Moon className="h-4 w-4 text-stone-500" /> : <Sun className="h-4 w-4 text-amber-500" />}
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
          <button
            type="button"
            onClick={onOpenModelModal}
            className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-left text-xs font-medium text-stone-600 hover:bg-stone-50"
          >
            <ShieldCheck className="h-4 w-4 text-stone-500" />
            <span className="truncate">{t.modelTransparency}</span>
          </button>
          {currentUser ? (
            <div className="flex items-center gap-2 rounded-xl px-2 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-stone-900">{currentUser.name}</p>
                <p className="truncate text-[11px] text-stone-500">{currentUser.farmerId || currentUser.role}</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title={lang === 'en' ? 'Sign Out' : 'बाहिरिनुहोस्'}
                aria-label={lang === 'en' ? 'Sign Out' : 'बाहिरिनुहोस्'}
                className="rounded-md p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-800 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-900"
            >
              <LogIn className="h-4 w-4" />
              {lang === 'en' ? 'Sign In / Register' : 'प्रवेश / दर्ता'}
            </button>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 h-14 shrink-0 border-b border-stone-200/80 bg-white/95 backdrop-blur-sm lg:h-16">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={lang === 'en' ? 'Open navigation menu' : 'नेभिगेसन मेनु खोल्नुहोस्'}
            className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 truncate">
            <span className="font-display flex items-center gap-2 truncate text-base font-bold text-stone-900 lg:hidden">
              <img src="/agrisense-logo.png" alt="" aria-hidden="true" className="h-7 w-7 shrink-0 rounded-md object-contain" />
              AgriSense
            </span>
            <div className="hidden items-center gap-2 text-sm lg:flex">
              <span className="text-stone-400">AgriSense</span>
              <span aria-hidden="true" className="text-stone-300">/</span>
              <span className="font-display truncate font-semibold text-stone-900">{pageTitles[activeTab]}</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <label className="flex items-center gap-1.5 text-stone-500" aria-label={t.currentLocation}>
            <MapPin className="h-3.5 w-3.5 text-emerald-700" />
            <select
              value={selectedDistrict}
              onChange={(event) => onSelectDistrict(event.target.value)}
              className="max-w-36.25 cursor-pointer border-0 bg-transparent py-2 text-xs font-semibold text-stone-800 outline-none max-[480px]:max-w-25 max-[380px]:max-w-22.5 max-[380px]:text-[10px] sm:max-w-50"
              title={lang === 'en' ? 'Change active district' : 'सक्रिय जिल्ला परिवर्तन गर्नुहोस्'}
            >
              {Object.entries(NEPAL_DISTRICT_PRESETS).map(([key, district]) => (
                <option key={key} value={key}>
                  {localizeDistrictName(district.name.split(' (')[0], lang)}
                </option>
              ))}
            </select>
          </label>
          <span className="h-6 w-px bg-stone-200" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
            aria-label={lang === 'en' ? 'Switch to Nepali' : 'अङ्ग्रेजीमा बदल्नुहोस्'}
            title={lang === 'en' ? 'Switch to Nepali' : 'अङ्ग्रेजीमा बदल्नुहोस्'}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100"
          >
            <Languages className="hidden h-4 w-4 text-emerald-700 sm:block" />
            {lang === 'en' ? 'नेपाली' : 'English'}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="rounded-lg p-2 text-stone-600 transition-colors hover:bg-stone-100"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-500" />}
          </button>
          {!currentUser && (
            <button
              type="button"
              onClick={handleSignIn}
              className="whitespace-nowrap rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 max-[380px]:px-2 max-[380px]:text-[10px] lg:hidden"
            >
              {lang === 'en' ? 'Sign In' : 'प्रवेश'}
            </button>
          )}
        </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={lang === 'en' ? 'Navigation menu' : 'नेभिगेसन मेनु'}>
          <button
            type="button"
            onClick={closeMenu}
            className="absolute inset-0 bg-stone-950/30"
            aria-label={lang === 'en' ? 'Close navigation menu' : 'नेभिगेसन मेनु बन्द गर्नुहोस्'}
          />
          <aside className="relative flex h-full w-[min(20rem,85vw)] flex-col bg-white text-stone-900 shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-stone-100 px-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-800">
                  <Sprout className="h-4 w-4 text-white" />
                </span>
                <span className="font-display font-bold text-stone-900">
                  AgriSense
                </span>
              </div>
              <button type="button" onClick={closeMenu} aria-label={lang === 'en' ? 'Close menu' : 'मेनु बन्द गर्नुहोस्'} className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">{renderNavSections(true)}</div>
            <div className="border-t border-stone-200 p-3">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-stone-600 hover:bg-stone-50"
              >
                {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-500" />}
                {theme === 'light' ? 'Dark mode' : 'Light mode'}
              </button>
            </div>
          </aside>
        </div>
      )}

      <nav className="fixed bottom-0 left-0 right-0 z-30 grid h-13 grid-cols-5 items-center border-t border-stone-200 bg-white/95 px-2 backdrop-blur-sm lg:hidden" aria-label={lang === 'en' ? 'Quick navigation' : 'द्रुत नेभिगेसन'}>
        {[
          { id: 'home' as const, label: t.navHome, icon: Home },
          { id: 'crops' as const, label: lang === 'en' ? 'Crops' : 'बाली', icon: Sprout },
          { id: 'market' as const, label: lang === 'en' ? 'Market' : 'बजार', icon: TrendingUp },
          { id: 'weather' as const, label: lang === 'en' ? 'Weather' : 'मौसम', icon: CloudSun },
          { id: 'myfarm' as const, label: lang === 'en' ? 'My Farm' : 'मेरो खेत', icon: Building },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => handleItemClick(id)}
            aria-current={activeTab === id ? 'page' : undefined}
            className={`flex min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap text-sm font-medium ${
              activeTab === id ? 'bg-emerald-50 text-emerald-900' : 'text-stone-500 hover:bg-stone-50 hover:text-stone-800'
            }`}
          >
            <Icon className={`h-4 w-4 ${activeTab === id ? 'text-emerald-700' : ''}`} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {children}
      </div>
      </div>
    </>
  );
};
