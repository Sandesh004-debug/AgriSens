import type { SoilAndClimateInputs } from '../types';

// The order here defines the CSV reader, numeric model vector and request checks.
// Bounds are the application's accepted inputs, not the observed training ranges.
export const CROP_SCHEMA = 'agrisense-crop-v1';
export const CROP_FEATURES = [
  { key: 'nitrogen', column: 'N', min: 0, max: 250 },
  { key: 'phosphorus', column: 'P', min: 0, max: 200 },
  { key: 'potassium', column: 'K', min: 0, max: 250 },
  { key: 'temperature', column: 'temperature', min: 0, max: 48 },
  { key: 'humidity', column: 'humidity', min: 10, max: 100 },
  { key: 'ph', column: 'ph', min: 3.5, max: 9.5 },
  { key: 'rainfall', column: 'rainfall', min: 0, max: 600 },
] as const;
export type FeatureKey = typeof CROP_FEATURES[number]['key'];
export type CropValues = Pick<SoilAndClimateInputs, FeatureKey>;
export const cropBounds = Object.fromEntries(CROP_FEATURES.map(f => [f.key, f])) as
  Record<FeatureKey, typeof CROP_FEATURES[number]>;
export const regions = ['Terai', 'Hills', 'Mountains'] as const;
export const soilTypes = ['Alluvial','Sandy Loam','Clayey Loam','Red Soil','Black Soil','Silty'] as const;
const seasons = ['Kharif (Monsoon/Summer)', 'Rabi (Winter)', 'Zaid (Spring/Pre-Monsoon)'] as const;
const irrigationTypes = ['Full Irrigation', 'Partial / Rainfed', 'Rainfed Only'] as const;
const modes = ['core30','all102'] as const;

export function category<T extends string>(value: unknown, choices: readonly T[], name: string): T {
  if (typeof value !== 'string' || !choices.includes(value as T)) throw new Error('Unsupported ' + name + '.');
  return value as T;
}

export function numericFeature(key: FeatureKey, value: unknown): number {
  const { min, max } = cropBounds[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Enter a numeric ${key} value from ${min} to ${max}.`);
  }
  return value;
}

export function cropVector(input: CropValues): number[] {
  return CROP_FEATURES.map(({ key }) => numericFeature(key, input[key]));
}

// Explicitly project supported fields. Extra context never becomes a model feature.
export function parseCropRequest(value: unknown): SoilAndClimateInputs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Provide crop input fields.');
  const body = value as Record<string, unknown>;
  const features = Object.fromEntries(CROP_FEATURES.map(({key}) => [key, numericFeature(key,body[key])])) as CropValues;
  const context: Pick<SoilAndClimateInputs, 'district' | 'altitudeMeters'> = {};
  if (body.district !== undefined) {
    if (typeof body.district !== 'string' || body.district.length > 100) throw new Error('Invalid district.');
    if (body.district.trim()) context.district = body.district.trim();
  }
  if (body.altitudeMeters !== undefined) {
    if (typeof body.altitudeMeters !== 'number' || !Number.isFinite(body.altitudeMeters)) throw new Error('Invalid altitude.');
    context.altitudeMeters = body.altitudeMeters;
  }
  return { ...features, ...context, region: category(body.region, regions, 'region'),
    soilType: category(body.soilType, soilTypes, 'soil type'),
    season: category(body.season, seasons, 'season'),
    irrigation: category(body.irrigation, irrigationTypes, 'irrigation'),
    mode: body.mode === undefined ? 'all102' : category(body.mode, modes, 'crop mode') };
}

// A current weather observation is a proxy. A seven-day forecast is display only.
export function cropWeather(temperature: unknown, humidity: unknown, next7DaysMm: unknown) {
  return { temperature: numericFeature('temperature',temperature), humidity: numericFeature('humidity',humidity),
    rain7dMm: typeof next7DaysMm === 'number' && Number.isFinite(next7DaysMm) && next7DaysMm >= 0 ? next7DaysMm : null };
}
