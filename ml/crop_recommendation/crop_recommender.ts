import { CROP_AGRONOMIC_DATABASE, CropAgronomicProfile } from '../../frontend/src/data/nepal_agronomy';
import {
  CropRecommendationItem,
  RecommendationResponse,
  SoilAndClimateInputs,
} from '../../frontend/src/types';
import { CROP_FEATURES, CROP_SCHEMA, cropVector, parseCropRequest } from '../../frontend/src/data/crop_contract';
import { CORE_30_NEPAL_FAMILIES, CORE_30_SET, getCropFamily, loadCropData, profileKey,
  seededRandom, stratify, supportWarnings, type CropRow as CropSample } from './crop_dataset';
import { calendarContext, cropSeasons } from './season';
export { getCropFamily, CORE_30_NEPAL_FAMILIES };

interface DecisionNode {
  feature?: number;
  threshold?: number;
  left?: DecisionNode;
  right?: DecisionNode;
  votes?: Map<string, number>;
}

interface RegionForest {
  trees: DecisionNode[];
  samples: CropSample[];
}

interface ClassGaussianStats {
  label: string;
  count: number;
  mean: number[];
  variance: number[];
  regionCounts: Map<string, number>;
  bounds?: {low:number; high:number; tail:number}[];
}

interface PooledGaussianModel {
  totalSamples: number;
  classes: ClassGaussianStats[];
}

export const MODEL_VERSION = 'v6.0-Nepal-Adaptive-NaiveBayes-ML6';
export const ML5_MODEL_VERSION = 'v5.0-Nepal-Regularized-GaussianNB-ML5';
export const ML4_MODEL_VERSION = 'v4.1-Nepal-Random-Forest-GaussianNB-Ensemble-ML4';
const TREE_COUNT = 75;
const MAX_TREE_DEPTH = 16;
const MIN_LEAF_SIZE = 2;
const GNB_WEIGHT = 0.5;
const RF_WEIGHT = 0.5;
const FEATURE_COUNT = CROP_FEATURES.length;
const { samples: cropSamples } = loadCropData();

const cropLabels = [...new Set(cropSamples.map((sample) => sample.label))];
let fullGaussianModelCache: PooledGaussianModel | undefined;

const cropFamilyCount = new Set(cropLabels.map(getCropFamily)).size;

function findProfile(label: string): CropAgronomicProfile | undefined {
  const key = profileKey(label);
  return CROP_AGRONOMIC_DATABASE.find(profile => profile.id === key);
}

function countLabels(samples: CropSample[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const sample of samples) counts.set(sample.label, (counts.get(sample.label) ?? 0) + 1);
  return counts;
}

function gini(counts: Map<string, number>, total: number): number {
  if (total === 0) return 0;
  let squaredShareSum = 0;
  for (const count of counts.values()) {
    const share = count / total;
    squaredShareSum += share * share;
  }
  return 1 - squaredShareSum;
}

