import React from 'react';
import {
  Sprout,
  TrendingUp,
  Cpu,
  Layers,
  Award,
  BookOpen,
  Server,
  Cloud,
} from 'lucide-react';
import type { ActiveTabType } from './Navbar';
import type { Language } from '../data/translations';

interface AboutViewProps {
  lang: Language;
  onNavigate: (tab: ActiveTabType) => void;
}

export const AboutView: React.FC<AboutViewProps> = ({ lang, onNavigate }) => {
  return (
    <div className="space-y-8 animate-in fade-in duration-150 max-w-5xl mx-auto">
      {/* Hero Card */}
      <div className="bg-linear-to-br from-[#123324] via-[#1b4332] to-[#2d6a4f] rounded-3xl p-6 sm:p-10 text-white shadow-xl relative overflow-hidden border border-emerald-800/40">
        <div className="relative z-10 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-widest bg-emerald-950/80 text-emerald-200 px-3 py-1 rounded-full border border-emerald-500/40">
              BSc. Information Technology - Cloud Engineering 
            </span>
            <span className="text-xs bg-amber-400/20 text-amber-200 border border-amber-400/30 px-2.5 py-0.5 rounded-full font-bold">
              Final Year Capstone Project (PPF)
            </span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white flex items-center gap-3">
            <Sprout className="w-9 h-9 text-emerald-400" />
            <span>AgriSense Nepal</span>
          </h1>

          <p className="text-base sm:text-lg font-semibold text-emerald-200">
            {lang === 'en'
              ? 'AI-Powered Smart Farming Assistant for Crop Planning and Market Prediction'
              : 'बाली योजना तथा बजार पूर्वानुमानका लागि कृत्रिम बौद्धिकतामा आधारित स्मार्ट कृषि सहयोगी'}
          </p>

          <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed max-w-3xl pt-2">
            {lang === 'en'
              ? 'AgriSense addresses the critical challenges faced by smallholder farmers across Nepal: asymmetric market pricing, climate vulnerability, and sub-optimal crop selection. Built as an end-to-end intelligent platform that unifies soil diagnostics, edge IoT telemetry, multispectral satellite indices (NDVI), and calibrated machine learning models.'
              : 'नेपालका साना किसानहरूले भोग्नुपरेका बजार मूल्यको अनिश्चितता, जलवायु परिवर्तन र उपयुक्त बाली छनौटको समस्या समाधान गर्न विकास गरिएको एकीकृत डिजिटल कृषि प्रणाली।'}
          </p>
        </div>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        {[
          {
            title: lang === 'en' ? 'Our vision' : 'हाम्रो दृष्टिकोण',
            body: lang === 'en'
              ? 'A future where Nepalese farming communities can access practical, understandable digital information alongside local agricultural expertise.'
              : 'नेपाली कृषक समुदायले स्थानीय कृषि विज्ञताको साथमा व्यावहारिक र बुझ्न सकिने डिजिटल जानकारी पाउने भविष्य।',
          },
          {
            title: lang === 'en' ? 'Our mission' : 'हाम्रो उद्देश्य',
            body: lang === 'en'
              ? 'Bring crop planning, weather outlooks, market information and farm records together, while clearly showing where data comes from and what it cannot guarantee.'
              : 'बाली योजना, मौसम पूर्वानुमान, बजार जानकारी र खेतको अभिलेखलाई एकै ठाउँमा ल्याउँदै तथ्याङ्कको स्रोत र सीमाहरू स्पष्ट देखाउनु।',
          },
          {
            title: lang === 'en' ? 'Problems we address' : 'हामीले सम्बोधन गर्ने समस्या',
            body: lang === 'en'
              ? 'Farm decisions are difficult when soil guidance, weather information and market history are scattered or hard to interpret. AgriSense provides one place to explore these sources.'
              : 'माटो, मौसम र बजारको जानकारी छुट्टाछुट्टै वा बुझ्न कठिन हुँदा खेतीसम्बन्धी निर्णय चुनौतीपूर्ण हुन्छ। एग्रीसेन्सले यी स्रोत एकै ठाउँमा हेर्न सहयोग गर्छ।',
          },
          {
            title: lang === 'en' ? 'Why smart agriculture matters in Nepal' : 'नेपालमा स्मार्ट कृषिको महत्व',
            body: lang === 'en'
              ? 'Nepal’s varied terrain and growing climate risks make locally relevant information important. Digital tools can support planning, but should complement—not replace—farmers’ experience and trusted local advice.'
              : 'नेपालको विविध भूगोल र बढ्दो जलवायु जोखिमले स्थानीय रूपमा उपयोगी जानकारीको महत्व बढाएको छ। डिजिटल उपकरणले योजना बनाउन सहयोग गर्छन्, तर किसानको अनुभव र विश्वसनीय स्थानीय सल्लाहको विकल्प होइनन्।',
          },
        ].map((item) => (
          <article key={item.title} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="font-extrabold text-stone-900">{item.title}</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">{item.body}</p>
          </article>
        ))}
      </section>

      {/* The 3 Core Agronomic Questions */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-stone-200 shadow-sm space-y-6">
        <div className="border-b border-stone-200 pb-4">
          <h2 className="text-lg sm:text-xl font-black text-stone-900 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-emerald-700" />
            <span>{lang === 'en' ? 'Three Core Questions AgriSense Answers for Farmers' : 'किसानका लागि तीन मुख्य समाधानहरू'}</span>
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            {lang === 'en'
              ? 'Derived directly from the approved Project Proposal Form (PPF) objectives.'
              : 'स्वीकृत प्रोजेक्ट प्रस्तावना (PPF) का मुख्य उद्देश्यहरू।'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Question 1 */}
          <div className="p-5 bg-emerald-50/60 rounded-2xl border border-emerald-200 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <span className="text-xs font-black text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded-full uppercase tracking-wider">
                1. Crop Selection
              </span>
              <h3 className="text-base font-extrabold text-emerald-950">
                {lang === 'en' ? 'What crop should I grow?' : 'मैले कुन बाली लगाउने?'}
              </h3>
              <p className="text-xs text-emerald-900 leading-relaxed">
                {lang === 'en'
                  ? 'A regional, distance-weighted nearest-neighbor model compares soil N-P-K, pH, temperature, humidity, and rainfall with labeled records in the supplied Nepal crop dataset.'
                  : 'माटोको नाइट्रोजन, फस्फोरस, पोटास, pH र भौगोलिक क्षेत्रको आधारमा सर्वाधिक उत्पादन दिने बाली सिफारिस गर्दछ।'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('crops')}
              className="text-xs font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-1 cursor-pointer"
            >
              <span>Explore Crop Planner →</span>
            </button>
          </div>

          {/* Question 2 */}
          <div className="p-5 bg-sky-50/60 rounded-2xl border border-sky-200 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <span className="text-xs font-black text-sky-800 bg-sky-100 px-2.5 py-1 rounded-full uppercase tracking-wider">
                2. Weather Readiness
              </span>
              <h3 className="text-base font-extrabold text-sky-950">
                {lang === 'en' ? 'What are upcoming weather conditions?' : 'मौसमको अवस्था कस्तो रहनेछ?'}
              </h3>
              <p className="text-xs text-sky-900 leading-relaxed">
                {lang === 'en'
                  ? '7 to 14-day Open-Meteo forecasts translated into farming advisories: spraying windows, dry-spell alerts, irrigation scheduling, and frost warnings.'
                  : 'आगामी ७ देखि १४ दिनको मौसम पूर्वानुमान, वर्षाको सम्भावना र बाली जोगाउन आवश्यक कृषि सल्लाह प्रदान गर्दछ।'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('weather')}
              className="text-xs font-bold text-sky-800 hover:text-sky-950 flex items-center gap-1 cursor-pointer"
            >
              <span>View Weather Outlook →</span>
            </button>
          </div>

          {/* Question 3 */}
          <div className="p-5 bg-amber-50/60 rounded-2xl border border-amber-200 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <span className="text-xs font-black text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full uppercase tracking-wider">
                3. Market Timing
              </span>
              <h3 className="text-base font-extrabold text-amber-950">
                {lang === 'en' ? 'When should I sell my produce?' : 'उत्पादन कहिले बेच्ने?'}
              </h3>
              <p className="text-xs text-amber-900 leading-relaxed">
                {lang === 'en'
                  ? 'Four-week damped Holt-Winters forecasts from weekly prices for 102 commodities. The supplied market history ends in 2021, so these are historical projections rather than current market quotes.'
                  : 'कालीमाटी थोक बजारको ऐतिहासिक तथ्याङ्कबाट आगामी ४ हप्ताको मूल्य पूर्वानुमान र उचित बिक्री समय सिफारिस गर्दछ।'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('market')}
              className="text-xs font-bold text-amber-800 hover:text-amber-950 flex items-center gap-1 cursor-pointer"
            >
              <span>Check Market Forecasts →</span>
            </button>
          </div>
        </div>
      </div>

      {/* Technical Architecture & Research Methodology */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-stone-200 shadow-sm space-y-6">
        <h2 className="text-lg sm:text-xl font-black text-stone-900 flex items-center gap-2">
          <Server className="w-5 h-5 text-emerald-700" />
          <span>System Architecture & Technologies (PPF Specification)</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-2">
            <div className="font-bold text-xs text-stone-900 flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-teal-600" />
              <span>IoT & Edge Computing</span>
            </div>
            <p className="text-[11px] text-stone-600">
              ESP32 microcontrollers with RS485 Modbus NPK, pH, and soil moisture probes. Supports MQTT protocol, local edge buffering, and offline sync.
            </p>
          </div>

          <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-2">
            <div className="font-bold text-xs text-stone-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-emerald-600" />
              <span>NDVI Satellite Pipeline</span>
            </div>
            <p className="text-[11px] text-stone-600">
              Copernicus Sentinel-2 & NOAA AVHRR optical imagery at 10m resolution. Computes (NIR - Red)/(NIR + Red) to track canopy density and water stress.
            </p>
          </div>

          <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-2">
            <div className="font-bold text-xs text-stone-900 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-amber-600" />
              <span>Machine Learning Core</span>
            </div>
            <p className="text-[11px] text-stone-600">
              Regional distance-weighted KNN crop recommendations and damped Holt-Winters market forecasts from the supplied Nepal datasets. The market history ends in 2021.
            </p>
          </div>

          <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-2">
            <div className="font-bold text-xs text-stone-900 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-purple-600" />
              <span>TAM Usability Testing</span>
            </div>
            <p className="text-[11px] text-stone-600">
              Empirical Technology Acceptance Model evaluation across 32 Nepalese farmers (Cronbach's Alpha = 0.89, PU: 4.62, PEU: 4.48, BI: 4.71).
            </p>
          </div>
        </div>
      </div>

      {/* Phase 19: Future AWS Deployment Roadmap */}
      <div className="bg-stone-900 text-white rounded-3xl p-6 sm:p-8 border border-stone-800 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-bold text-white">Future AWS Integration Roadmap (PPF Phase 19)</h2>
          </div>
          <span className="text-[10px] bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded-full font-bold">
            Local Dev Completed
          </span>
        </div>

        <p className="text-xs text-stone-300 leading-relaxed">
          In strict compliance with development instructions, AWS services (EC2, S3, RDS, AWS IoT Core, Lambda) are not invoked during this development phase. The entire application is architected with modular interfaces, environment variable decoupling, and REST/MQTT abstractions so that production AWS cloud provisioning can occur seamlessly in future phases.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-[11px] text-stone-400">
          <div className="p-2.5 bg-stone-800/80 rounded-xl border border-stone-700">
            <div className="text-white font-bold">AWS IoT Core</div>
            <div>MQTT sensor gateway</div>
          </div>
          <div className="p-2.5 bg-stone-800/80 rounded-xl border border-stone-700">
            <div className="text-white font-bold">Amazon RDS</div>
            <div>PostgreSQL farmer store</div>
          </div>
          <div className="p-2.5 bg-stone-800/80 rounded-xl border border-stone-700">
            <div className="text-white font-bold">AWS Lambda</div>
            <div>Serverless NDVI inference</div>
          </div>
          <div className="p-2.5 bg-stone-800/80 rounded-xl border border-stone-700">
            <div className="text-white font-bold">Amazon S3 &amp; CloudFront</div>
            <div>Low-latency PWA assets</div>
          </div>
        </div>
      </div>
    </div>
  );
};
