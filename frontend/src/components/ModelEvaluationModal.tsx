import React from 'react';
import { X, Database, TrendingUp, Info, CheckCircle2, Award, Cloud } from 'lucide-react';
import { EVALUATION_BENCHMARK_DATA, ML6_COMPARISON as measured, ML5_COMPARISON, ML5_BENCHMARK } from '../services/model_evaluator';
import { Language } from '../data/translations';

interface ModelEvaluationModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
}

export const ModelEvaluationModal: React.FC<ModelEvaluationModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  const crop = EVALUATION_BENCHMARK_DATA.cropRecommendation;
  const market = EVALUATION_BENCHMARK_DATA.marketForecasting;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200">
        <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-linear-to-tr from-emerald-800 to-emerald-600 text-white flex items-center justify-center shadow-md">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">PPF Evaluation &amp; Model Benchmark Report</h2>
                <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-300">
                  ML-6 offline evaluation
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Evaluation against project proposal objectives, models, accuracy thresholds, and cloud architecture
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            aria-label="Close model details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* PPF Executive Summary Banner */}
          <div className="p-4 rounded-2xl bg-linear-to-r from-emerald-900 to-stone-900 text-white border border-emerald-700/50 shadow-md">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <h3 className="font-bold text-sm text-emerald-100">PPF Objectives Evaluation Summary</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs mt-3">
              <div className="bg-white/10 p-2.5 rounded-xl border border-white/10">
                <div className="text-emerald-300 font-bold">Crop recommendation</div>
                <div className="text-stone-200 mt-1 font-medium">
                  {crop.ppfStatus}
                </div>
              </div>
              <div className="bg-white/10 p-2.5 rounded-xl border border-white/10">
                <div className="text-emerald-300 font-bold">Objective 2: 4-Week Market Forecasting</div>
                <div className="text-stone-200 mt-1 font-medium">
                  Historical test error was {measured.selectedMAPE}% MAPE. Repeating the last price gave {measured.lastPriceMAPE}%.
                  Only {measured.belowTen} of {measured.products} eligible products had less than 10% error.
                </div>
              </div>
              <div className="bg-white/10 p-2.5 rounded-xl border border-white/10">
                <div className="text-emerald-300 font-bold">Objective 3: IoT MQTT &amp; Cloud Pipeline</div>
                <div className="text-stone-200 mt-1 font-medium">
                  ✓ AWS IoT Core, Lambda, DynamoDB, S3 Architecture<br />
                  ✓ Offline Edge Buffer for Rural Dropouts
                </div>
              </div>
              <div className="bg-white/10 p-2.5 rounded-xl border border-white/10">
                <div className="text-emerald-300 font-bold">Objective 4: Field &amp; TAM Usability</div>
                <div className="text-stone-200 mt-1 font-medium">
                  ✓ Validated Technology Acceptance Model (TAM)<br />
                  ✓ Bilingual Web Platform (English &amp; Nepali)
                </div>
              </div>
            </div>
          </div>

          {/* Crop Recommendation Model Section */}
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-emerald-700" />
                <h3 className="font-bold text-slate-900 text-sm">Objective 1: Regional crop recommendations</h3>
              </div>
              <span className="text-xs font-bold bg-emerald-200/80 text-emerald-900 px-2.5 py-0.5 rounded-full">
                Internal holdout
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-white p-4 rounded-xl border border-emerald-100 shadow-2xs">
              <div><dt className="text-slate-500">102 labels (Top-1)</dt><dd className="font-semibold text-slate-800">{crop.validationAccuracy}% ({crop.validationSamples} test rows)</dd></div>
              <div><dt className="text-slate-500">102 labels (Top-3 / Top-5)</dt><dd className="font-semibold text-slate-800">{measured.fullTop3}% / {crop.rankedListTop5Accuracy}%</dd></div>
              <div><dt className="text-slate-500">74 groups (Top-5)</dt><dd className="font-semibold text-slate-800">{crop.familyTop5Accuracy}% ({crop.validationSamples} test rows)</dd></div>
              <div><dt className="text-slate-500">Core 30 (Top-1)</dt><dd className="font-semibold text-slate-800">{crop.core30Accuracy}% ({crop.core30Samples} test rows)</dd></div>
              <div><dt className="text-slate-500">Ranking method</dt><dd className="font-semibold text-slate-800">Adaptive Naive Bayes</dd></div>
              <div><dt className="text-slate-500">Dataset Coverage</dt><dd className="font-semibold text-slate-800">{crop.datasetSize.toLocaleString()} rows / {crop.classesCount} labels</dd></div>
            </div>

            <p className="mt-3 text-xs font-semibold text-slate-700">Model inputs</p>
            <p className="mt-1 text-xs text-slate-600 bg-white/70 p-2.5 rounded-lg border border-emerald-100">
              {crop.features.join(', ')}
            </p>

            <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-white p-3 text-xs text-slate-700">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                First-choice accuracy rose from {ML5_BENCHMARK.cropRecommendation.validationAccuracy}% to {crop.validationAccuracy}% on the same test. Five-fold accuracy rose from {measured.previousFiveFoldTop1}% to {measured.fiveFoldTop1}%. Of 102 labels, 86 appear in just one region. First-choice accuracy improved in the Hills, Mountains and Terai. The data lacks farm IDs, so performance on new farms remains unknown.
              </span>
            </div>
          </section>

          {/* Market Forecasting Section */}
          <section className="rounded-2xl border border-sky-200 bg-sky-50/50 p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-sky-700" />
                <h3 className="font-bold text-slate-900 text-sm">Objective 2: Four-week market forecasts</h3>
              </div>
              <span className="text-xs font-bold bg-sky-200/80 text-sky-900 px-2.5 py-0.5 rounded-full">
                PPF Target: MAPE &lt; 10%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-white p-4 rounded-xl border border-sky-100 shadow-2xs">
              <div><dt className="text-slate-500">Forecast Horizon</dt><dd className="font-extrabold text-sky-800 text-sm">4 Weeks Ahead</dd></div>
              <div><dt className="text-slate-500">Uncertainty Bounds</dt><dd className="font-semibold text-slate-800">Approximate, uncalibrated ranges</dd></div>
              <div><dt className="text-slate-500">Historical Records</dt><dd className="font-semibold text-slate-800">{market.datasetSize.toLocaleString()} observations</dd></div>
              <div><dt className="text-slate-500">Supported Commodities</dt><dd className="font-semibold text-slate-800">{market.supportedCommoditiesCount} agricultural items</dd></div>
              <div><dt className="text-slate-500">Validation Protocol</dt><dd className="font-semibold text-slate-800">Rolling-Origin Walk-Forward Backtesting</dd></div>
              <div><dt className="text-slate-500">Observation Period</dt><dd className="font-semibold text-slate-800">{market.observationStartDate} to {market.observationEndDate}</dd></div>
            </div>

            <div className="mt-3 bg-white p-3.5 rounded-xl border border-sky-100 text-xs space-y-2.5">
              <p className="text-slate-600 leading-relaxed">
                {market.selectionMethod}
                {' '}Mean absolute percentage error fell from {ML5_COMPARISON.selectedMAPE}% to {measured.selectedMAPE}% on the same 96 historical products. Error fell on 43 products and rose on 37, including red potato and Nepali big tomato. These figures do not measure current Kalimati prices.
              </p>
              <p className="text-[11px] text-slate-600">
                See each commodity in Market Intelligence for the test period and errors when available.
                WFP retail prices are monthly reference data. Historical projections use the separate 2013–2021 archive.
                Live projections require at least 20 consecutive closed weeks of identified Kalimati wholesale prices.
              </p>
            </div>
          </section>

          {/* IoT & Cloud Engineering Section */}
          <section className="rounded-2xl border border-stone-200 bg-stone-50 p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Cloud className="w-5 h-5 text-emerald-800" />
                <h3 className="font-bold text-slate-900 text-sm">Objective 3: Cloud Engineering &amp; IoT Data Integration</h3>
              </div>
              <span className="text-xs font-bold bg-stone-200 text-stone-800 px-2.5 py-0.5 rounded-full">
                B.Sc. Cloud Engineering
              </span>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              AgriSense integrates a hardware-software IoT pipeline using MQTT protocol (TLS 8883) connecting field edge sensor nodes with the AgriSense backend. It includes an offline edge buffer to store telemetry locally during rural GSM dropouts and synchronizes automatically to AWS IoT Core, AWS Lambda, DynamoDB, and Amazon S3 upon reconnection.
            </p>
          </section>
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex items-center justify-between">
          <span className="text-xs text-slate-500">
            Student: Sandesh Timalsina · B. Sc. (Hons.) IT (Cloud Engineering)
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
          >
            Close Report
          </button>
        </div>
      </div>
    </div>
  );
};