function trainTree(samples: CropSample[], random: () => number, depth = 0): DecisionNode {
  const counts = countLabels(samples);
  if (depth >= MAX_TREE_DEPTH || samples.length < MIN_LEAF_SIZE * 2 || counts.size === 1) {
    return { votes: counts };
  }

  const features = Array.from({ length: FEATURE_COUNT }, (_, index) => index);
  for (let i = features.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [features[i], features[j]] = [features[j], features[i]];
  }
  const featureSubset = features.slice(0, 3);
  const parentImpurity = gini(counts, samples.length);
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;

  for (const feature of featureSubset) {
    const ordered = [...samples].sort((a, b) => a.features[feature] - b.features[feature]);
    const leftCounts = new Map<string, number>();
    const rightCounts = new Map(counts);
    for (let i = 0; i < ordered.length - 1; i++) {
      const label = ordered[i].label;
      leftCounts.set(label, (leftCounts.get(label) ?? 0) + 1);
      const rightCount = (rightCounts.get(label) ?? 0) - 1;
      if (rightCount === 0) rightCounts.delete(label);
      else rightCounts.set(label, rightCount);

      const leftSize = i + 1;
      const rightSize = ordered.length - leftSize;
      if (
        leftSize < MIN_LEAF_SIZE ||
        rightSize < MIN_LEAF_SIZE ||
        ordered[i].features[feature] === ordered[i + 1].features[feature]
      ) {
        continue;
      }

      const weightedImpurity =
        (leftSize / samples.length) * gini(leftCounts, leftSize) +
        (rightSize / samples.length) * gini(rightCounts, rightSize);
      const gain = parentImpurity - weightedImpurity;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = feature;
        bestThreshold = (ordered[i].features[feature] + ordered[i + 1].features[feature]) / 2;
      }
    }
  }

  if (bestFeature < 0) return { votes: counts };
  const bestLeft = samples.filter((sample) => sample.features[bestFeature] <= bestThreshold);
  const bestRight = samples.filter((sample) => sample.features[bestFeature] > bestThreshold);
  if (bestLeft.length < MIN_LEAF_SIZE || bestRight.length < MIN_LEAF_SIZE) {
    return { votes: counts };
  }

  return {
    feature: bestFeature,
    threshold: bestThreshold,
    left: trainTree(bestLeft, random, depth + 1),
    right: trainTree(bestRight, random, depth + 1),
  };
}

export function trainForest(samples: CropSample[], seed: number): RegionForest {
  const random = seededRandom(seed);
  const trees = Array.from({ length: TREE_COUNT }, () => {
    const bootstrap = Array.from({ length: samples.length }, () =>
      samples[Math.floor(random() * samples.length)],
    );
    return trainTree(bootstrap, random);
  });
  return { trees, samples };
}

/**
 * Fits Pooled-Region Gaussian Naive Bayes:
 * Estimates each crop's NPK & climate Gaussian parameters across ALL regions where it appears
 * (avoiding small-sample fragmentation), then weights each class by its empirical regional
 * prior P(class, region) = count(class, region) / N.
 */
export function trainPooledGaussianModel(samples: CropSample[]): PooledGaussianModel {
  const byClass = new Map<string, { xs: number[][]; regionCounts: Map<string, number> }>();
  for (const sample of samples) {
    let entry = byClass.get(sample.label);
    if (!entry) {
      entry = { xs: [], regionCounts: new Map() };
      byClass.set(sample.label, entry);
    }
    entry.xs.push(sample.features);
    entry.regionCounts.set(sample.region, (entry.regionCounts.get(sample.region) ?? 0) + 1);
  }

  const classes: ClassGaussianStats[] = [...byClass.entries()].map(([label, entry]) => {
    const n = entry.xs.length;
    const mean = Array(FEATURE_COUNT).fill(0);
    for (const x of entry.xs) {
      for (let f = 0; f < FEATURE_COUNT; f++) mean[f] += x[f] / n;
    }
    const variance = Array(FEATURE_COUNT).fill(0);
    for (const x of entry.xs) {
      for (let f = 0; f < FEATURE_COUNT; f++) {
        const diff = x[f] - mean[f];
        variance[f] += (diff * diff) / Math.max(1, n - 1);
      }
    }
    for (let f = 0; f < FEATURE_COUNT; f++) {
      variance[f] = Math.max(variance[f], 1e-4);
    }
    return { label, count: n, mean, variance, regionCounts: entry.regionCounts };
  });

  return { totalSamples: samples.length, classes };
}

// Median within-class variances provide a robust reference for each feature.
// Leave unusually narrow or broad crop distributions largely independent.
export function regularizeGaussian(model: PooledGaussianModel, strength: number): PooledGaussianModel {
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw new Error('Invalid shrinkage');
  const typical = CROP_FEATURES.map((_, j) => {
    const v = model.classes.map(c => c.variance[j]).sort((a,b) => a-b);
    return (v[Math.floor((v.length-1)/2)] + v[Math.floor(v.length/2)]) / 2;
  });
  const classes = model.classes.map(c => ({ ...c, variance: c.variance.map((v,j) => {
    const distance = Math.log(v / typical[j]);
    const weight = strength * Math.exp(-0.5 * (distance / 0.55) ** 2);
    return v + weight * (typical[j] - v);
  }) }));
  return { ...model, classes };
}

