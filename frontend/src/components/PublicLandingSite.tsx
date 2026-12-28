import React, { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  CloudSun,
  Cpu,
  Droplets,
  Languages,
  Leaf,
  Menu,
  Moon,
  Sprout,
  Sun,
  TrendingUp,
  Workflow,
  X,
} from 'lucide-react';
import type { Language } from '../data/translations';
import { translateText } from '../data/language';
import type { AppUser, ColorTheme } from '../types';
import type { ActiveTabType } from './Navbar';

type PublicSection = 'home' | 'features' | 'how' | 'services' | 'about' | 'vision' | 'contact';

interface PublicLandingSiteProps {
  lang: Language;
  setLang: (lang: Language) => void;
  theme: ColorTheme;
  onToggleTheme: () => void;
  currentUser: AppUser | null;
  onLogin: () => void;
  onRegister: () => void;
  onDashboard: () => void;
  onLogout: () => void;
  onNavigate: (tab: ActiveTabType) => void;
}

const t = translateText;
const heroImage = 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=2400&q=85';
const aboutImage = 'https://images.unsplash.com/photo-1464226184884-fa280b87c399?auto=format&fit=crop&w=1200&q=85';

const navItems: { id: PublicSection; en: string; ne: string }[] = [
  { id: 'home', en: 'Home', ne: 'गृहपृष्ठ' },
  { id: 'features', en: 'Features', ne: 'विशेषताहरू' },
  { id: 'how', en: 'How It Works', ne: 'कसरी काम गर्छ' },
  { id: 'services', en: 'Services', ne: 'सेवाहरू' },
  { id: 'about', en: 'About Us', ne: 'हाम्रो बारेमा' },
  { id: 'contact', en: 'Contact', ne: 'सम्पर्क' },
];

