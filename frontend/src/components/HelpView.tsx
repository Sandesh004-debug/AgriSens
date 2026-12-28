import React, { useState } from 'react';
import {
  HelpCircle,
  Scale,
  TrendingUp,
  Clock,
  Download,
  Phone,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Language, TRANSLATIONS } from '../data/translations';

interface HelpViewProps {
  lang: Language;
}

export const HelpView: React.FC<HelpViewProps> = ({ lang }) => {
  const t = TRANSLATIONS[lang];
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const guides = [
    {
      id: 'soil',
      icon: Scale,
      title: lang === 'en' ? 'How to Collect & Test Soil Samples' : 'माटोको नमुना संकलन र परीक्षण कसरी गर्ने?',
      desc:
        lang === 'en'
          ? 'Collect soil from 5 V-shaped spots (15cm deep) across your field. Remove grass and stones, mix in a clean bucket, and dry in shade before testing NPK and pH at your local Krishi Gyan Kendra or with a field test kit.'
          : 'आफ्नो खेतको ५ ठाउँबाट १५ सेमी गहिरो खाल्डो (V-आकार) खनेर माटो संकलन गर्नुहोस्। ढुङ्गा र घाँस हटाई सफा बाल्टिनमा मिसाएर छाँयामा सुकाउनुहोस् र कृषि ज्ञान केन्द्र वा परीक्षण किटबाट एनपिके (NPK) र पिएच (pH) जाँच्नुहोस्।',
      tag: lang === 'en' ? 'Soil Health' : 'माटोको स्वास्थ्य',
    },
    {
      id: 'forecast',
      icon: TrendingUp,
      title: lang === 'en' ? 'Understanding 4-Week Price Forecasts' : '४-हप्ते मूल्य पूर्वानुमान कसरी बुझ्ने?',
      desc:
        lang === 'en'
          ? 'Forecasts use the supplied Nepal market-price dataset, whose observations end in 2021. The blue dotted line is a four-week projection; shaded intervals describe model uncertainty, not a guaranteed price range. Check current local quotes before selling.'
          : 'पूर्वानुमान उपलब्ध गराइएको नेपालको बजार मूल्य तथ्याङ्कमा आधारित छ, जसको विवरण २०२१ मा समाप्त हुन्छ। निलो थोप्लेदार रेखाले चार हप्ताको प्रक्षेपण देखाउँछ; छायाँले मोडेलको अनिश्चितता जनाउँछ, सुनिश्चित मूल्य दायरा होइन। बिक्रीअघि हालको स्थानीय मूल्य जाँच गर्नुहोस्।',
      tag: lang === 'en' ? 'Market Intelligence' : 'बजार जानकारी',
    },
    {
      id: 'selling',
      icon: Clock,
      title: lang === 'en' ? 'When to Sell Your Harvest' : 'उत्पादन बेच्ने सही समय कसरी छान्ने?',
      desc:
        lang === 'en'
          ? 'Perishable vegetables (tomatoes, cauliflower) should be marketed immediately. Semi-perishable crops (potatoes, onions, ginger) can be cured and held in ventilated stores when prices are predicted to rise.'
          : 'छिट्टै कुहिने तरकारी (गोलभेंडा, काउली) तुरुन्तै बजार पठाउनुपर्छ। आलु, प्याज, अदुवा जस्ता भण्डारण गर्न मिल्ने बालीलाई छाँयामा सुकाएर भाउ बढ्ने समयसम्म सुरक्षित राख्न सकिन्छ।',
      tag: lang === 'en' ? 'Selling Guidance' : 'बिक्रीसम्बन्धी सल्लाह',
    },
    {
      id: 'offline',
      icon: Download,
      title: lang === 'en' ? 'Using AgriSense Offline at the Market' : 'इन्टरनेट नहुँदा बजारमा कसरी प्रयोग गर्ने?',
      desc:
        lang === 'en'
          ? 'While connected, use "Export Data" on the Market page to download a CSV or printable HTML report. The exported file can be viewed offline; the app itself still needs a connection to load data and forecasts.'
          : 'इन्टरनेट जोडिएको बेला बजार पृष्ठको "डाटा डाउनलोड" प्रयोग गरी CSV वा प्रिन्ट गर्न मिल्ने HTML प्रतिवेदन डाउनलोड गर्नुहोस्। डाउनलोड गरिएको फाइल अफलाइन हेर्न सकिन्छ; एपमा तथ्याङ्क र पूर्वानुमान लोड गर्न इन्टरनेट चाहिन्छ।',
      tag: lang === 'en' ? 'Offline Access' : 'अफलाइन प्रयोग',
    },
  ];

  const faqs = [
    {
      q: lang === 'en' ? 'Can I use AgriSense if I have limited internet in my village?' : 'गाउँमा इन्टरनेट कमजोर हुँदा एग्रीसेन्स प्रयोग गर्न सकिन्छ?',
      a:
        lang === 'en'
          ? 'The app needs an internet connection to load recommendations, market forecasts, and weather data. You can export a market report while online and view that downloaded file offline.'
          : 'बाली सिफारिस, बजार पूर्वानुमान र मौसम तथ्याङ्क लोड गर्न इन्टरनेट चाहिन्छ। अनलाइन हुँदा बजार प्रतिवेदन डाउनलोड गरेर पछि अफलाइन हेर्न सक्नुहुन्छ।',
    },
    {
      q: lang === 'en' ? 'Does a high suitability score guarantee a bumper harvest?' : 'उच्च उपयुक्तता अंक (Suitability Score) ले शतप्रतिशत उत्पादनको ग्यारेन्टी दिन्छ?',
      a:
        lang === 'en'
          ? 'No model can guarantee a harvest. Suitability scores indicate historical and agronomic compatibility with your soil nutrients, altitude, and climate. Weather extremes, hail, pests, and irrigation management still affect yields.'
          : 'कुनै पनि एआई वा मोडेलले पूर्ण ग्यारेन्टी दिन सक्दैन। उपयुक्तता अंकले तपाईंको माटो, उचाइ र मौसमसँग त्यो बाली कत्तिको मेल खान्छ भन्ने देखाउँछ। असिना, खडेरी, किरा र उचित रेखदेखले पनि उत्पादनमा असर पार्छ।',
    },
    {
      q: lang === 'en' ? 'Where do the market prices come from?' : 'बजार भाउको विवरण कहाँबाट आउँछ?',
      a:
        lang === 'en'
          ? 'The default history comes from the supplied Nepal market-price dataset, which ends in 2021. Use the live-sync action on the Market page to request current Kalimati quotes when the service is available.'
          : 'पूर्वनिर्धारित विगतका मूल्य उपलब्ध गराइएको नेपालको बजार मूल्य तथ्याङ्कबाट लिइएको हो, जसको विवरण २०२१ मा समाप्त हुन्छ। सेवा उपलब्ध हुँदा हालको कालीमाटी मूल्य लिन बजार पृष्ठको प्रत्यक्ष अद्यावधिक विकल्प प्रयोग गर्नुहोस्।',
    },
    {
      q: lang === 'en' ? 'Where can I get certified seeds and fertilizer subsidies?' : 'प्रमाणित बीउबिजन र अनुदान मल कहाँ पाइन्छ?',
      a:
        lang === 'en'
          ? 'Contact your local Municipality Agriculture Section (गाउँपालिका/नगरपालिका कृषि शाखा) or your District Krishi Gyan Kendra. You can also call the National Krishi Helpline at 1660-01-99888 for free guidance.'
          : 'आफ्नो स्थानीय तहको गाउँपालिका/नगरपालिका कृषि शाखा वा जिल्ला कृषि ज्ञान केन्द्रमा सम्पर्क गर्नुहोस्। थप जानकारीका लागि राष्ट्रिय किसान हेल्पलाइन १६६०-०१-९९८८८ मा निःशुल्क फोन गर्न सक्नुहुन्छ।',
    },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-150">
      {/* Header */}
      <div className="bg-[#1b4332] text-white rounded-3xl p-6 sm:p-8 shadow-md relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 bg-emerald-800/80 px-3 py-1 rounded-full text-xs font-medium text-emerald-200 mb-2 border border-emerald-700/60">
            <HelpCircle className="w-3.5 h-3.5 text-emerald-400" />
            <span>{lang === 'en' ? 'Knowledge Hub & Guidelines' : 'किसान ज्ञान तथा मार्गदर्शन'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {t.helpTitle}
          </h1>
          <p className="mt-2 text-sm text-emerald-100/90 leading-relaxed max-w-2xl">
            {t.helpSubtitle}
          </p>
        </div>
      </div>

      {/* 4 Practical Farmer Guides */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {guides.map((g) => {
          const Icon = g.icon;
          return (
            <div
              key={g.id}
              className="bg-white rounded-3xl border border-stone-200 p-6 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                    {g.tag}
                  </span>
                </div>
                <h3 className="font-bold text-stone-900 text-base">{g.title}</h3>
                <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                  {g.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* FAQs Section */}
      <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs">
        <h3 className="text-base sm:text-lg font-bold text-stone-900 mb-4 flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-emerald-700" />
          <span>{t.faqsTitle}</span>
        </h3>

        <div className="divide-y divide-stone-100">
          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx} className="py-4">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between text-left text-xs sm:text-sm font-bold text-stone-800 hover:text-emerald-800 transition-colors cursor-pointer"
                >
                  <span>{faq.q}</span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-stone-400 shrink-0 ml-2" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-stone-400 shrink-0 ml-2" />
                  )}
                </button>
                {isOpen && (
                  <p className="mt-2 text-xs text-stone-600 leading-relaxed pl-2">
                    {faq.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Emergency & Extension Contact Banner */}
      <div className="bg-[#FAF6EF] rounded-3xl border border-[#E7DECD] p-6 text-center sm:text-left sm:flex sm:items-center sm:justify-between gap-4">
        <div>
          <h4 className="font-bold text-stone-900 text-sm">
            {lang === 'en' ? 'Need expert advice for your farm?' : 'खेतबारीका लागि विशेषज्ञ सल्लाह चाहिन्छ?'}
          </h4>
          <p className="text-xs text-stone-600 mt-1">
            {lang === 'en'
              ? 'Call the Government of Nepal National Farmer Call Center toll-free at '
              : 'नेपाल सरकारको राष्ट्रिय किसान कल सेन्टरमा निःशुल्क फोन गर्नुहोस्: '}
            <strong className="text-emerald-800">1660-01-99888</strong>.
          </p>
        </div>
        <a
          href="tel:16600199888"
          className="mt-3 sm:mt-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-colors shrink-0 cursor-pointer shadow-xs"
        >
          <Phone className="w-4 h-4" />
          <span>{lang === 'en' ? 'Call 1660-01-99888' : 'फोन गर्नुहोस्: १६६०-०१-९९८८८'}</span>
        </a>
      </div>
    </div>
  );
};