// Selected on inner folds of the ML-3 training split. The reporting
// groups and Core 30 retain their separately evaluated Gaussian fits.
export function fitML5Ranker(rows: CropSample[]) {
  return regularizeGaussian(trainPooledGaussianModel(rows), 0.75);
}

// A flat class distribution has kurtosis near 1.8, a Gaussian near 3.
// Estimate the shape from training rows only. Retain a smooth nonzero
// density outside the observed range instead of hard agronomic cutoffs.
export function fitCropRanker(rows: CropSample[], tailScale = 1): PooledGaussianModel {
  if (!(tailScale > 0 && Number.isFinite(tailScale))) throw new Error('Invalid tail scale');
  const model = trainPooledGaussianModel(rows);
  const byLabel = new Map<string, number[][]>();
  for (const row of rows) {
    if (!byLabel.has(row.label)) byLabel.set(row.label, []);
    byLabel.get(row.label)!.push(row.features);
  }
  for (const cls of model.classes) {
    const values = byLabel.get(cls.label)!;
    if (cls.count < 40) continue;
    const kurtosis = cls.mean.map((center,j) => {
      const variance = cls.variance[j]*(cls.count-1)/cls.count;
      return values.reduce((s,v)=>s+(v[j]-center)**4,0)/(cls.count*variance**2);
    });
    if (kurtosis.some(k=>k<1) || kurtosis.reduce((a,b)=>a+b)/FEATURE_COUNT > 2.2) continue;
    cls.bounds = cls.mean.map((_,j)=>{
      const column = values.map(v=>v[j]);
      const halfStep = column.every(Number.isInteger) ? 0.5 : 0;
      const low = Math.min(...column)-halfStep;
      const high = Math.max(...column)+halfStep;
      return {low, high, tail:tailScale*(high-low)/(cls.count-1)};
    });
  }
  const gaussian = model.classes.filter(c=>!c.bounds);
  if (!gaussian.length) return model;
  const adjusted = regularizeGaussian({...model,classes:gaussian},0.75);
  const lookup = new Map(adjusted.classes.map(c=>[c.label,c]));
  return {...model, classes:model.classes.map(c=>lookup.get(c.label) ?? c)};
}

export function rankCrops(model: PooledGaussianModel, features: number[], region: string) {
  return [...predictGaussianProbabilities(model, features, region)]
    .map(([label, score]) => ({ label, score }))
    .sort((a, b) => b.score - a.score);
}

function getFullGaussianModel(): PooledGaussianModel {
  if (!fullGaussianModelCache) {
    fullGaussianModelCache = fitCropRanker(cropSamples);
  }
  return fullGaussianModelCache;
}

function getLeaf(tree: DecisionNode, features: number[]): Map<string, number> {
  let node = tree;
  while (node.votes === undefined) {
    const feature = node.feature;
    const threshold = node.threshold;
    if (feature === undefined || threshold === undefined || !node.left || !node.right) {
      throw new Error('Invalid crop decision tree node');
    }
    node = features[feature] <= threshold ? node.left : node.right;
  }
  return node.votes;
}

export function predictForestProbabilities(trees: DecisionNode[], features: number[]): Map<string, number> {
  const probabilities = new Map<string, number>();
  for (const tree of trees) {
    const leafVotes = getLeaf(tree, features);
    const leafTotal = [...leafVotes.values()].reduce((sum, count) => sum + count, 0);
    for (const [label, count] of leafVotes) {
      probabilities.set(
        label,
        (probabilities.get(label) ?? 0) + count / (leafTotal * trees.length),
      );
    }
  }
  return probabilities;
}

