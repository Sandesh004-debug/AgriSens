/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Navbar, ActiveTabType } from './components/Navbar';
import { HomeDashboardLayout as HomeDashboard } from './components/HomeDashboardLayout';
import { CropRecommendation } from './components/CropRecommendation';
import { MarketIntelligence } from './components/MarketIntelligence';
import { WeatherView } from './components/WeatherView';
import { AwsIotIntegrationView } from './components/AwsIotIntegrationView';
import { NdviView } from './components/NdviView';
import { MyFarmView } from './components/MyFarmView';
import { TamEvaluationView } from './components/TamEvaluationView';
import { AboutView } from './components/AboutView';
import { HelpView } from './components/HelpView';
import { AuthPage } from './components/AuthPage';
import { AdminFarmerManagement } from './components/AdminFarmerManagement';
import { PublicLandingSite } from './components/PublicLandingSite';
import { AdminDashboard } from './components/AdminDashboard';
import { FarmerDashboard } from './components/FarmerDashboard';
import { AdminOverview } from './components/AdminOverview';
import { ModelEvaluationModal } from './components/ModelEvaluationModal';
import { Language } from './data/translations';
import { normalizeLanguage } from './data/language';
import { LanguageProvider } from './context/LanguageContext';
import { AppUser, ColorTheme, SoilTelemetryReading } from './types';

function isAppUser(value: unknown): value is AppUser {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'id' in value &&
      typeof value.id === 'string' &&
      'name' in value &&
      typeof value.name === 'string' &&
      'email' in value &&
      typeof value.email === 'string' &&
      'role' in value &&
      (value.role === 'farmer' || value.role === 'admin' || value.role === 'superadmin'),
  );
}

function getStoredTheme(): ColorTheme {
  try {
    return localStorage.getItem('agrisense_theme') === 'dark' ? 'dark' : 'light';
  } catch (error) {
    console.error('[App] Failed to restore theme preference:', error);
  }
  return 'light';
}

