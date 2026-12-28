import { getCropVisual } from './crop_assets';
import { NEPAL_LOCATIONS } from './nepal_locations';
import type { Language } from './translations';

const REGION_LABELS_NP: Record<string, string> = {
  Terai: 'तराई',
  Hills: 'पहाड',
  Mountains: 'हिमाल',
};

const SOIL_LABELS_NP: Record<string, string> = {
  Alluvial: 'जलोढ माटो',
  'Red Soil': 'रातो माटो',
  'Clayey Loam': 'चिम्ट्याइलो दोमट माटो',
  'Sandy Loam': 'बलौटे दोमट माटो',
  Silty: 'पाँगो माटो',
};

export function localizeDistrictName(name: string, lang: Language): string {
  if (lang === 'en') return name;

  const location = NEPAL_LOCATIONS.find(
    (item) => item.name === name || item.district === name || item.id === name,
  );
  if (!location) return name;
  return name === location.name ? location.nepaliName : location.nepaliDistrict;
}

export function localizeRegion(region: string, lang: Language): string {
  return lang === 'ne' ? REGION_LABELS_NP[region] ?? region : region;
}

export function localizeSoil(soil: string, lang: Language): string {
  return lang === 'ne' ? SOIL_LABELS_NP[soil] ?? soil : soil;
}

export function localizeCropName(name: string, lang: Language): string {
  if (lang === 'en') return name;

  const localizedName = getCropVisual(name).nepaliName;
  return localizedName === 'कृषि बाली' ? name : localizedName;
}