export function predictGaussianProbabilities(
  model: PooledGaussianModel,
  features: number[],
  region: string,
): Map<string, number> {
  const logPosteriors: Array<[string, number]> = [];
  let maxLogP = -Infinity;

  for (const cls of model.classes) {
    const regionCount = cls.regionCounts.get(region) ?? 0;
    if (regionCount === 0) continue;
    let logP = Math.log(regionCount / model.totalSamples);
    for (let f = 0; f < FEATURE_COUNT; f++) {
      if (cls.bounds) {
        const {low,high,tail} = cls.bounds[f];
        const outside = Math.max(0, low-features[f], features[f]-high);
        logP -= Math.log(high-low+2*tail) + outside/tail;
        continue;
      }
      const diff = features[f] - cls.mean[f];
      logP += -0.5 * (Math.log(2 * Math.PI * cls.variance[f]) + (diff * diff) / cls.variance[f]);
    }
    logPosteriors.push([cls.label, logP]);
    if (logP > maxLogP) maxLogP = logP;
  }

  if (!logPosteriors.length) throw new Error('No candidate crops for this region and mode.');

  const probs = new Map<string, number>();
  let sumExp = 0;
  for (const [label, logP] of logPosteriors) {
    const val = Math.exp(logP - maxLogP);
    probs.set(label, val);
    sumExp += val;
  }
  if (sumExp > 0) {
    for (const [label, val] of probs) {
      probs.set(label, val / sumExp);
    }
  }
  return probs;
}

export function predictEnsembleRanked(
  rfProbs: Map<string, number>,
  gnbProbs: Map<string, number>,
): Array<{ label: string; score: number; rfScore: number; gnbScore: number }> {
  const labels = new Set([...rfProbs.keys(), ...gnbProbs.keys()]);
  return [...labels]
    .map((label) => {
      const rfScore = rfProbs.get(label) ?? 0;
      const gnbScore = gnbProbs.get(label) ?? 0;
      return {
        label,
        score: RF_WEIGHT * rfScore + GNB_WEIGHT * gnbScore,
        rfScore,
        gnbScore,
      };
    })
    .sort((a, b) => b.score - a.score);
}

export interface CropModelAccuracy {
  accuracy: number;
  correct: number;
  total: number;
  split: string;
  top3Accuracy: number;
  top5Accuracy: number;
  familyTop1Accuracy: number;
  familyTop3Accuracy: number;
  familyCount: number;
  groupedTop1Accuracy: number;
  groupedTop3Accuracy: number;
  groupedTop5Accuracy: number;
  core30Accuracy: number;
  core30Top3Accuracy: number;
  core30Top5Accuracy: number;
  core30Correct: number;
  core30Total: number;
  gnbOnlyAccuracy: number;
  rankedListTop5Accuracy: number;
  ppfRequirementMet: boolean;
}

function evaluatePooledGaussianSplit(samples: CropSample[], labelFn: (s: CropSample) => string): {
  top1: number;
  top3: number;
  top5: number;
  correct: number;
  total: number;
} {
  const { train, test } = stratify(samples, labelFn);
  const relabeledTrain = train.map((s) => ({ ...s, label: labelFn(s) }));
  const model = trainPooledGaussianModel(relabeledTrain);

  let correct = 0;
  let top3Correct = 0;
  let top5Correct = 0;
  for (const sample of test) {
    const actual = labelFn(sample);
    const ranked = [...predictGaussianProbabilities(model, sample.features, sample.region).entries()]
      .sort((a, b) => b[1] - a[1]);
    if (ranked[0]?.[0] === actual) correct++;
    if (ranked.slice(0, 3).some((r) => r[0] === actual)) top3Correct++;
    if (ranked.slice(0, 5).some((r) => r[0] === actual)) top5Correct++;
  }

  const total = test.length;
  return {
    top1: total > 0 ? Number(((correct / total) * 100).toFixed(2)) : 0,
    top3: total > 0 ? Number(((top3Correct / total) * 100).toFixed(2)) : 0,
    top5: total > 0 ? Number(((top5Correct / total) * 100).toFixed(2)) : 0,
    correct,
    total,
  };
}