export const PublicLandingSite: React.FC<PublicLandingSiteProps> = ({
  lang,
  setLang,
  theme,
  onToggleTheme,
  currentUser,
  onLogin,
  onRegister,
  onDashboard,
  onLogout,
  onNavigate,
}) => {
  const [activeSection, setActiveSection] = useState<PublicSection>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [contactStatus, setContactStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [contactSending, setContactSending] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      const visibleSections = entries
        .filter((entry) => entry.isIntersecting)
        .sort((left, right) => right.intersectionRatio - left.intersectionRatio);
      const visibleId = visibleSections[0]?.target.id as PublicSection | undefined;
      if (visibleId && navItems.some((item) => item.id === visibleId)) setActiveSection(visibleId);
    }, { rootMargin: '-20% 0px -60% 0px', threshold: [0, 0.1, 0.25, 0.5] });
    navItems.forEach(({ id }) => {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, []);

  const scrollTo = (id: PublicSection) => {
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const submitContact = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setContactStatus(null);
    setContactSending(true);
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.get('name'),
          email: values.get('email'),
          subject: values.get('subject'),
          message: values.get('message'),
        }),
      });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) {
        throw new Error(result.error || t(lang, 'Your message could not be sent. Please try again later.', 'तपाईंको सन्देश पठाउन सकिएन। पछि फेरि प्रयास गर्नुहोस्।'));
      }
      form.reset();
      setContactStatus({
        kind: 'success',
        message: t(lang, 'Your message was delivered. Thank you for contacting AgriSense.', 'तपाईंको सन्देश पठाइयो। एग्रीसेन्सलाई सम्पर्क गर्नुभएकोमा धन्यवाद।'),
      });
    } catch (error) {
      setContactStatus({
        kind: 'error',
        message: error instanceof Error ? error.message : t(lang, 'Your message could not be sent. Please try again later.', 'तपाईंको सन्देश पठाउन सकिएन। पछि फेरि प्रयास गर्नुहोस्।'),
      });
    } finally {
      setContactSending(false);
    }
  };

  const featureCards = [
    {
      icon: Sprout,
      title: t(lang, 'AI Crop Recommendation', 'एआई बाली सिफारिस'),
      body: t(lang, 'Explore crop suitability using soil nutrients, temperature, humidity, pH, rainfall and region.', 'माटोका पोषक तत्व, तापक्रम, आर्द्रता, pH, वर्षा र क्षेत्रका आधारमा बाली उपयुक्तता हेर्नुहोस्।'),
      tab: 'crops' as const,
    },
    {
      icon: TrendingUp,
      title: t(lang, 'Market Intelligence', 'बजार जानकारी'),
      body: t(lang, 'Review available market observations, historical trends and separately labelled forecasts.', 'उपलब्ध बजार विवरण, ऐतिहासिक प्रवृत्ति र छुट्टै चिनाइएका पूर्वानुमान हेर्नुहोस्।'),
      tab: 'market' as const,
    },
    {
      icon: CloudSun,
      title: t(lang, 'Weather Forecasting', 'मौसम पूर्वानुमान'),
      body: t(lang, 'Check provider-backed forecasts and farming advisories for supported Nepal locations.', 'समर्थित नेपाली स्थानका लागि मौसम पूर्वानुमान र कृषि सल्लाह हेर्नुहोस्।'),
      tab: 'weather' as const,
    },
    {
      icon: Droplets,
      title: t(lang, 'Soil Monitoring', 'माटो अनुगमन'),
      body: t(lang, 'See soil moisture, temperature and pH only when a connected sensor provides those readings.', 'जडित सेन्सरले उपलब्ध गराएको माटोको चिस्यान, तापक्रम र pH मात्र हेर्नुहोस्।'),
      tab: 'iot' as const,
    },
    {
      icon: Leaf,
      title: t(lang, 'Smart Farming Insights', 'स्मार्ट कृषि जानकारी'),
      body: t(lang, 'Use recommendations and available agronomic information to support practical farm planning.', 'व्यावहारिक कृषि योजना बनाउन सिफारिस र उपलब्ध कृषि जानकारी प्रयोग गर्नुहोस्।'),
      tab: 'crops' as const,
    },
    {
      icon: Workflow,
      title: t(lang, 'Farm Management', 'खेत व्यवस्थापन'),
      body: t(lang, 'Keep farm details, field activities and saved planning records together in your workspace.', 'खेतको विवरण, कृषि गतिविधि र सुरक्षित योजना एउटै कार्यक्षेत्रमा राख्नुहोस्।'),
      tab: 'myfarm' as const,
    },
  ];

  const services = [
    { icon: Sprout, title: t(lang, 'Crop Planning Assistance', 'बाली योजना सहयोग'), tab: 'crops' as const },
    { icon: BarChart3, title: t(lang, 'Agricultural Market Analysis', 'कृषि बजार विश्लेषण'), tab: 'market' as const },
    { icon: CloudSun, title: t(lang, 'Weather Information', 'मौसम जानकारी'), tab: 'weather' as const },
    { icon: Cpu, title: t(lang, 'Soil Health Monitoring', 'माटो स्वास्थ्य अनुगमन'), tab: 'iot' as const },
    { icon: Workflow, title: t(lang, 'Digital Farm Management', 'डिजिटल खेत व्यवस्थापन'), tab: 'myfarm' as const },
  ];

  const benefits = [
    t(lang, 'Data sources and model limits are visible.', 'तथ्याङ्कका स्रोत र मोडेलका सीमाहरू देखाइन्छन्।'),
    t(lang, 'Information is organized for easier review.', 'जानकारीलाई बुझ्न सजिलो गरी मिलाइएको छ।'),
    t(lang, 'Compare crop options with local conditions.', 'स्थानीय अवस्थासँग बालीका विकल्प तुलना गर्नुहोस्।'),
    t(lang, 'Check historical market trends and forecasts separately.', 'ऐतिहासिक बजार प्रवृत्ति र पूर्वानुमान छुट्टाछुट्टै जाँच्नुहोस्।'),
    t(lang, 'See weather information for supported locations.', 'समर्थित स्थानका लागि मौसम जानकारी हेर्नुहोस्।'),
    t(lang, 'Keep farm information in one workspace.', 'खेतसम्बन्धी जानकारी एउटै कार्यक्षेत्रमा राख्नुहोस्।'),
  ];

  return (
    <div lang={lang} className="app-shell public-site min-h-screen bg-stone-50 text-stone-900">
      <a href="#main-content" className="sr-only z-60 rounded bg-white p-3 text-emerald-900 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        {t(lang, 'Skip to content', 'मुख्य सामग्रीमा जानुहोस्')}
      </a>

      <header className="sticky top-0 z-50 border-b border-stone-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-19 lg:px-8">
          <button type="button" onClick={() => scrollTo('home')} className="flex shrink-0 items-center gap-2.5 rounded-lg text-left" aria-label="AgriSense home">
            <img src="/agrisense-logo.png" alt="" aria-hidden="true" className="h-12 w-12 shrink-0 rounded-xl object-contain sm:h-14 sm:w-14" />
            <span className="text-xl font-black tracking-tight text-stone-900">AgriSense</span>
          </button>

          <nav className="hidden items-center gap-1 xl:flex" aria-label={t(lang, 'Main navigation', 'मुख्य नेभिगेसन')}>
            {navItems.map(({ id, en, ne }) => (
              <button
                key={id}
                type="button"
                onClick={() => scrollTo(id)}
                aria-current={activeSection === id ? 'location' : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${activeSection === id ? 'bg-emerald-50 text-[#1B5E20]' : 'text-stone-600 hover:bg-stone-100 hover:text-[#1B5E20]'}`}
              >
                {t(lang, en, ne)}
              </button>
            ))}
          </nav>

          <div className="hidden shrink-0 items-center gap-2 xl:flex">
            <button type="button" onClick={() => setLang(lang === 'en' ? 'ne' : 'en')} aria-label={t(lang, 'Switch language', 'भाषा बदल्नुहोस्')} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100">
              <Languages className="h-4 w-4 text-emerald-800" />{lang === 'en' ? 'नेपाली' : 'English'}
            </button>
            <button type="button" onClick={onToggleTheme} aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'} className="rounded-lg p-2.5 text-stone-600 hover:bg-stone-100">
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-500" />}
            </button>
            {currentUser ? (
              <>
                <button type="button" onClick={onDashboard} className="rounded-lg px-3 py-2 text-sm font-bold text-emerald-900 hover:bg-emerald-50">{t(lang, 'Dashboard', 'ड्यासबोर्ड')}</button>
                <button type="button" onClick={onLogout} className="rounded-lg px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100">{t(lang, 'Log out', 'लगआउट')}</button>
              </>
            ) : (
              <>
                <button type="button" onClick={onLogin} className="rounded-lg px-3 py-2 text-sm font-bold text-emerald-900 hover:bg-emerald-50">{t(lang, 'Login', 'लगइन')}</button>
                <button type="button" onClick={onRegister} className="rounded-lg bg-[#1B5E20] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#174d1b]">{t(lang, 'Get Started', 'सुरु गर्नुहोस्')}</button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 xl:hidden">
            <button type="button" onClick={() => setLang(lang === 'en' ? 'ne' : 'en')} aria-label={t(lang, 'Switch language', 'भाषा बदल्नुहोस्')} className="rounded-lg p-2 text-sm font-semibold text-stone-700">
              {lang === 'en' ? 'नेपाली' : 'EN'}
            </button>
            <button type="button" onClick={onToggleTheme} aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'} className="rounded-lg p-2 text-stone-600">
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-500" />}
            </button>
            <button type="button" onClick={() => setMobileMenuOpen((open) => !open)} aria-expanded={mobileMenuOpen} aria-label={mobileMenuOpen ? t(lang, 'Close navigation menu', 'नेभिगेसन बन्द गर्नुहोस्') : t(lang, 'Open navigation menu', 'नेभिगेसन खोल्नुहोस्')} className="rounded-lg p-2 text-stone-700 hover:bg-stone-100">
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <div className="border-t border-stone-200 bg-white px-4 pb-4 pt-2 shadow-lg xl:hidden">
            <nav className="mx-auto grid max-w-7xl gap-1 sm:grid-cols-2" aria-label={t(lang, 'Mobile navigation', 'मोबाइल नेभिगेसन')}>
              {navItems.map(({ id, en, ne }) => (
                <button key={id} type="button" onClick={() => scrollTo(id)} className={`rounded-xl px-3 py-3 text-left text-sm font-semibold ${activeSection === id ? 'bg-emerald-50 text-emerald-900' : 'text-stone-700 hover:bg-stone-50'}`}>
                  {t(lang, en, ne)}
                </button>
              ))}
              <div className="mt-2 flex gap-2 border-t border-stone-100 pt-3 sm:col-span-2">
                {currentUser ? (
                  <>
                    <button type="button" onClick={() => { setMobileMenuOpen(false); onDashboard(); }} className="flex-1 rounded-xl bg-emerald-800 px-3 py-3 text-sm font-bold text-white">{t(lang, 'Dashboard', 'ड्यासबोर्ड')}</button>
                    <button type="button" onClick={() => { setMobileMenuOpen(false); onLogout(); }} className="rounded-xl border border-stone-200 px-3 py-3 text-sm font-semibold">{t(lang, 'Log out', 'लगआउट')}</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => { setMobileMenuOpen(false); onLogin(); }} className="flex-1 rounded-xl border border-emerald-800 px-3 py-3 text-sm font-bold text-emerald-900">{t(lang, 'Login', 'लगइन')}</button>
                    <button type="button" onClick={() => { setMobileMenuOpen(false); onRegister(); }} className="flex-1 rounded-xl bg-emerald-800 px-3 py-3 text-sm font-bold text-white">{t(lang, 'Get Started', 'सुरु गर्नुहोस्')}</button>
                  </>
                )}
              </div>
            </nav>
          </div>
        )}
      </header>

      <main id="main-content">
        <section id="home" className="scroll-mt-20">
          <div className="relative min-h-155 overflow-hidden bg-[#1B5E20] sm:min-h-170">
            <img src={heroImage} alt={t(lang, 'Green agricultural fields in a mountain landscape', 'पहाडी भू-दृश्यमा हरिया कृषि खेतहरू')} className="absolute inset-0 h-full w-full object-cover" fetchPriority="high" />
            <div className="absolute inset-0 bg-linear-to-r from-[#102b18]/90 via-[#15371e]/75 to-[#1b4332]/25" />
            <div className="relative mx-auto flex min-h-155 max-w-7xl items-center px-5 py-16 sm:min-h-170 sm:px-8 lg:px-12">
              <div className="max-w-3xl text-white">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold tracking-wide text-emerald-50 backdrop-blur-sm">
                  <Sprout className="h-4 w-4 text-lime-300" />
                  {t(lang, 'AI-POWERED SMART AGRICULTURE', 'कृत्रिम बुद्धिमत्तामा आधारित स्मार्ट कृषि')}
                </span>
                <h1 className="mt-6 max-w-3xl text-4xl font-black leading-[1.08] tracking-tight sm:text-6xl lg:text-7xl">
                  {t(lang, 'Smarter Farming, Better Harvests.', 'स्मार्ट खेती, राम्रो उत्पादन।')}
                </h1>
                <p className="mt-6 max-w-2xl text-base leading-7 text-white/85 sm:text-lg sm:leading-8">
                  {t(lang, 'Empowering Nepalese farmers with AI-powered crop recommendations, market intelligence, weather forecasting, and smart farming insights.', 'नेपाली किसानलाई एआई बाली सिफारिस, बजार जानकारी, मौसम पूर्वानुमान र स्मार्ट कृषि जानकारीमार्फत सहयोग।')}
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <button type="button" onClick={onRegister} className="inline-flex items-center gap-2 rounded-xl bg-[#8BC34A] px-6 py-3.5 text-sm font-extrabold text-[#18351e] shadow-lg transition hover:-translate-y-0.5 hover:bg-lime-300">
                    {t(lang, 'Get Started', 'सुरु गर्नुहोस्')} <ArrowRight className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => scrollTo('features')} className="inline-flex items-center gap-2 rounded-xl border border-white/45 bg-white/10 px-6 py-3.5 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/20">
                    {t(lang, 'Explore Features', 'विशेषताहरू हेर्नुहोस्')} <ArrowDownRight className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-xs font-semibold text-white/80">
                  <span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-lime-300" />{t(lang, 'Crop planning', 'बाली योजना')}</span>
                  <span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-lime-300" />{t(lang, 'Market context', 'बजार जानकारी')}</span>
                  <span className="inline-flex items-center gap-2"><Check className="h-4 w-4 text-lime-300" />{t(lang, 'Weather outlook', 'मौसम पूर्वानुमान')}</span>
                </div>
              </div>
              <div className="absolute bottom-8 right-7 hidden w-64 space-y-3 xl:block">
                {[
                  { icon: Sprout, title: t(lang, 'Smart Crop Recommendations', 'स्मार्ट बाली सिफारिस'), detail: t(lang, 'Soil and region aware', 'माटो र क्षेत्रअनुसार') },
                  { icon: TrendingUp, title: t(lang, 'Market Trends & Forecasts', 'बजार प्रवृत्ति र पूर्वानुमान'), detail: t(lang, 'History and projections', 'इतिहास र प्रक्षेपण') },
                  { icon: CloudSun, title: t(lang, 'Weather Updates', 'मौसम अद्यावधिक'), detail: t(lang, 'Location-based outlook', 'स्थानअनुसारको पूर्वानुमान') },
                ].map(({ icon: Icon, title, detail }) => (
                  <div key={title} className="flex items-center gap-3 rounded-2xl border border-white/20 bg-white/90 p-3.5 text-stone-800 shadow-lg backdrop-blur-md">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-900"><Icon className="h-5 w-5" /></span>
                    <span><span className="block text-xs font-extrabold">{title}</span><span className="mt-0.5 block text-[11px] text-stone-500">{detail}</span></span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="about" className="scroll-mt-24 px-5 py-20 sm:px-8 lg:px-12">
          <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2">
            <div className="relative">
              <img src={aboutImage} alt={t(lang, 'Farmer working among green crops', 'हरिया बालीबीच काम गर्दै किसान')} loading="lazy" className="h-80 w-full rounded-4xl object-cover shadow-xl sm:h-110" />
              <div className="absolute -bottom-5 -right-3 hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-lg sm:block">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1B5E20]"><Leaf className="h-4 w-4" />{t(lang, 'Rooted in local context', 'स्थानीय परिवेशमा आधारित')}</div>
              </div>
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#2E7D32]">{t(lang, 'About AgriSense', 'एग्रीसेन्सबारे')}</p>
              <h2 className="mt-3 text-3xl font-black leading-tight tracking-tight text-stone-900 sm:text-4xl">{t(lang, 'Technology That Makes Farming Smarter', 'खेतीलाई स्मार्ट बनाउने प्रविधि')}</h2>
              <p className="mt-5 text-base leading-7 text-stone-600">
                {t(lang, 'AgriSense is an intelligent agricultural platform designed to support farmers with data-driven insights. By combining artificial intelligence, weather information, soil data, and market intelligence, AgriSense helps farmers make informed decisions throughout the farming process.', 'एग्रीसेन्स तथ्याङ्कमा आधारित जानकारीमार्फत किसानलाई सहयोग गर्ने कृषि प्रविधि प्लेटफर्म हो। कृत्रिम बुद्धिमत्ता, मौसम, माटो र बजार जानकारीलाई जोडेर खेतीका विभिन्न चरणमा सोचविचार गरी निर्णय लिन मद्दत गर्छ।')}
              </p>
              <div className="mt-6 space-y-3">
                {[
                  t(lang, 'Why AgriSense was developed: bring useful farming information together.', 'एग्रीसेन्सको उद्देश्य: खेतीका उपयोगी जानकारीलाई एउटै ठाउँमा ल्याउनु।'),
                  t(lang, 'Why it matters: Nepal’s diverse farming regions need locally relevant context.', 'यसको महत्व: नेपालको विविध कृषि क्षेत्रलाई स्थानीय परिवेशअनुसारको जानकारी चाहिन्छ।'),
                  t(lang, 'What it offers: tools to explore, compare and organize available information.', 'यसले दिने सुविधा: उपलब्ध जानकारी हेर्ने, तुलना गर्ने र मिलाएर राख्ने उपकरण।'),
                ].map((item) => <p key={item} className="flex gap-3 text-sm leading-6 text-stone-700"><Check className="mt-1 h-4 w-4 shrink-0 text-[#2E7D32]" />{item}</p>)}
              </div>
              <button type="button" onClick={() => scrollTo('vision')} className="mt-7 inline-flex items-center gap-2 text-sm font-extrabold text-[#1B5E20] hover:text-[#2E7D32]">
                {t(lang, 'Learn more about our mission', 'हाम्रो लक्ष्यबारे थप जान्नुहोस्')} <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-24 bg-white px-5 py-20 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#2E7D32]">{t(lang, 'AgriSense Features', 'एग्रीसेन्सका विशेषता')}</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">{t(lang, 'Everything You Need for Smarter Farming', 'स्मार्ट खेतीका लागि आवश्यक सबै कुरा')}</h2>
              <p className="mt-4 text-sm leading-6 text-stone-600">{t(lang, 'A connected set of tools for planning, understanding conditions and keeping farm information organized.', 'योजना, अवस्था बुझ्न र खेतको जानकारी मिलाएर राख्नका लागि जोडिएका उपकरणहरू।')}</p>
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {featureCards.map(({ icon: Icon, title, body, tab }, index) => (
                <article key={title} className="group rounded-2xl border border-stone-200 bg-white p-6 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-emerald-300 hover:shadow-lg">
                  <div className="flex items-center justify-between">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-[#1B5E20] transition group-hover:bg-[#1B5E20] group-hover:text-white"><Icon className="h-6 w-6" /></span>
                    <span className="text-xs font-bold text-stone-300">0{index + 1}</span>
                  </div>
                  <h3 className="mt-5 text-lg font-extrabold text-stone-900">{title}</h3>
                  <p className="mt-2 min-h-12 text-sm leading-6 text-stone-600">{body}</p>
                  <button type="button" onClick={() => onNavigate(tab)} className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#1B5E20] hover:gap-3">
                    {t(lang, 'Learn More', 'थप जान्नुहोस्')} <ArrowRight className="h-4 w-4 transition-all" />
                  </button>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-24 px-5 py-20 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-7xl">
            <div className="text-center">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#2E7D32]">{t(lang, 'Simple Process', 'सरल प्रक्रिया')}</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">{t(lang, 'How AgriSense Works', 'एग्रीसेन्सले कसरी काम गर्छ')}</h2>
              <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-stone-600">{t(lang, 'From farm information to practical insights in four clear steps.', 'खेतको जानकारीदेखि उपयोगी सुझावसम्म चार सरल चरणमा।')}</p>
            </div>
            <div className="relative mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              <div aria-hidden="true" className="absolute left-[12%] right-[12%] top-8 hidden border-t-2 border-dashed border-emerald-200 xl:block" />
              {[
                { icon: BookOpen, title: t(lang, 'Provide Farm Information', 'खेतको जानकारी दिनुहोस्'), body: t(lang, 'Enter soil information, region and other relevant details.', 'माटो, क्षेत्र र आवश्यक अन्य विवरण राख्नुहोस्।') },
                { icon: Cpu, title: t(lang, 'AI-Powered Analysis', 'एआई विश्लेषण'), body: t(lang, 'The crop model evaluates the information you provide.', 'बाली मोडेलले तपाईंले दिएको जानकारीको विश्लेषण गर्छ।') },
                { icon: CloudSun, title: t(lang, 'Get Smart Insights', 'स्मार्ट जानकारी पाउनुहोस्'), body: t(lang, 'Review crop suggestions, weather and market information.', 'बाली सिफारिस, मौसम र बजार जानकारी हेर्नुहोस्।') },
                { icon: Sprout, title: t(lang, 'Make Better Decisions', 'राम्रो निर्णय लिनुहोस्'), body: t(lang, 'Use available information alongside local farming expertise.', 'उपलब्ध जानकारीलाई स्थानीय कृषि विज्ञतासँग मिलाएर प्रयोग गर्नुहोस्।') },
              ].map(({ icon: Icon, title, body }, index) => (
                <article key={title} className="relative rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
                  <span className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border-4 border-white bg-[#2E7D32] text-white shadow-md"><Icon className="h-7 w-7" /></span>
                  <span className="mt-4 inline-block text-xs font-black uppercase tracking-widest text-[#8BC34A]">{t(lang, `Step 0${index + 1}`, `चरण ${index + 1}`)}</span>
                  <h3 className="mt-2 font-extrabold text-stone-900">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-stone-600">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="services" className="scroll-mt-24 bg-white px-5 py-20 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#2E7D32]">{t(lang, 'What We Offer', 'हाम्रा सेवाहरू')}</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">{t(lang, 'Smart Agricultural Services', 'स्मार्ट कृषि सेवाहरू')}</h2>
              <p className="mt-4 text-sm leading-6 text-stone-600">{t(lang, 'These connected services help farmers explore available information for everyday planning. Availability varies by location and data source.', 'यी सेवाले दैनिक योजना बनाउन उपलब्ध जानकारी हेर्न किसानलाई सहयोग गर्छन्। उपलब्धता स्थान र तथ्याङ्क स्रोतअनुसार फरक हुन सक्छ।')}</p>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {services.map(({ icon: Icon, title, tab }) => (
                <button key={title} type="button" onClick={() => onNavigate(tab)} className="group rounded-2xl border border-stone-200 bg-stone-50 p-5 text-left transition hover:border-emerald-300 hover:bg-emerald-50">
                  <Icon className="h-7 w-7 text-[#2E7D32] transition group-hover:scale-110" />
                  <span className="mt-4 block min-h-12 text-sm font-extrabold leading-5 text-stone-900">{title}</span>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#1B5E20]">{t(lang, 'Explore', 'हेर्नुहोस्')} <ArrowRight className="h-3.5 w-3.5" /></span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section id="why" className="scroll-mt-24 px-5 py-20 sm:px-8 lg:px-12">
          <div className="mx-auto grid max-w-7xl items-center gap-10 lg:grid-cols-2">
            <div className="order-2 lg:order-1">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#2E7D32]">{t(lang, 'Built Around Farmers', 'किसानलाई केन्द्रमा राखेर')}</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">{t(lang, 'Why Farmers Choose AgriSense', 'किसानले एग्रीसेन्स किन रोज्ने')}</h2>
              <p className="mt-4 text-sm leading-6 text-stone-600">{t(lang, 'AgriSense brings relevant information into one place without promising guaranteed outcomes. Farmers remain at the center of every decision.', 'एग्रीसेन्सले ग्यारेन्टीको दाबी नगरी उपयोगी जानकारी एउटै ठाउँमा ल्याउँछ। हरेक निर्णयमा किसानको अनुभव मुख्य हुन्छ।')}</p>
              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {benefits.map((benefit) => <li key={benefit} className="flex gap-2.5 text-sm leading-5 text-stone-700"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#2E7D32]" />{benefit}</li>)}
              </ul>
            </div>
            <div className="order-1 lg:order-2">
              <img src={heroImage} alt={t(lang, 'Green hillside farmland', 'हरियो डाँडाको खेतीयोग्य जमिन')} loading="lazy" className="h-80 w-full rounded-4xl object-cover shadow-xl sm:h-105" />
            </div>
          </div>
        </section>

        <section id="vision" className="scroll-mt-24 bg-[#1B5E20] px-5 py-20 text-white sm:px-8 lg:px-12">
          <div className="mx-auto grid max-w-7xl gap-8 md:grid-cols-2">
            <article className="rounded-2xl border border-white/15 bg-white/5 p-7">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-lime-300"><Leaf className="h-6 w-6" /></span>
              <p className="mt-5 text-xs font-black uppercase tracking-[0.18em] text-lime-300">{t(lang, 'Our Vision', 'हाम्रो दृष्टिकोण')}</p>
              <h2 className="mt-3 text-2xl font-black">{t(lang, 'Our Vision for Smarter Agriculture', 'स्मार्ट कृषिका लागि हाम्रो दृष्टिकोण')}</h2>
              <p className="mt-4 text-sm leading-7 text-emerald-50/90">{t(lang, 'To support a smarter and more sustainable agricultural future by making useful agricultural information accessible to farmers.', 'किसानका लागि उपयोगी कृषि जानकारी सहज बनाएर स्मार्ट र दिगो कृषि भविष्यलाई सहयोग गर्नु।')}</p>
            </article>
            <article className="rounded-2xl border border-white/15 bg-white/5 p-7">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-lime-300"><Sprout className="h-6 w-6" /></span>
              <p className="mt-5 text-xs font-black uppercase tracking-[0.18em] text-lime-300">{t(lang, 'Our Mission', 'हाम्रो लक्ष्य')}</p>
              <h2 className="mt-3 text-2xl font-black">{t(lang, 'Practical technology, local context', 'व्यावहारिक प्रविधि, स्थानीय परिवेश')}</h2>
              <p className="mt-4 text-sm leading-7 text-emerald-50/90">{t(lang, 'Build approachable digital tools that connect crop planning, weather, soil and market information while making data sources and limitations clear.', 'बाली योजना, मौसम, माटो र बजार जानकारी जोड्ने सरल डिजिटल उपकरण बनाउँदै तथ्याङ्कका स्रोत र सीमाहरू स्पष्ट गर्नु।')}</p>
            </article>
          </div>
        </section>

        <section id="faq" className="scroll-mt-24 px-5 py-20 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-4xl">
            <div className="text-center">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#2E7D32]">{t(lang, 'Questions', 'प्रश्नहरू')}</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-stone-900">{t(lang, 'Frequently Asked Questions', 'बारम्बार सोधिने प्रश्नहरू')}</h2>
            </div>
            <div className="mt-8 divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white px-5 sm:px-7">
              {[
                [t(lang, 'How are crop recommendations generated?', 'बाली सिफारिस कसरी तयार हुन्छ?'), t(lang, 'The crop tool evaluates submitted soil and climate information with the project’s existing model and dataset. Recommendations are decision support, not a yield guarantee.', 'बाली उपकरणले तपाईंले दिएको माटो र मौसमको जानकारीलाई परियोजनाको मोडेल र तथ्याङ्कसँग मूल्याङ्कन गर्छ। यो निर्णय सहयोग हो, उत्पादनको ग्यारेन्टी होइन।')],
                [t(lang, 'Are market forecasts current market prices?', 'के बजार पूर्वानुमान हालको बजार मूल्य हो?'), t(lang, 'No. Forecasts are labelled separately from observations. The supplied market history ends in 2021; check local markets for current quotes.', 'होइन। पूर्वानुमानलाई वास्तविक विवरणबाट छुट्टै देखाइन्छ। उपलब्ध बजार इतिहास २०२१ सम्मको हो; हालको मूल्यका लागि स्थानीय बजार जाँच्नुहोस्।')],
                [t(lang, 'Where does the weather information come from?', 'मौसमको जानकारी कहाँबाट आउँछ?'), t(lang, 'Weather information is fetched from the configured provider for supported locations. Availability and forecast range depend on that provider.', 'समर्थित स्थानका लागि सेटअप गरिएको सेवा प्रदायकबाट मौसम जानकारी लिइन्छ। उपलब्धता र पूर्वानुमान अवधि प्रदायकमा निर्भर हुन्छ।')],
                [t(lang, 'Do I need a sensor to use AgriSense?', 'एग्रीसेन्स प्रयोग गर्न सेन्सर चाहिन्छ?'), t(lang, 'No. You can explore crop planning and other available tools without a sensor. Soil monitoring displays only readings supplied by a registered device.', 'पर्दैन। सेन्सरबिना पनि बाली योजना र अन्य उपलब्ध उपकरण हेर्न सकिन्छ। माटो अनुगमनमा दर्ता भएको उपकरणले पठाएको मापन मात्र देखाइन्छ।')],
                [t(lang, 'How do I create an account?', 'खाता कसरी बनाउने?'), t(lang, 'Choose Get Started to open the existing registration flow. Google sign-in is available when the project owner has configured OAuth.', 'अहिलेको दर्ता प्रक्रिया खोल्न सुरु गर्नुहोस् छान्नुहोस्। परियोजना सञ्चालकले OAuth सेटअप गरेको अवस्थामा Google प्रवेश उपलब्ध हुन्छ।')],
              ].map(([question, answer]) => (
                <details key={question} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-stone-900 marker:hidden">
                    {question}<span className="text-xl leading-none text-[#2E7D32] transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-stone-600">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="contact" className="scroll-mt-24 bg-white px-5 py-20 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#2E7D32]">{t(lang, 'Get in Touch', 'सम्पर्क गर्नुहोस्')}</p>
                <h2 className="mt-3 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">{t(lang, 'We’d Like to Hear from You', 'तपाईंको सन्देशको प्रतीक्षामा')}</h2>
                <p className="mt-4 text-sm leading-7 text-stone-600">{t(lang, 'Send a question or share feedback about the AgriSense project. Your message is only confirmed after the configured mail service accepts it.', 'एग्रीसेन्स परियोजनाबारे प्रश्न वा सुझाव पठाउनुहोस्। सेटअप गरिएको इमेल सेवाले स्वीकार गरेपछि मात्र सन्देश पठाइएको पुष्टि हुन्छ।')}</p>
                <a href="tel:16600199888" className="mt-6 inline-flex rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900 hover:bg-emerald-100">
                  {t(lang, 'National Farmer Call Center: 1660-01-99888', 'राष्ट्रिय किसान कल सेन्टर: १६६०-०१-९९८८८')}
                </a>
              </div>
              <form onSubmit={submitContact} className="grid gap-4 rounded-2xl border border-stone-200 bg-stone-50 p-5 sm:grid-cols-2 sm:p-7">
                {(['name', 'email', 'subject'] as const).map((field) => (
                  <label key={field} className={`block space-y-1.5 ${field === 'subject' ? 'sm:col-span-2' : ''}`}>
                    <span className="text-sm font-bold text-stone-800">{t(lang, field[0].toUpperCase() + field.slice(1), field === 'name' ? 'नाम' : field === 'email' ? 'इमेल' : 'विषय')}</span>
                    <input
                      name={field}
                      type={field === 'email' ? 'email' : 'text'}
                      required
                      minLength={field === 'subject' ? 3 : 2}
                      maxLength={field === 'name' ? 80 : field === 'email' ? 254 : 120}
                      autoComplete={field === 'name' ? 'name' : field === 'email' ? 'email' : 'off'}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm"
                    />
                  </label>
                ))}
                <label className="block space-y-1.5 sm:col-span-2">
                  <span className="text-sm font-bold text-stone-800">{t(lang, 'Message', 'सन्देश')}</span>
                  <textarea name="message" rows={5} required minLength={10} maxLength={2000} className="w-full resize-y rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm" />
                </label>
                {contactStatus && (
                  <p role="status" className={`rounded-xl px-3 py-2.5 text-sm sm:col-span-2 ${contactStatus.kind === 'success' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-800'}`}>
                    {contactStatus.message}
                  </p>
                )}
                <button type="submit" disabled={contactSending} className="rounded-xl bg-[#1B5E20] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#174d1b] disabled:cursor-wait disabled:opacity-60 sm:col-span-2 sm:justify-self-start">
                  {contactSending ? t(lang, 'Sending…', 'पठाइँदैछ…') : t(lang, 'Send Message', 'सन्देश पठाउनुहोस्')}
                </button>
              </form>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#152b1a] px-5 py-12 text-white sm:px-8 lg:px-12">
        <div className="mx-auto grid max-w-7xl gap-9 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <button type="button" onClick={() => scrollTo('home')} className="flex items-center gap-2.5 text-left">
              <img src="/agrisense-logo.png" alt="" aria-hidden="true" className="h-12 w-12 shrink-0 rounded-xl object-contain sm:h-14 sm:w-14" />
              <span className="text-xl font-black">AgriSense</span>
            </button>
            <p className="mt-4 max-w-sm text-sm leading-6 text-white/65">{t(lang, 'AI-Powered Smart Farming Assistant for Crop Planning and Market Prediction.', 'बाली योजना तथा बजार पूर्वानुमानका लागि कृत्रिम बुद्धिमत्तामा आधारित स्मार्ट कृषि सहयोगी।')}</p>
          </div>
          <div>
            <h2 className="text-sm font-extrabold">{t(lang, 'Explore', 'अन्वेषण')}</h2>
            <div className="mt-4 grid gap-2">
              {navItems.map(({ id, en, ne }) => <button key={id} type="button" onClick={() => scrollTo(id)} className="w-fit text-left text-sm text-white/65 hover:text-white">{t(lang, en, ne)}</button>)}
            </div>
          </div>
          <div>
            <h2 className="text-sm font-extrabold">{t(lang, 'Explore the tools', 'उपकरणहरू हेर्नुहोस्')}</h2>
            <div className="mt-4 grid gap-2">
              {[
              { label: t(lang, 'Crop Planner', 'बाली योजना'), tab: 'crops' as const },
                { label: t(lang, 'Market Intelligence', 'बजार जानकारी'), tab: 'market' as const },
                { label: t(lang, 'Weather Forecast', 'मौसम पूर्वानुमान'), tab: 'weather' as const },
                { label: t(lang, 'Farmer Help & FAQ', 'किसान सहयोग तथा प्रश्न'), tab: 'help' as const },
              ].map(({ label, tab }) => <button key={tab} type="button" onClick={() => onNavigate(tab)} className="w-fit text-left text-sm text-white/65 hover:text-white">{label}</button>)}
              <button type="button" onClick={() => document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth' })} className="w-fit text-left text-sm text-white/65 hover:text-white">{t(lang, 'Frequently Asked Questions', 'बारम्बार सोधिने प्रश्नहरू')}</button>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-10 flex max-w-7xl flex-col gap-3 border-t border-white/15 pt-5 text-xs text-white/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} AgriSense Nepal. {t(lang, 'Built to support informed farming decisions.', 'जानकारीमा आधारित कृषि निर्णयका लागि।')}</p>
          <p>{t(lang, 'Insights are decision support; outcomes are not guaranteed.', 'यो जानकारी निर्णय सहयोग हो; नतिजाको ग्यारेन्टी हुँदैन।')}</p>
        </div>
      </footer>
    </div>
  );
};
