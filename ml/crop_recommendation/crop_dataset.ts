import fs from 'node:fs';
import path from 'node:path';
import { parseCsvLine } from '../csv_dataset';
import { CROP_FEATURES, category, cropVector, regions, type CropValues } from '../../frontend/src/data/crop_contract';
import type { SoilAndClimateInputs } from '../../frontend/src/types';

export const sourceFile = path.resolve(import.meta.dirname, '../../datasets/Nepal_Crop_Recommendation_Regional.csv');

export function canonicalCrop(raw: string) {
  return raw.trim().replace(/\s+/g, ' ').replace(/\s*\(/g, ' (')
    .replace(/^Brocauli$/, 'Broccoli').replace(/^Red Cabbbage$/, 'Red Cabbage')
    .replace(/^Raddish\b/, 'Radish').replace(/^Cow pea\b/, 'Cowpea')
    .replace(/^Soyabean\b/, 'Soybean').replace(/^Brd Leaf Mustard$/, 'Broad Leaf Mustard')
    .replace(/^Cauli\b/, 'Cauliflower');
}

// Use explicit groups. Preserve separate variety labels for the full classifier.
export function getCropFamily(raw: string) {
  const base = canonicalCrop(raw).replace(/\([^)]*\)/g, '').trim().toLowerCase();
  const aliases: Record<string, string> = {
    'tomato big':'tomato', 'tomato small':'tomato', 'potato red':'potato', 'potato white':'potato',
    'onion green':'onion', 'chilli dry':'chilli', 'chilli green':'chilli',
    'garlic dry nepali':'garlic', 'garlic green':'garlic', 'red cabbage':'cabbage',
    'cauliflower local':'cauliflower', 'cauliflower terai':'cauliflower',
    'brinjal long':'brinjal', 'brinjal round':'brinjal',
    'radish white':'radish', 'radish red':'radish',
    'clive green':'clive', 'clive dry':'clive',
  };
  return Object.hasOwn(aliases, base) ? aliases[base] : base;
}

export function profileKey(label: string) {
  const name = canonicalCrop(label).toLowerCase();
  // Profiles for dry onions/garlic and fresh chillies are product-specific.
  if (['onion green','garlic green','chilli dry'].includes(name)) return undefined;
  return getCropFamily(label);
}

export interface CropRow {
  sourceRow: number;
  rawLabel: string;
  label: string;
  region: SoilAndClimateInputs['region'];
  features: number[];
}

export function parseCropCsv(text: string) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const header = parseCsvLine(lines.shift() ?? '', true).map(s=>s.trim());
  const required = [...CROP_FEATURES.map(f=>f.column),'region','label'];
  if (header.length !== required.length || required.some(name=>!header.includes(name))) {
    throw new Error('Unexpected crop columns. Expected ' + required.join(', '));
  }
  const seen = new Map<string,CropRow>();
  const aliases = new Map<string,string>();
  const duplicates: Array<{sourceRow:number; originalRow:number}> = [];
  for (const [index,line] of lines.entries()) {
    if (!line.trim()) continue;
    const sourceRow = index + 2;
    try {
      const cells = parseCsvLine(line, true);
      if (cells.length !== header.length) throw new Error('Unexpected field count.');
      const value = (name:string) => cells[header.indexOf(name)].trim();
      const region = category(value('region'), regions, 'region');
      const rawLabel = value('label');
      const label = canonicalCrop(rawLabel);
      if (!label || !/[a-z]/i.test(label)) throw new Error('Missing crop label.');
      const other = aliases.get(label);
      if (other && other !== rawLabel) throw new Error('Review colliding labels ' + other + ' and ' + rawLabel);
      aliases.set(label, rawLabel);
      const values = {} as CropValues;
      for (const {key,column} of CROP_FEATURES) {
        const raw = value(column);
        if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) {
          throw new Error('Missing or invalid ' + column);
        }
        values[key] = Number(raw);
      }
      const features = cropVector(values);
      const id = JSON.stringify([region,...features]);
      const prior = seen.get(id);
      if (prior) {
        if (prior.label !== label) throw new Error('Conflicting label with row ' + prior.sourceRow);
        duplicates.push({sourceRow,originalRow:prior.sourceRow});
        continue;
      }
      seen.set(id, {sourceRow,rawLabel,label,region,features});
    } catch (error) {
      throw new Error('Crop CSV row ' + sourceRow + ' — ' + (error instanceof Error ? error.message : String(error)));
    }
  }
  if (!seen.size) throw new Error('Empty crop dataset.');
  return { samples:[...seen.values()], duplicates };
}

export function loadCropData() {
  return parseCropCsv(fs.readFileSync(sourceFile,'utf8'));
}

export function featureRanges(samples: CropRow[]) {
  return CROP_FEATURES.map(({key},i) => {
    let min = Infinity, max = -Infinity;
    for (const row of samples) {
      min = Math.min(min,row.features[i]);
      max = Math.max(max,row.features[i]);
    }
    return {key,min,max};
  });
}

export function supportWarnings(input: SoilAndClimateInputs, samples: CropRow[]) {
  const local = samples.filter(row=>row.region===input.region);
  if (!local.length) throw new Error('No crop records for the selected region.');
  return featureRanges(local).filter(({key,min,max}) => input[key] < min || input[key] > max)
    .map(({key,min,max}) => `${key} (${input[key]}) lies outside the observed ${input.region} range of ${min}–${max}.`);
}

// Retain the existing Core 30 membership. Clive is an unresolved source term.
export const CORE_30_NEPAL_FAMILIES: readonly string[] = [
  'rice', 'apple', 'maize', 'wheat', 'potato', 'tomato', 'banana', 'ginger',
  'sweet orange', 'buckwheat', 'chickpea', 'water melon', 'papaya', 'mango',
  'clive', 'barley', 'pineapple', 'soybean', 'mint', 'sweet potato',
  'green peas', 'jute', 'lime', 'sugarcane', 'pomegranate', 'horse gram',
  'pear', 'pigeon pea', 'black gram', 'finger millet',
];
export const CORE_30_SET = new Set<string>(CORE_30_NEPAL_FAMILIES);

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// Preserve the existing deterministic stratification and share the assignment
// with offline data checks. No model is constructed here.
export function stratify<T extends {region:string;label:string}>(samples: T[], labelFn: (s:T)=>string) {
  const grouped = new Map<string, T[]>();
  for (const sample of samples) {
    const key = `${sample.region}\u0000${labelFn(sample)}`;
    const group = grouped.get(key) ?? [];
    group.push(sample);
    grouped.set(key, group);
  }

  const train: T[] = [];
  const test: T[] = [];
  let shuffleSeed = 94013;
  for (const group of grouped.values()) {
    const shuffled = [...group];
    const random = seededRandom(shuffleSeed++);
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const testCount = group.length > 1 ? Math.max(1, Math.floor(group.length * 0.2)) : 0;
    for (let i = 0; i < shuffled.length; i++) {
      if (i < testCount) test.push(shuffled[i]);
      else train.push(shuffled[i]);
    }
  }

  return {train,test};
}