let heldOutAccuracy: CropModelAccuracy | undefined;

export function evaluateCropModel(): CropModelAccuracy {
  if (heldOutAccuracy) return heldOutAccuracy;
  const { train: trainingAll, test } = stratify(cropSamples, s => s.label);
  const ordinary = trainPooledGaussianModel(trainingAll);
  const model = fitCropRanker(trainingAll);
  let correct = 0;
  let gnbCorrect = 0;
  let top3Correct = 0;
  let top5Correct = 0;
  let familyTop1Correct = 0;
  let familyTop3Correct = 0;
  const total = test.length;

  for (const sample of test) {
    const ranked = rankCrops(model, sample.features, sample.region);
    const actualFamily = getCropFamily(sample.label);
    if (rankCrops(ordinary, sample.features, sample.region)[0]?.label === sample.label) gnbCorrect++;
    if (ranked[0]?.label === sample.label) correct++;
    if (ranked.slice(0, 3).some(r => r.label === sample.label)) top3Correct++;
    if (ranked.slice(0, 5).some(r => r.label === sample.label)) top5Correct++;
    if (ranked[0] && getCropFamily(ranked[0].label) === actualFamily) familyTop1Correct++;
    if (ranked.slice(0, 3).some(r => getCropFamily(r.label) === actualFamily)) familyTop3Correct++;
  }

  if (total === 0) throw new Error('Crop dataset does not have enough samples for held-out evaluation');

  const top1 = Number(((correct / total) * 100).toFixed(2));
  const top3 = Number(((top3Correct / total) * 100).toFixed(2));
  const top5 = Number(((top5Correct / total) * 100).toFixed(2));
  const fam1 = Number(((familyTop1Correct / total) * 100).toFixed(2));
  const fam3 = Number(((familyTop3Correct / total) * 100).toFixed(2));

  const familyEval = evaluatePooledGaussianSplit(cropSamples, (s) => getCropFamily(s.label));
  const core30Samples = cropSamples.filter((s) => CORE_30_SET.has(getCropFamily(s.label)));
  const core30Eval = evaluatePooledGaussianSplit(core30Samples, (s) => getCropFamily(s.label));

  heldOutAccuracy = {
    accuracy: top1,
    correct,
    total,
    split: 'Deterministic stratified 80/20 holdout by region and crop class',
    top3Accuracy: top3,
    top5Accuracy: top5,
    familyTop1Accuracy: fam1,
    familyTop3Accuracy: fam3,
    familyCount: cropFamilyCount,
    groupedTop1Accuracy: familyEval.top1,
    groupedTop3Accuracy: familyEval.top3,
    groupedTop5Accuracy: familyEval.top5,
    core30Accuracy: core30Eval.top1,
    core30Top3Accuracy: core30Eval.top3,
    core30Top5Accuracy: core30Eval.top5,
    core30Correct: core30Eval.correct,
    core30Total: core30Eval.total,
    gnbOnlyAccuracy: Number(((gnbCorrect / total) * 100).toFixed(2)),
    rankedListTop5Accuracy: top5,
    ppfRequirementMet: correct / total >= 0.85,
  };
  return heldOutAccuracy;
}

let core30GaussianModelCache: PooledGaussianModel | undefined;

function getCore30GaussianModel(): PooledGaussianModel {
  if (!core30GaussianModelCache) {
    const coreSamples = cropSamples
      .filter((s) => CORE_30_SET.has(getCropFamily(s.label)))
      .map((s) => ({ ...s, label: getCropFamily(s.label) }));
    core30GaussianModelCache = trainPooledGaussianModel(coreSamples);
  }
  return core30GaussianModelCache;
}