function getStoredLanguage(): Language | null {
  try {
    return normalizeLanguage(localStorage.getItem('agrisense_language'));
  } catch (error) {
    console.error('[App] Failed to restore language preference:', error);
    return null;
  }
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTabType>('home');
  const [authDefaultMode, setAuthDefaultMode] = useState<'login' | 'register'>('login');
  const [languagePreference, setLanguagePreference] = useState<Language | null>(() => getStoredLanguage());
  const lang = languagePreference ?? 'en';
  const setLang = (language: Language) => setLanguagePreference(language);
  const [theme, setTheme] = useState<ColorTheme>(() => getStoredTheme());
  const [isModelModalOpen, setIsModelModalOpen] = useState<boolean>(false);
  const [selectedDistrict, setSelectedDistrict] = useState<string>('chitwan');
  const [selectedCommodityForMarket, setSelectedCommodityForMarket] = useState<string>('tomato-big');
  const [activeTelemetryForCrops, setActiveTelemetryForCrops] = useState<SoilTelemetryReading | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('agrisense_theme', theme);
    } catch (error) {
      console.error('[App] Failed to save theme preference:', error);
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (languagePreference === null) return;
    try {
      localStorage.setItem('agrisense_language', languagePreference);
    } catch (error) {
      console.error('[App] Failed to save language preference:', error);
    }
  }, [languagePreference]);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const response = await fetch('/api/auth/session');
        if (response.status === 401) return;
        const data = await response.json() as { success?: boolean; user?: AppUser; error?: string };
        if (!response.ok || !data.success || !isAppUser(data.user)) {
          throw new Error(data.error || 'The server returned an invalid session response.');
        }
        if (active) {
          setCurrentUser(data.user);
          setLanguagePreference((current) => current ?? normalizeLanguage(data.user?.preferredLanguage));
          setSelectedDistrict(data.user.assignedDistrict || 'chitwan');
          setActiveTab(data.user.role === 'farmer' ? 'myfarm' : 'admin');
        }
      } catch (error) {
        console.error('[App] Failed to restore authenticated session:', error);
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = (user: AppUser) => {
    setCurrentUser(user);
    setLanguagePreference((current) => current ?? normalizeLanguage(user.preferredLanguage));
    if (user.assignedDistrict) {
      setSelectedDistrict(user.assignedDistrict);
    }
    if (user.role === 'superadmin' || user.role === 'admin') {
      setActiveTab('admin');
    } else {
      setActiveTab('myfarm');
    }
  };

  const handleNavigate = (tab: ActiveTabType) => {
    const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
    if (tab === 'myfarm' && currentUser?.role !== 'farmer') {
      setActiveTab('auth');
      return;
    }
    if ((tab === 'farmers' || tab === 'admin') && !isAdmin) {
      setActiveTab(currentUser ? 'home' : 'auth');
      return;
    }
    setActiveTab(tab);
  };

  const openAuth = (mode: 'login' | 'register') => {
    setAuthDefaultMode(mode);
    setActiveTab('auth');
  };

  const handleLogout = async () => {
    setCurrentUser(null);
    setActiveTab('home');
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error(`Logout failed (HTTP ${response.status}).`);
    } catch (error) {
      console.error('[App] Failed to end server session:', error);
    }
  };

  const handleApplyTelemetryToCropPlan = (telemetry: SoilTelemetryReading, district: string) => {
    setActiveTelemetryForCrops(telemetry);
    if (district) {
      setSelectedDistrict(district);
    }
    handleNavigate('crops');
  };

  const handleNavigateToMarket = (cropIdOrName: string) => {
    const normalizedName = cropIdOrName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const aliases: Record<string, string> = {
      apple: 'apple',
      banana: 'banana',
      cabbage: 'cabbage',
      cauliflower: 'cauli-local',
      chilli: 'chilli-green',
      ginger: 'ginger',
      onion: 'onion-green',
      oniondry: 'onion-green',
      potato: 'potato-red',
      potatored: 'potato-red',
      potatowhite: 'potato-white',
      tomato: 'tomato-big',
      tomatobig: 'tomato-big',
      tomatobignepali: 'tomato-big',
      tomatolocaltunnel: 'tomato-small-tunnel',
    };
    const targetId = aliases[normalizedName] ??
      cropIdOrName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    setSelectedCommodityForMarket(targetId);
    handleNavigate('market');
  };

  const isPublicWebsiteTab = (
    !currentUser && ['home', 'features', 'how', 'services', 'about', 'contact', 'help'].includes(activeTab)
  ) || (
    Boolean(currentUser) && ['features', 'how', 'services', 'contact'].includes(activeTab)
  );

  if (activeTab === 'auth') {
    return (
      <LanguageProvider lang={lang} setLang={setLang}>
        <div
          lang={lang}
          className={`min-h-screen bg-[#F7F8F6] font-sans text-stone-900 antialiased selection:bg-emerald-800 selection:text-white theme-${theme}`}
        >
          <main>
            <AuthPage
              lang={lang}
              onLoginSuccess={handleLogin}
              onCancel={() => handleNavigate('home')}
              defaultMode={authDefaultMode}
            />
          </main>
        </div>
      </LanguageProvider>
    );
  }

  if (currentUser?.role === 'admin' || currentUser?.role === 'superadmin') {
    return (
      <LanguageProvider lang={lang} setLang={setLang}>
        <AdminDashboard
          currentUser={currentUser}
          lang={lang}
          setLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
          onLogout={handleLogout}
        />
      </LanguageProvider>
    );
  }

  if (currentUser?.role === 'farmer') {
    return (
      <LanguageProvider lang={lang} setLang={setLang}>
        <FarmerDashboard
          currentUser={currentUser}
          lang={lang}
          setLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
          onLogout={handleLogout}
          selectedDistrict={selectedDistrict}
          onSelectDistrict={setSelectedDistrict}
        />
      </LanguageProvider>
    );
  }

  if (isPublicWebsiteTab) {
    return (
      <LanguageProvider lang={lang} setLang={setLang}>
        <PublicLandingSite
          lang={lang}
          setLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
          currentUser={currentUser}
          onLogin={() => openAuth('login')}
          onRegister={() => openAuth('register')}
          onDashboard={() => handleNavigate(currentUser?.role === 'farmer' ? 'myfarm' : 'admin')}
          onLogout={handleLogout}
          onNavigate={handleNavigate}
        />
      </LanguageProvider>
    );
  }

  return (
    <LanguageProvider lang={lang} setLang={setLang}>
    <div lang={lang} className={`app-shell flex min-h-screen bg-[#F7F8F6] font-sans text-stone-900 antialiased selection:bg-emerald-800 selection:text-white theme-${theme}`}>
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleNavigate}
        lang={lang}
        setLang={setLang}
        onOpenModelModal={() => setIsModelModalOpen(true)}
        selectedDistrict={selectedDistrict}
        onSelectDistrict={setSelectedDistrict}
        currentUser={currentUser}
        onOpenLoginModal={() => openAuth('login')}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
      >

      {/* Main Content Area */}
      <main className="site-main mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-20 sm:px-6 sm:py-8 lg:px-8 lg:pb-12">
        {activeTab === 'admin' && (
          <AdminOverview lang={lang} />
        )}

        {activeTab === 'farmers' && (
          <AdminFarmerManagement
            lang={lang}
            currentUser={currentUser}
            onNavigateToCropPlan={(d) => {
              setSelectedDistrict(d);
              handleNavigate('crops');
            }}
            onNavigateToIoT={(_deviceId) => {
              handleNavigate('iot');
            }}
          />
        )}

        {activeTab === 'home' && currentUser && (
          <HomeDashboard
            lang={lang}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
            onNavigate={handleNavigate}
            onSelectCommodityForMarket={handleNavigateToMarket}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'crops' && (
          <CropRecommendation
            lang={lang}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
            onNavigateToMarket={handleNavigateToMarket}
            initialTelemetry={activeTelemetryForCrops}
            onClearTelemetry={() => setActiveTelemetryForCrops(null)}
          />
        )}

        {activeTab === 'market' && (
          <MarketIntelligence
            lang={lang}
            onOpenModelModal={() => setIsModelModalOpen(true)}
            initialCommodityId={selectedCommodityForMarket}
          />
        )}

        {activeTab === 'weather' && (
          <WeatherView
            lang={lang}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
            onNavigateToCropPlan={(weatherInfo) => {
              if (weatherInfo?.district) {
                setSelectedDistrict(weatherInfo.district);
              }
              handleNavigate('crops');
            }}
          />
        )}

        {activeTab === 'iot' && (
          <AwsIotIntegrationView
            lang={lang}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
            onApplyTelemetryToCropPlan={handleApplyTelemetryToCropPlan}
            currentUser={currentUser}
            onOpenLoginModal={() => handleNavigate('auth')}
          />
        )}

        {activeTab === 'ndvi' && (
          <NdviView
            lang={lang}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
          />
        )}

        {activeTab === 'myfarm' && (
          <MyFarmView
            lang={lang}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={setSelectedDistrict}
            onNavigate={setActiveTab}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'about' && (
          <AboutView
            lang={lang}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'tam' && <TamEvaluationView lang={lang} />}

        {activeTab === 'help' && <HelpView lang={lang} />}
      </main>

      <footer className="mb-13 mt-auto border-t border-stone-200/80 bg-white py-6 text-xs text-stone-500 lg:mb-0">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6 lg:px-8">
          <p className="font-medium text-stone-600">
            {lang === 'en'
              ? 'AgriSense Nepal — Smart Farming & Market Intelligence'
              : 'एग्रीसेन्स नेपाल — स्मार्ट कृषि तथा बजार जानकारी'}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a href="tel:16600199888" className="whitespace-nowrap hover:text-emerald-800">
              {lang === 'en' ? 'Krishi Helpline: 1660-01-99888' : 'कृषि हेल्पलाइन: १६६०-०१-९९८८८'}
            </a>
            <span aria-hidden="true">·</span>
            <button onClick={() => handleNavigate('contact')} className="whitespace-nowrap hover:text-emerald-800">
              {lang === 'en' ? 'Contact AgriSense' : 'एग्रीसेन्सलाई सम्पर्क'}
            </button>
            <span aria-hidden="true">·</span>
            <button onClick={() => setIsModelModalOpen(true)} className="whitespace-nowrap hover:text-emerald-800">
              {lang === 'en' ? 'ML Validation & Metrics' : 'मेसिन लर्निङ परीक्षण तथा मापन'}
            </button>
          </div>
        </div>
      </footer>

      {/* Transparency & Model Validation Modal */}
      <ModelEvaluationModal
        isOpen={isModelModalOpen}
        onClose={() => setIsModelModalOpen(false)}
        lang={lang}
      />
      </Navbar>
    </div>
    </LanguageProvider>
  );
}
