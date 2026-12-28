import fs from 'node:fs';
import path from 'node:path';
import type {
  FarmerCrop,
  FarmerFarm,
  FarmerNotification,
  FarmerPriceAlert,
  FarmDiaryEntry,
  FarmingTask,
  SavedPrediction,
} from '../../frontend/src/types';

export interface FarmerWorkspaceStore {
  farms: FarmerFarm[];
  crops: FarmerCrop[];
  diary: FarmDiaryEntry[];
  predictions: SavedPrediction[];
  tasks: FarmingTask[];
  notifications: FarmerNotification[];
  priceAlerts: FarmerPriceAlert[];
}

const storePath = path.resolve(process.cwd(), 'backend', 'data', 'farmer_workspace.json');
const emptyStore = (): FarmerWorkspaceStore => ({
  farms: [],
  crops: [],
  diary: [],
  predictions: [],
  tasks: [],
  notifications: [],
  priceAlerts: [],
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function hasOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isFarmerFarm(value: unknown): value is FarmerFarm {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' &&
    typeof value.farmerId === 'string' &&
    typeof value.name === 'string' &&
    typeof value.location === 'string' &&
    typeof value.province === 'string' &&
    typeof value.district === 'string' &&
    typeof value.municipality === 'string' &&
    (value.region === 'Terai' || value.region === 'Hills' || value.region === 'Mountains') &&
    typeof value.landArea === 'number' && Number.isFinite(value.landArea) &&
    (value.landAreaUnit === 'Ropani' || value.landAreaUnit === 'Bigha' || value.landAreaUnit === 'Hectare') &&
    hasOptionalString(value.soilType) &&
    hasOptionalString(value.soilNotes) &&
    (value.latitude === undefined || (typeof value.latitude === 'number' && Number.isFinite(value.latitude))) &&
    (value.longitude === undefined || (typeof value.longitude === 'number' && Number.isFinite(value.longitude))) &&
    Array.isArray(value.primaryCrops) && value.primaryCrops.every((crop) => typeof crop === 'string') &&
    hasOptionalString(value.iotDeviceId) &&
    typeof value.isPrimary === 'boolean' &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string';
}

function isFarmerCrop(value: unknown): value is FarmerCrop {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' &&
    typeof value.farmerId === 'string' &&
    typeof value.farmId === 'string' &&
    typeof value.name === 'string' &&
    hasOptionalString(value.variety) &&
    typeof value.plantingDate === 'string' &&
    hasOptionalString(value.expectedHarvestDate) &&
    typeof value.landArea === 'number' && Number.isFinite(value.landArea) &&
    ['planned', 'growing', 'harvested', 'cancelled'].includes(String(value.status)) &&
    hasOptionalString(value.notes) &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string';
}

function isDiaryEntry(value: unknown): value is FarmDiaryEntry {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' &&
    typeof value.farmerId === 'string' &&
    typeof value.date === 'string' &&
    typeof value.activityType === 'string' &&
    typeof value.cropName === 'string' &&
    typeof value.plotName === 'string' &&
    (value.costNpr === undefined || (typeof value.costNpr === 'number' && Number.isFinite(value.costNpr))) &&
    (value.laborCount === undefined || (typeof value.laborCount === 'number' && Number.isFinite(value.laborCount))) &&
    typeof value.notes === 'string' &&
    typeof value.createdAt === 'string';
}

function isSavedPrediction(value: unknown): value is SavedPrediction {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' &&
    typeof value.farmerId === 'string' &&
    (value.type === 'crop_plan' || value.type === 'market_forecast') &&
    typeof value.title === 'string' &&
    typeof value.date === 'string' &&
    typeof value.district === 'string' &&
    typeof value.summary === 'string' &&
    isRecord(value.details) &&
    typeof value.createdAt === 'string';
}

function isFarmingTask(value: unknown): value is FarmingTask {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' &&
    typeof value.farmerId === 'string' &&
    hasOptionalString(value.farmId) &&
    typeof value.title === 'string' &&
    ['Planting', 'Irrigation', 'Fertilizer', 'Harvest', 'Other'].includes(String(value.category)) &&
    typeof value.dueDate === 'string' &&
    hasOptionalString(value.notes) &&
    typeof value.completed === 'boolean' &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string';
}

function isFarmerNotification(value: unknown): value is FarmerNotification {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' &&
    typeof value.farmerId === 'string' &&
    ['Weather', 'Market', 'Crop', 'Sensor', 'System'].includes(String(value.category)) &&
    typeof value.title === 'string' &&
    typeof value.message === 'string' &&
    typeof value.createdAt === 'string' &&
    hasOptionalString(value.readAt) &&
    (value.emailStatus === undefined || ['sent', 'failed', 'not_configured'].includes(String(value.emailStatus)));
}

function isFarmerPriceAlert(value: unknown): value is FarmerPriceAlert {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' &&
    typeof value.farmerId === 'string' &&
    typeof value.commodityId === 'string' &&
    typeof value.commodityName === 'string' &&
    typeof value.commodityNepaliName === 'string' &&
    typeof value.unit === 'string' &&
    typeof value.targetPrice === 'number' && Number.isFinite(value.targetPrice) &&
    ['rises_above', 'drops_below', 'selling_window'].includes(String(value.condition)) &&
    typeof value.active === 'boolean' &&
    (value.lastConditionMet === undefined || typeof value.lastConditionMet === 'boolean') &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string';
}

function isWorkspaceStore(value: unknown): value is FarmerWorkspaceStore {
  if (!isRecord(value)) return false;
  return Array.isArray(value.farms) && value.farms.every(isFarmerFarm) &&
    Array.isArray(value.crops) && value.crops.every(isFarmerCrop) &&
    Array.isArray(value.diary) && value.diary.every(isDiaryEntry) &&
    Array.isArray(value.predictions) && value.predictions.every(isSavedPrediction) &&
    Array.isArray(value.tasks) && value.tasks.every(isFarmingTask) &&
    Array.isArray(value.notifications) && value.notifications.every(isFarmerNotification) &&
    Array.isArray(value.priceAlerts) && value.priceAlerts.every(isFarmerPriceAlert);
}

export function loadFarmerWorkspaceStore(): FarmerWorkspaceStore {
  if (!fs.existsSync(storePath)) return emptyStore();
  const parsed: unknown = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  const normalized = isRecord(parsed) && parsed.priceAlerts === undefined
    ? { ...parsed, priceAlerts: [] }
    : parsed;
  if (!isWorkspaceStore(normalized)) {
    throw new Error(`Farmer workspace store has an invalid format: ${storePath}`);
  }
  return normalized;
}

export function saveFarmerWorkspaceStore(store: FarmerWorkspaceStore): void {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  const temporaryPath = `${storePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(temporaryPath, storePath);
}