export function recommendCrops(inputs: SoilAndClimateInputs): RecommendationResponse {
  inputs = parseCropRequest(inputs);
  const isCore30 = inputs.mode === 'core30';
  const inputFeatures = cropVector(inputs);
  const inputWarnings = supportWarnings(inputs, isCore30
    ? cropSamples.filter(row => CORE_30_SET.has(getCropFamily(row.label))) : cropSamples);
  const validation = evaluateCropModel();

  if (isCore30) {
    const coreModel = getCore30GaussianModel();
    const probs = predictGaussianProbabilities(coreModel, inputFeatures, inputs.region);
    const candidates = [...probs.entries()]
      .map(([family, score]) => ({ label: family.replace(/\b\w/g, (c) => c.toUpperCase()), family, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const coreSamplesAll = cropSamples.filter((s) => CORE_30_SET.has(getCropFamily(s.label)));
    const recommendations: CropRecommendationItem[] = candidates.map(({ label, family, score }, index) => {
      const profile = findProfile(family);
      const seasons = cropSeasons(getCropFamily(label), inputs, profile?.primarySeasons ?? []);
      const inSeason = seasons.includes(inputs.season);
      const context = calendarContext(getCropFamily(label), inputs);
      const soilMatch = profile?.soilTypes.includes(inputs.soilType);
      const matchingSamples = coreSamplesAll.filter(sample => sample.region === inputs.region && getCropFamily(sample.label) === family);
      const ranges = (feature: number) => {
        const values = matchingSamples.map((sample) => sample.features[feature]);
        return values.length ? `${Math.min(...values)} - ${Math.max(...values)}` : 'Not reported';
      };
      const reasons = [
        `Core 30 Gaussian NB ranking score ${Math.round(score * 100)}%.`,
      ];
      if (context) reasons.push(context);
      if (profile && inSeason) {
        reasons.push(`The current season (${inputs.season}) matches the crop's recommended season.`);
      }
      const riskFactors = profile
        ? profile.nepalContext.criticalRisks.map((risk) => `Agronomic alert: ${risk}`)
        : [];
      if (getCropFamily(label) === 'clive') {
        riskFactors.push('The source name Clive is unresolved. Confirm the crop identity before using this result.');
      }
      if (profile && !inSeason) {
        riskFactors.unshift(
          `Season is separate from the model score. Typical seasons for these conditions include ${seasons.join(', ')}.`,
        );
      }

      return {
        cropName: label,
        nepaliName: profile?.nepaliName ?? label,
        suitabilityScore: Math.round(score * 100),
        neighborAgreement: Number(score.toFixed(4)),
        rank: index + 1,
        regionalSuitability: 'Represented in dataset',
        seasonalSuitability: profile ? (inSeason ? 'In Season' : 'Off Season') : 'Not available',
        soilCompatibility: profile
          ? soilMatch
            ? `Profile match for ${inputs.soilType} soil.`
            : `Dataset does not include soil texture; the crop profile lists ${profile.soilTypes.join(', ')}.`
          : 'Soil texture is not included in the dataset.',
        waterRequirement: profile?.waterRequirement ?? 'Not reported',
        nutrientRequirement: { n: ranges(0), p: ranges(1), k: ranges(2) },
        reasons,
        riskFactors,
        agronomicTips: profile
          ? [profile.nepalContext.agronomicAdvice]
          : ['The supplied crop dataset does not include cultivation guidance.'],
        estimatedYieldPerRopani: profile?.expectedYieldPerRopani ?? 'Not reported',
        growthDurationDays: profile?.growthDurationDays ?? 0,
      };
    });

    return {
      success: true,
      timestamp: new Date().toISOString(),
      modelVersion: 'v4.1-Nepal-Pooled-GaussianNB-Core30',
      modelType: 'Core 30 Distinct Nepal Crops — Pooled-Region Gaussian Naive Bayes',
      topRecommendations: recommendations,
      evaluatedCandidatesCount: CORE_30_NEPAL_FAMILIES.length,
      inputSummary: inputs,
      inputWarnings, featureSchema: CROP_SCHEMA,
      validationNotice:
        `Core 30 internal evaluation measured ${validation.core30Accuracy}% Top-1 ` +
        `(${validation.core30Correct}/${validation.core30Total}), ${validation.core30Top3Accuracy}% Top-3, ` +
        `and ${validation.core30Top5Accuracy}% Top-5 on a deterministic stratified 80/20 holdout.`,
    };
  }

  const samples = cropSamples.filter(s => s.region === inputs.region);
  const candidates = rankCrops(getFullGaussianModel(), inputFeatures, inputs.region).slice(0, 5);

  const recommendations: CropRecommendationItem[] = candidates.map(
    ({ label, score }, index) => {
      const profile = findProfile(label);
      const seasons = cropSeasons(getCropFamily(label), inputs, profile?.primarySeasons ?? []);
      const inSeason = seasons.includes(inputs.season);
      const context = calendarContext(getCropFamily(label), inputs);
      const soilMatch = profile?.soilTypes.includes(inputs.soilType);
      const reasons = [
        `Regional crop ranking score ${Math.round(score * 100)}%. This score does not predict yield.`,
      ];
      if (context) reasons.push(context);
      if (profile && inSeason) {
        reasons.push(`The current season (${inputs.season}) matches the crop's recommended season.`);
      }
      const riskFactors = profile
        ? profile.nepalContext.criticalRisks.map((risk) => `Agronomic alert: ${risk}`)
        : [];
      if (getCropFamily(label) === 'clive') {
        riskFactors.push('The source name Clive is unresolved. Confirm the crop identity before using this result.');
      }
      if (profile && !inSeason) {
        riskFactors.unshift(
          `Season is separate from the model score. Typical seasons for these conditions include ${seasons.join(', ')}.`,
        );
      }
      const matchingSamples = samples.filter((sample) => sample.label === label);
      const ranges = (feature: number) => {
        const values = matchingSamples.map((sample) => sample.features[feature]);
        return values.length ? `${Math.min(...values)} - ${Math.max(...values)}` : 'Not reported';
      };

      return {
        cropName: label,
        nepaliName: profile?.nepaliName ?? label,
        suitabilityScore: Math.round(score * 100),
        neighborAgreement: Number(score.toFixed(4)),
        rank: index + 1,
        regionalSuitability: 'Represented in dataset',
        seasonalSuitability: profile
          ? inSeason
            ? 'In Season'
            : 'Off Season'
          : 'Not available',
        soilCompatibility: profile
          ? soilMatch
            ? `Profile match for ${inputs.soilType} soil.`
            : `Dataset does not include soil texture; the crop profile lists ${profile.soilTypes.join(', ')}.`
          : 'Soil texture is not included in the dataset.',
        waterRequirement: profile?.waterRequirement ?? 'Not reported',
        nutrientRequirement: { n: ranges(0), p: ranges(1), k: ranges(2) },
        reasons,
        riskFactors,
        agronomicTips: profile
          ? [profile.nepalContext.agronomicAdvice]
          : ['The supplied crop dataset does not include cultivation guidance.'],
        estimatedYieldPerRopani: profile?.expectedYieldPerRopani ?? 'Not reported',
        growthDurationDays: profile?.growthDurationDays ?? 0,
      };
    },
  );

  return {
    success: true,
    timestamp: new Date().toISOString(),
    modelVersion: MODEL_VERSION,
    modelType: 'Regional Naive Bayes with adaptive feature distributions',
    topRecommendations: recommendations,
    evaluatedCandidatesCount: cropLabels.length,
    inputSummary: inputs,
    inputWarnings, featureSchema: CROP_SCHEMA,
    validationNotice:
      `Internal evaluation on ${cropLabels.length} labels measured ${validation.accuracy}% Top-1 ` +
      `(${validation.correct}/${validation.total}) and ${validation.top5Accuracy}% Top-5. ` +
      `The separate ${validation.familyCount}-group evaluation measured ${validation.groupedTop5Accuracy}% Top-5. ` +
      `The Core 30 subset measured ${validation.core30Accuracy}% Top-1. These are separate tasks.`,
  };
}
