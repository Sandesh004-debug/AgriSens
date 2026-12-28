import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Users,
  Award,
  BarChart3,
  Star,
  Send,
  AlertCircle,
  Download,
} from 'lucide-react';
import { Language } from '../data/translations';
import { TAMAggregateMetrics } from '../types';

interface TamEvaluationViewProps {
  lang: Language;
}

export const TamEvaluationView: React.FC<TamEvaluationViewProps> = ({ lang }) => {
  const [metrics, setMetrics] = useState<TAMAggregateMetrics>({
    totalRespondents: 0,
    farmerResponses: 0,
    puAverage: null,
    peuAverage: null,
    biAverage: null,
    dimensionBreakdown: [
      { dimension: 'Perceived Usefulness (PU)', meanScore: null, stdDev: null },
      { dimension: 'Perceived Ease of Use (PEU)', meanScore: null, stdDev: null },
      { dimension: 'Behavioral Intention to Use (BI)', meanScore: null, stdDev: null },
    ],
  });

  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  // Form State
  const [role, setRole] = useState<'Smallholder Farmer' | 'Commercial Grower' | 'Agricultural Officer' | 'Agronomy Student'>('Smallholder Farmer');
  const [district, setDistrict] = useState<string>('');
  const [puRating, setPuRating] = useState<number>(0);
  const [peuRating, setPeuRating] = useState<number>(0);
  const [biRating, setBiRating] = useState<number>(0);
  const [consent, setConsent] = useState<boolean>(false);
  const dimensionLabels: Record<string, string> = {
    'Perceived Usefulness (PU)': lang === 'en' ? 'Perceived Usefulness (PU)' : 'अनुभूत उपयोगिता (PU)',
    'Perceived Ease of Use (PEU)': lang === 'en' ? 'Perceived Ease of Use (PEU)' : 'प्रयोग गर्न सजिलोपन (PEU)',
    'Behavioral Intention to Use (BI)': lang === 'en' ? 'Behavioral Intention to Use (BI)' : 'प्रयोग गर्ने मनसाय (BI)',
  };

  const fetchMetrics = async () => {
    const res = await fetch('/api/tam/metrics');
    const data = await res.json();
    if (!res.ok || !data.success || !data.metrics) {
      throw new Error(data.error || 'Unable to load survey results');
    }
    setMetrics(data.metrics);
  };

  useEffect(() => {
    fetchMetrics().catch((error: unknown) => {
      setRequestError(error instanceof Error ? error.message : 'Unable to load survey results');
    });
  }, []);

  const handleSubmitSurvey = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);
    setRequestError(null);

    try {
      const res = await fetch('/api/tam/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farmerRole: role,
          district,
          scores: { pu: puRating, peu: peuRating, bi: biRating },
          consent,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Unable to submit survey response');
      }
      setIsSubmitted(true);
      setConsent(false);
      fetchMetrics().catch((error: unknown) => {
        setRequestError(error instanceof Error ? `Response saved, but results could not refresh: ${error.message}` : 'Response saved, but results could not refresh');
      });
    } catch (error: unknown) {
      setRequestError(error instanceof Error ? error.message : 'Unable to submit survey response');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportTamCsv = () => {
    const rows = [
      'AgriSense TAM Usability Study Summary (Actual Consented Responses Only)',
      `Exported At,${new Date().toISOString()}`,
      `Total Respondents,${metrics.totalRespondents}`,
      `Farmer Respondents (PPF Target 30),${metrics.farmerResponses}`,
      `Perceived Usefulness (PU) Mean,${metrics.puAverage === null ? 'N/A' : metrics.puAverage.toFixed(2)}`,
      `Perceived Ease of Use (PEU) Mean,${metrics.peuAverage === null ? 'N/A' : metrics.peuAverage.toFixed(2)}`,
      `Behavioral Intention (BI) Mean,${metrics.biAverage === null ? 'N/A' : metrics.biAverage.toFixed(2)}`,
      '',
      'Dimension,Mean Score (1-5),Sample Std Dev',
      ...metrics.dimensionBreakdown.map(
        (d) =>
          `"${d.dimension}",${d.meanScore === null ? 'N/A' : d.meanScore.toFixed(2)},${d.stdDev === null ? 'N/A' : d.stdDev.toFixed(2)}`,
      ),
    ];
    const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `AgriSense_TAM_Summary_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
  };

  const getLikertLabel = (score: number | null) => {
    if (score === null) return lang === 'en' ? 'Awaiting data' : 'तथ्याङ्क प्रतीक्षा';
    if (score >= 4.0) return lang === 'en' ? 'Strong acceptance (≥4.0)' : 'उच्च स्वीकार्यता (≥४.०)';
    if (score >= 3.0) return lang === 'en' ? 'Moderate acceptance (3.0–3.9)' : 'मध्यम स्वीकार्यता (३.०–३.९)';
    return lang === 'en' ? 'Needs improvement (<3.0)' : 'सुधार आवश्यक (<३.०)';
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header Banner */}
      <div className="bg-linear-to-br from-[#1b4332] via-[#2d6a4f] to-[#40916c] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden border border-emerald-800/40">
        <div className="relative z-10 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-widest bg-emerald-950/80 text-emerald-200 px-3 py-0.5 rounded-full border border-emerald-500/40">
              {lang === 'en' ? 'PPF Usability Evaluation' : 'PPF उपयोगिता मूल्याङ्कन'}
            </span>
            <span className="text-[11px] bg-amber-400/20 text-amber-200 border border-amber-400/30 px-2.5 py-0.5 rounded-full font-bold">
              {lang === 'en' ? 'PPF Phase 17 & Objective 6' : 'PPF चरण १७ तथा उद्देश्य ६'}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
            <Award className="w-7 h-7 text-amber-300" />
            <span>
              {lang === 'en'
                ? 'Technology Acceptance Model (TAM) Usability Study'
                : 'प्रविधि स्वीकार्यता मोडेल (TAM) उपयोगिता परीक्षण'}
            </span>
          </h1>

          <p className="text-xs sm:text-sm text-emerald-100/90 max-w-3xl leading-relaxed">
            {lang === 'en'
              ? 'Survey results will appear here only after genuine, consented submissions. The PPF requires at least 30 farmer participants; current results are not prefilled.'
              : 'वास्तविक सहमतिपछि प्राप्त सर्वेक्षण नतिजा मात्र यहाँ देखाइनेछ। PPF अनुसार कम्तीमा ३० किसान सहभागी आवश्यक छन्।'}
          </p>
        </div>
      </div>

      {requestError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{requestError}</span>
        </div>
      )}

      {/* Aggregate TAM KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: dimensionLabels['Perceived Usefulness (PU)'], value: metrics.puAverage },
          { label: dimensionLabels['Perceived Ease of Use (PEU)'], value: metrics.peuAverage },
          { label: dimensionLabels['Behavioral Intention to Use (BI)'], value: metrics.biAverage },
        ].map((item) => (
          <div key={item.label} className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs">
            <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-1">
              <span>{item.label}</span>
              <Star className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-3xl font-black text-stone-900 tracking-tight">
              {item.value === null ? '—' : item.value.toFixed(2)}
              <span className="text-sm font-semibold text-stone-400"> / 5.0</span>
            </div>
            <div className="text-[11px] text-stone-500 font-bold mt-1">
              {metrics.totalRespondents} {lang === 'en' ? 'actual responses' : 'वास्तविक प्रतिक्रिया'}
            </div>
          </div>
        ))}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-1">
            <span>{lang === 'en' ? 'Farmer responses' : 'किसान प्रतिक्रिया'}</span>
            <Users className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-3xl font-black text-stone-900 tracking-tight">{metrics.farmerResponses} / 30</div>
          <div className="text-[11px] text-purple-700 font-bold mt-1">
            {lang === 'en' ? 'PPF target is 30 unique farmers; uniqueness is not verified by the app' : 'PPF लक्ष्य ३० विशिष्ट किसान; एपले विशिष्टता प्रमाणित गर्दैन'}
          </div>
        </div>
      </div>

      {/* Main Content Grid: Detailed Constructs & Interactive Evaluation Form */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Aggregate results from actual submissions */}
        <div className="space-y-4">
          <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-extrabold text-base text-stone-900 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-emerald-700" />
                <span>{lang === 'en' ? 'Observed TAM response summary' : 'TAM प्रतिक्रिया सारांश'}</span>
              </h2>
              <button
                type="button"
                onClick={handleExportTamCsv}
                disabled={metrics.totalRespondents === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Export CSV' : 'CSV निर्यात'}</span>
              </button>
            </div>
            <div className="space-y-1.5 rounded-2xl border border-purple-200 bg-purple-50/70 p-3.5 text-xs">
              <div className="flex items-center justify-between font-bold text-purple-950">
                <span>{lang === 'en' ? 'PPF Collection Progress' : 'PPF संकलन प्रगति'}</span>
                <span>{metrics.farmerResponses} / 30 ({Math.min(100, Math.round((metrics.farmerResponses / 30) * 100))}%)</span>
              </div>
              <div className="h-2 w-full rounded-full bg-purple-200 overflow-hidden">
                <div
                  className="h-full bg-purple-700 rounded-full transition-all"
                  style={{ width: `${Math.min(100, (metrics.farmerResponses / 30) * 100)}%` }}
                />
              </div>
              <p className="text-[11px] text-purple-800">
                {metrics.farmerResponses >= 30
                  ? lang === 'en'
                    ? 'Target reached! Export CSV for your final report.'
                    : 'लक्ष्य पूरा भयो! प्रतिवेदनको लागि CSV डाउनलोड गर्नुहोस्।'
                  : lang === 'en'
                    ? `Collect ${30 - metrics.farmerResponses} more genuine farmer responses to meet the PPF sample size target. No fabricated entries are ever added.`
                    : `PPF लक्ष्य पूरा गर्न अझै ${30 - metrics.farmerResponses} वास्तविक किसान प्रतिक्रिया संकलन गर्नुहोस्।`}
              </p>
            </div>
            {metrics.totalRespondents === 0 ? (
              <p className="text-sm text-stone-600">
                {lang === 'en' ? 'No participant responses have been collected yet.' : 'अहिलेसम्म सहभागी प्रतिक्रिया संकलन गरिएको छैन।'}
              </p>
            ) : (
              <div className="space-y-3">
                {metrics.dimensionBreakdown.map((item) => (
                  <div key={item.dimension} className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200 space-y-1.5">
                    <div className="flex justify-between items-center text-xs font-bold text-stone-900">
                      <span>{dimensionLabels[item.dimension] || item.dimension}</span>
                      <span className="text-emerald-800 font-mono">
                        {item.meanScore === null ? '—' : `${item.meanScore.toFixed(2)} / 5.0`}
                      </span>
                    </div>
                    {item.meanScore !== null && (
                      <div className="h-2 w-full bg-stone-200 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${item.meanScore * 20}%` }} />
                      </div>
                    )}
                    <p className="text-[11px] text-stone-600">
                      {getLikertLabel(item.meanScore)} ·{' '}
                      {lang === 'en'
                        ? `Sample SD: ${item.stdDev === null ? 'not available' : item.stdDev.toFixed(2)}`
                        : `मानक विचलन: ${item.stdDev === null ? 'उपलब्ध छैन' : item.stdDev.toFixed(2)}`}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Interactive Evaluation Questionnaire Form */}
        <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-5">
          <div className="border-b border-stone-200 pb-3">
            <h2 className="font-extrabold text-base text-stone-900 flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-500" />
              <span>{lang === 'en' ? 'Submit Your Usability Evaluation' : 'आफ्नो उपयोगिता मूल्याङ्कन पठाउनुहोस्'}</span>
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              {lang === 'en'
                ? 'Rate the AgriSense platform on the standard 5-point Likert scale (1 = Strongly Disagree to 5 = Strongly Agree).'
                : 'प्रणालीलाई १ देखि ५ अंक सम्म रेटिङ गरी आफ्नो सुझाव दिनुहोस्।'}
            </p>
          </div>

          {isSubmitted ? (
            <div className="p-8 text-center space-y-3 bg-emerald-50 rounded-2xl border border-emerald-200 animate-in zoom-in-95">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h3 className="font-extrabold text-emerald-950 text-base">
                {lang === 'en' ? 'Thank You for Your Evaluation!' : 'मूल्याङ्कनका लागि धन्यवाद!'}
              </h3>
              <p className="text-xs text-emerald-800 max-w-sm mx-auto">
                {lang === 'en'
                  ? 'Your ratings without direct personal identifiers were saved successfully.'
                  : 'प्रत्यक्ष व्यक्तिगत पहिचान विवरण बिनाका मूल्याङ्कन सुरक्षित गरिए।'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsSubmitted(false);
                  setPuRating(0);
                  setPeuRating(0);
                  setBiRating(0);
                  setDistrict('');
                }}
                className="text-xs font-bold text-emerald-900 underline cursor-pointer pt-2"
              >
                {lang === 'en' ? 'Start another evaluation' : 'अर्को मूल्याङ्कन सुरु गर्नुहोस्'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitSurvey} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1">
                    {lang === 'en' ? 'Your Evaluator Role' : 'तपाईंको भूमिका'}
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as typeof role)}
                    className="w-full text-xs font-medium text-stone-900 p-2.5 rounded-xl border border-stone-300 bg-white"
                  >
                    <option value="Smallholder Farmer">{lang === 'en' ? 'Smallholder Farmer' : 'सानो किसान'}</option>
                    <option value="Commercial Grower">{lang === 'en' ? 'Commercial Grower' : 'व्यावसायिक कृषक'}</option>
                    <option value="Agricultural Officer">{lang === 'en' ? 'Agricultural Officer' : 'कृषि प्राविधिक'}</option>
                    <option value="Agronomy Student">{lang === 'en' ? 'Agronomy Student' : 'कृषि विद्यार्थी'}</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1">
                    {lang === 'en' ? 'District' : 'जिल्ला'}
                  </label>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    required
                    minLength={2}
                    maxLength={80}
                    placeholder={lang === 'en' ? 'e.g. Chitwan, Kavre, Kaski' : 'जस्तै: चितवन, काभ्रे, कास्की'}
                    className="w-full text-xs font-medium text-stone-900 p-2.5 rounded-xl border border-stone-300 bg-white"
                  />
                </div>
              </div>

              {/* PU rating */}
              <div className="space-y-1.5 p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                <label className="text-xs font-bold text-stone-900 block">
                  {lang === 'en'
                    ? '1. Perceived Usefulness: AgriSense provides valuable crop, market, and weather intelligence.'
                    : '१. अनुभूत उपयोगिता: एग्रीसेन्सले बाली, बजार र मौसमसम्बन्धी उपयोगी जानकारी दिन्छ।'}
                </label>
                <div className="flex items-center justify-between gap-1 pt-1">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setPuRating(val)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        puRating === val
                          ? 'bg-emerald-700 text-white shadow-xs'
                          : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {val} ★
                    </button>
                  ))}
                </div>
              </div>

              {/* PEU rating */}
              <div className="space-y-1.5 p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                <label className="text-xs font-bold text-stone-900 block">
                  {lang === 'en'
                    ? '2. Perceived Ease of Use: Navigation and natural Nepali translation are simple and clear.'
                    : '२. प्रयोग गर्न सजिलोपन: नेभिगेसन र नेपाली अनुवाद सरल तथा स्पष्ट छन्।'}
                </label>
                <div className="flex items-center justify-between gap-1 pt-1">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setPeuRating(val)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        peuRating === val
                          ? 'bg-emerald-700 text-white shadow-xs'
                          : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {val} ★
                    </button>
                  ))}
                </div>
              </div>

              {/* BI rating */}
              <div className="space-y-1.5 p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                <label className="text-xs font-bold text-stone-900 block">
                  {lang === 'en'
                    ? '3. Adoption Intention: I intend to use AgriSense and recommend it to fellow farmers.'
                    : '३. प्रयोग गर्ने मनसाय: म एग्रीसेन्स प्रयोग गर्नेछु र अन्य किसानलाई पनि सिफारिस गर्नेछु।'}
                </label>
                <div className="flex items-center justify-between gap-1 pt-1">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setBiRating(val)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        biRating === val
                          ? 'bg-emerald-700 text-white shadow-xs'
                          : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {val} ★
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 accent-emerald-700"
                  required
                />
                <span>
                  {lang === 'en'
                    ? 'I have read the approved study information and voluntarily consent to submit my ratings for academic evaluation. My name, phone, and email are not collected; role, district, submission date, and ratings are recorded. I understand my response cannot be individually withdrawn after submission.'
                    : 'मैले स्वीकृत अध्ययन जानकारी पढेको छु र शैक्षिक मूल्याङ्कनका लागि स्वेच्छाले मूल्याङ्कन बुझाउन सहमत छु। नाम, फोन र इमेल संकलन हुँदैन; भूमिका, जिल्ला, मिति र मूल्याङ्कन राखिन्छ। बुझाइसकेपछि व्यक्तिगत प्रतिक्रिया हटाउन नसकिने कुरा बुझ्दछु।'}
                </span>
              </label>

              <button
                type="submit"
                disabled={isSubmitting || !consent || !district.trim() || !puRating || !peuRating || !biRating}
                className="w-full py-3 rounded-2xl bg-[#1b4332] hover:bg-emerald-900 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? lang === 'en' ? 'Submitting...' : 'पठाउँदै...'
                    : lang === 'en' ? 'Submit TAM Evaluation' : 'TAM मूल्याङ्कन बुझाउनुहोस्'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Pre-Development Requirements & Needs-Assessment Survey (Separate from post-use TAM PU/PEU/BI) */}
      <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider bg-sky-100 text-sky-900 border border-sky-200 px-2.5 py-0.5 rounded-full">
              {lang === 'en' ? 'Chapter 3 · Pre-Development Survey (Not TAM PU/PEU/BI)' : 'अध्याय ३ · विकास-पूर्व आवश्यकता सर्वेक्षण'}
            </span>
            <h2 className="font-extrabold text-base text-stone-900 mt-1.5">
              {lang === 'en'
                ? 'Anonymized Requirements & Needs-Assessment Findings (n = 31)'
                : 'अनामिक आवश्यकता सर्वेक्षण सारांश (n = ३१)'}
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {lang === 'en'
                ? 'Collected 22–23 Aug 2026 via Google Forms (names and emails removed). Kept separate from the post-use TAM usability study above.'
                : '२२–२३ अगस्ट २०२६ मा संकलित (नाम र इमेल हटाइएका)। माथिको TAM प्रयोग-पश्चात अध्ययनबाट अलग राखिएको।'}
            </p>
          </div>
          <span className="text-xs font-bold bg-emerald-50 text-emerald-900 border border-emerald-200 px-3 py-1 rounded-full">
            74.2% (23/31) {lang === 'en' ? 'Positive Need' : 'सकारात्मक आवश्यकता'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 space-y-1">
            <div className="font-bold text-stone-700">{lang === 'en' ? 'Respondent Roles' : 'सहभागी भूमिका'}</div>
            <p className="text-stone-600 leading-relaxed">
              Farmer: <strong>6</strong> · Agri. worker: <strong>10</strong> · Agri. professional: <strong>5</strong> · Other: <strong>10</strong>
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 space-y-1">
            <div className="font-bold text-stone-700">{lang === 'en' ? 'Crop Recommender Need (Q8)' : 'बाली सिफारिस उपयोगिता (प्रश्न ८)'}</div>
            <p className="text-stone-600 leading-relaxed">
              Very Useful: <strong>12</strong> · Useful: <strong>11</strong> · Neutral: <strong>4</strong> · Not Useful: <strong>4</strong>
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 space-y-1">
            <div className="font-bold text-stone-700">{lang === 'en' ? 'Language Preference (Q12)' : 'भाषा प्राथमिकता (प्रश्न १२)'}</div>
            <p className="text-stone-600 leading-relaxed">
              Both EN/NP: <strong>14</strong> (45.2%) · Nepali: <strong>7</strong> · English: <strong>7</strong> · Other: <strong>3</strong>
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 space-y-1">
            <div className="font-bold text-stone-700">{lang === 'en' ? 'Offline & Platform (Q11, Q13)' : 'अफलाइन र प्लेटफर्म'}</div>
            <p className="text-stone-600 leading-relaxed">
              Offline: <strong>3.48/5</strong> (SD 1.21, 17/31 ≥4) · Mobile: <strong>12</strong> · Both: <strong>8</strong> · Web: <strong>5</strong>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
