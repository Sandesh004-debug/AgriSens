import { CommodityPricePoint } from '../../frontend/src/types';

export interface CommodityRecord {
  id: string;
  name: string;
  nepaliName: string;
  unit: string;
  kalimatiQueryNames: string[];
  historicalSeries: CommodityPricePoint[];
  storageSpecs: {
    maxDays: number;
    conditions: string;
    spoilageRisk: 'Low' | 'Moderate' | 'High';
    canStore: boolean;
  };
}

export const SEED_COMMODITIES: CommodityRecord[] = [
  {
    id: 'tomato-big',
    name: 'Tomato Big (Nepali)',
    nepaliName: 'गोलभेंडा ठूलो (नेपाली)',
    unit: 'KG',
    kalimatiQueryNames: ['Tomato Big(Nepali)', 'Tomato Big (Nepali)', 'Tomato Big'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 6,
      conditions: 'Store at 12-15°C in ventilated crates. Do not refrigerate below 10°C.',
      spoilageRisk: 'High',
      canStore: false,
    },
  },
  {
    id: 'potato-red',
    name: 'Potato Red',
    nepaliName: 'आलु रातो (Potato Red)',
    unit: 'KG',
    kalimatiQueryNames: ['Potato Red', 'Potato Red (Indian)', 'Potato Red(Local)'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 75,
      conditions: 'Diffuse light rustic store, well-ventilated, 10-15°C. Avoid direct sun.',
      spoilageRisk: 'Low',
      canStore: true,
    },
  },
  {
    id: 'potato-white',
    name: 'Potato White',
    nepaliName: 'आलु सेतो (Potato White)',
    unit: 'KG',
    kalimatiQueryNames: ['Potato White', 'Potato White (Local)'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 75,
      conditions: 'Cool, shaded dry room. Cure skin for 10 days before bulk storage.',
      spoilageRisk: 'Low',
      canStore: true,
    },
  },
  {
    id: 'onion-dry',
    name: 'Onion Dry (Indian/Local)',
    nepaliName: 'प्याज सुकेको (Onion Dry)',
    unit: 'KG',
    kalimatiQueryNames: ['Onion Dry (Indian)', 'Onion Dry', 'Onion Dry Indian'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 60,
      conditions: 'Hang in nets or spread thinly on wooden racks with good airflow.',
      spoilageRisk: 'Moderate',
      canStore: true,
    },
  },
  {
    id: 'cauliflower',
    name: 'Cauliflower Local',
    nepaliName: 'काउली स्थानीय (Cauliflower)',
    unit: 'KG',
    kalimatiQueryNames: ['Cauliflower Local', 'Cauliflower', 'Cauliflower Terai'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 5,
      conditions: 'Highly perishable. Shaded, cool storage; market within 48 hours.',
      spoilageRisk: 'High',
      canStore: false,
    },
  },
  {
    id: 'cabbage',
    name: 'Cabbage (Local)',
    nepaliName: 'बन्दा गोभी स्थानीय (Cabbage)',
    unit: 'KG',
    kalimatiQueryNames: ['Cabbage(Local)', 'Cabbage Local', 'Cabbage'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 18,
      conditions: 'Leave outer guard leaves intact. Keep in shaded room with cross-ventilation.',
      spoilageRisk: 'Moderate',
      canStore: true,
    },
  },
  {
    id: 'carrot',
    name: 'Carrot (Local)',
    nepaliName: 'गाजर स्थानीय (Carrot)',
    unit: 'KG',
    kalimatiQueryNames: ['Carrot(Local)', 'Carrot Local', 'Carrot'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 21,
      conditions: 'Remove green tops to prevent moisture loss. Store in cool, moist sand.',
      spoilageRisk: 'Moderate',
      canStore: true,
    },
  },
  {
    id: 'ginger',
    name: 'Ginger',
    nepaliName: 'अदुवा (Ginger)',
    unit: 'KG',
    kalimatiQueryNames: ['Ginger', 'Ginger Fresh'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 90,
      conditions: 'Underground pit or sand-layer storage. Keeps rhizomes firm and fresh.',
      spoilageRisk: 'Low',
      canStore: true,
    },
  },
  {
    id: 'garlic-dry',
    name: 'Garlic Dry (Nepali)',
    nepaliName: 'लसुन सुकेको नेपाली (Garlic Dry)',
    unit: 'KG',
    kalimatiQueryNames: ['Garlic Dry Nepali', 'Garlic Dry Chinese', 'Garlic Dry'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 140,
      conditions: 'Braid into ropes and suspend from rafters in airy dark room.',
      spoilageRisk: 'Low',
      canStore: true,
    },
  },
  {
    id: 'chilli-green',
    name: 'Chilli Green (Long)',
    nepaliName: 'हरियो खुर्सानी (Chilli Green)',
    unit: 'KG',
    kalimatiQueryNames: ['Chilli Green(Long)', 'Chilli Green (Long)', 'Chilli Green(Bullet)'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 7,
      conditions: 'Remove rotten chillies; keep in perforated crates in cool shade.',
      spoilageRisk: 'High',
      canStore: false,
    },
  },
  {
    id: 'apple',
    name: 'Apple (Mustang / Jumla)',
    nepaliName: 'स्याउ मुस्ताङ / जुम्ला (Apple)',
    unit: 'KG',
    kalimatiQueryNames: ['Apple(Mustang)', 'Apple(Jumla)', 'Apple(Fuji)'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 45,
      conditions: 'Store in zero-energy cool chamber (ZECC) or cellar store at 2-6°C.',
      spoilageRisk: 'Moderate',
      canStore: true,
    },
  },
  {
    id: 'banana',
    name: 'Banana (Nepali / Malbhog)',
    nepaliName: 'केरा मालभोग (Banana)',
    unit: 'Doz',
    kalimatiQueryNames: ['Banana(Nepali)', 'Banana(Malbhog)', 'Banana'],
    historicalSeries: [],
    storageSpecs: {
      maxDays: 6,
      conditions: 'Keep hung in shade. High sensitivity to ethylene gas and crushing.',
      spoilageRisk: 'High',
      canStore: false,
    },
  },
];
