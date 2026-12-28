import { fileURLToPath } from 'node:url';
import { IoTStore, IoTError } from './services/iot_store';
import { createIoT } from './services/iot_routes';
import dotenv from 'dotenv';
import express, { Request, RequestHandler, Response } from 'express';
import { createHmac, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { OAuth2Client } from 'google-auth-library';
import nodemailer from 'nodemailer';
import {
  INITIAL_IOT_NODES,
  INITIAL_USERS,
} from '../frontend/src/data/mock_iot_auth';
import { NEPAL_LOCATIONS } from '../frontend/src/data/nepal_locations';
import { normalizeLanguage } from '../frontend/src/data/language';
import { parseCropRequest } from '../frontend/src/data/crop_contract';
import { recommendCrops } from '../ml/crop_recommendation/crop_recommender';
import { retailOverview } from './services/retail_prices';
import { marketService } from './services/market_service';
import { EVALUATION_BENCHMARK_DATA } from '../frontend/src/services/model_evaluator';
import { getAgroWeatherForecast } from '../frontend/src/services/weather_service';
import {
  AppUser,
  FarmerRecord,
  FarmDiaryEntry,
  FarmerCrop,
  FarmerFarm,
  FarmerNotification,
  FarmerPriceAlert,
  FarmerPriceAlertCondition,
  FarmingTask,
  SavedPrediction,
  TAMSurveyResponse,
  TAMAggregateMetrics,
} from '../frontend/src/types';
import { loadFarmerWorkspaceStore, saveFarmerWorkspaceStore } from './services/farmer_workspace_store';
import { isMarketObservationFresh, isPriceAlertConditionMet } from './services/price_alerts';

dotenv.config();

interface RegisteredFarmerAccount {
  user: AppUser;
  farmer: FarmerRecord;
  salt: string;
  passwordHash: string;
}

const registeredAccountsPath = path.resolve(process.cwd(), 'backend', 'data', 'farmer_accounts.json');
const adminManagedFarmersPath = path.resolve(process.cwd(), 'backend', 'data', 'admin_farmers.json');
const tamSurveyPath = path.resolve(process.cwd(), 'backend', 'data', 'tam_responses.json');

function isRegisteredFarmerAccount(value: unknown): value is RegisteredFarmerAccount {
  if (!value || typeof value !== 'object' || !('user' in value) || !('farmer' in value) || !('salt' in value) || !('passwordHash' in value)) {
    return false;
  }
  const { user, farmer, salt, passwordHash } = value;
  return Boolean(
    user &&
      typeof user === 'object' &&
      'id' in user &&
      typeof user.id === 'string' &&
      'name' in user &&
      typeof user.name === 'string' &&
      'email' in user &&
      typeof user.email === 'string' &&
      'role' in user &&
      user.role === 'farmer' &&
      farmer &&
      typeof farmer === 'object' &&
      'id' in farmer &&
      typeof farmer.id === 'string' &&
      'farmerId' in farmer &&
      typeof farmer.farmerId === 'string' &&
      'name' in farmer &&
      typeof farmer.name === 'string' &&
      'email' in farmer &&
      typeof farmer.email === 'string' &&
      'phone' in farmer &&
      typeof farmer.phone === 'string' &&
      'district' in farmer &&
      typeof farmer.district === 'string' &&
      'region' in farmer &&
      (farmer.region === 'Terai' || farmer.region === 'Hills' || farmer.region === 'Mountains') &&
      'farmName' in farmer &&
      typeof farmer.farmName === 'string' &&
      'landAreaRopani' in farmer &&
      typeof farmer.landAreaRopani === 'number' &&
      'primaryCrops' in farmer &&
      Array.isArray(farmer.primaryCrops) &&
      farmer.primaryCrops.every((crop) => typeof crop === 'string') &&
      'status' in farmer &&
      (farmer.status === 'active' || farmer.status === 'inactive') &&
      'registeredDate' in farmer &&
      typeof farmer.registeredDate === 'string' &&
      typeof salt === 'string' &&
      /^[a-f0-9]{32}$/i.test(salt) &&
      typeof passwordHash === 'string' &&
      /^[a-f0-9]{128}$/i.test(passwordHash),
  );
}

function loadRegisteredAccounts(): RegisteredFarmerAccount[] {
  if (!fs.existsSync(registeredAccountsPath)) return [];
  const parsed: unknown = JSON.parse(fs.readFileSync(registeredAccountsPath, 'utf8'));
  if (!Array.isArray(parsed) || !parsed.every(isRegisteredFarmerAccount)) {
    throw new Error(`Registered farmer account store has an invalid format: ${registeredAccountsPath}`);
  }
  return parsed;
}

function saveRegisteredAccounts(accounts: RegisteredFarmerAccount[]) {
  fs.mkdirSync(path.dirname(registeredAccountsPath), { recursive: true });
  const temporaryPath = `${registeredAccountsPath}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(accounts, null, 2), 'utf8');
  fs.renameSync(temporaryPath, registeredAccountsPath);
}

function isFarmerRecord(value: unknown): value is FarmerRecord {
  if (!value || typeof value !== 'object') return false;
  const farmer = value as Partial<FarmerRecord>;
  return typeof farmer.id === 'string' &&
    typeof farmer.farmerId === 'string' &&
    typeof farmer.name === 'string' &&
    typeof farmer.email === 'string' &&
    typeof farmer.phone === 'string' &&
    typeof farmer.district === 'string' &&
    (farmer.region === 'Terai' || farmer.region === 'Hills' || farmer.region === 'Mountains') &&
    typeof farmer.farmName === 'string' &&
    typeof farmer.landAreaRopani === 'number' &&
    Array.isArray(farmer.primaryCrops) &&
    farmer.primaryCrops.every((crop) => typeof crop === 'string') &&
    (farmer.status === 'active' || farmer.status === 'inactive') &&
    typeof farmer.registeredDate === 'string';
}

function loadAdminManagedFarmers(): FarmerRecord[] {
  if (!fs.existsSync(adminManagedFarmersPath)) return [];
  const parsed: unknown = JSON.parse(fs.readFileSync(adminManagedFarmersPath, 'utf8'));
  if (!Array.isArray(parsed) || !parsed.every(isFarmerRecord)) {
    throw new Error(`Admin farmer store has an invalid format: ${adminManagedFarmersPath}`);
  }
  return parsed;
}

function saveAdminManagedFarmers(farmers: FarmerRecord[]) {
  fs.mkdirSync(path.dirname(adminManagedFarmersPath), { recursive: true });
  const temporaryPath = `${adminManagedFarmersPath}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(farmers, null, 2), 'utf8');
  fs.renameSync(temporaryPath, adminManagedFarmersPath);
}

function isTAMSurveyResponse(value: unknown): value is TAMSurveyResponse {
  if (!value || typeof value !== 'object') return false;
  const response = value as Partial<TAMSurveyResponse>;
  const validRoles = ['Smallholder Farmer', 'Commercial Grower', 'Agricultural Officer', 'Agronomy Student'];
  return Boolean(
    typeof response.id === 'string' &&
    typeof response.farmerRole === 'string' &&
    validRoles.includes(response.farmerRole) &&
    typeof response.district === 'string' &&
    typeof response.timestamp === 'string' &&
    response.scores &&
    ['pu', 'peu', 'bi'].every((key) => {
      const score = response.scores?.[key as keyof TAMSurveyResponse['scores']];
      return typeof score === 'number' && Number.isInteger(score) && score >= 1 && score <= 5;
    }),
  );
}

function loadTAMResponses(): TAMSurveyResponse[] {
  if (!fs.existsSync(tamSurveyPath)) return [];
  const parsed: unknown = JSON.parse(fs.readFileSync(tamSurveyPath, 'utf8'));
  if (!Array.isArray(parsed) || !parsed.every(isTAMSurveyResponse)) {
    throw new Error(`TAM response store has an invalid format: ${tamSurveyPath}`);
  }
  return parsed;
}

function saveTAMResponses(responses: TAMSurveyResponse[]) {
  fs.mkdirSync(path.dirname(tamSurveyPath), { recursive: true });
  const temporaryPath = `${tamSurveyPath}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(responses, null, 2), 'utf8');
  fs.renameSync(temporaryPath, tamSurveyPath);
}

let registeredAccounts = loadRegisteredAccounts();
let adminManagedFarmers = loadAdminManagedFarmers();
let tamSurveyStore = loadTAMResponses();
let farmerWorkspace = loadFarmerWorkspaceStore();
const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json());

const AUTH_COOKIE_NAME = 'agrisense_session';
const AUTH_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const authSessions = new Map<string, { user: AppUser; expiresAt: number }>();

function getSessionId(req: Request): string | null {
  const cookie = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${AUTH_COOKIE_NAME}=`));
  return cookie?.slice(AUTH_COOKIE_NAME.length + 1) || null;
}

function getAuthenticatedUser(req: Request): AppUser | null {
  const sessionId = getSessionId(req);
  if (!sessionId) return null;
  const session = authSessions.get(sessionId);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    authSessions.delete(sessionId);
    return null;
  }
  return session.user;
}

function createAuthSession(res: Response, user: AppUser): void {
  const now = Date.now();
  for (const [id, session] of authSessions) {
    if (session.expiresAt <= now) authSessions.delete(id);
  }
  const sessionId = randomBytes(32).toString('hex');
  authSessions.set(sessionId, {
    user,
    expiresAt: now + AUTH_SESSION_TTL_SECONDS * 1000,
  });
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${AUTH_COOKIE_NAME}=${sessionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${AUTH_SESSION_TTL_SECONDS}${secure}`,
  );
  res.setHeader('Cache-Control', 'no-store');
}

function clearAuthSession(req: Request, res: Response): void {
  const sessionId = getSessionId(req);
  if (sessionId) authSessions.delete(sessionId);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  );
}

function revokeAuthSessionsForFarmer(farmerId: string): void {
  for (const [id, session] of authSessions) {
    if (session.user.farmerId === farmerId) authSessions.delete(id);
  }
}

function revokeAuthSessionsForEmail(email: string): void {
  const normalizedEmail = email.toLowerCase();
  for (const [id, session] of authSessions) {
    if (session.user.email.toLowerCase() === normalizedEmail) authSessions.delete(id);
  }
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function requireRole(...roles: AppUser['role'][]): RequestHandler {
  return (req, res, next) => {
    const user = getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ success: false, error: 'Authentication required.' });
    if (!roles.includes(user.role)) {
      return res.status(403).json({ success: false, error: 'You do not have permission to access this resource.' });
    }
    return next();
  };
}

function isFarmerRegion(value: unknown): value is FarmerRecord['region'] {
  return value === 'Terai' || value === 'Hills' || value === 'Mountains';
}

function getAuthorizedFarmerId(req: Request, res: Response, requestedId: string): string | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return null;
  }
  if (user.role === 'admin' || user.role === 'superadmin') return requestedId;
  if (user.role === 'farmer' && user.farmerId && user.farmerId === requestedId) return user.farmerId;
  res.status(403).json({ success: false, error: 'You may only access your own farm records.' });
  return null;
}

function getAuthenticatedFarmerId(req: Request, res: Response): string | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return null;
  }
  if (user.role !== 'farmer' || !user.farmerId) {
    res.status(403).json({ success: false, error: 'A farmer account is required.' });
    return null;
  }
  return user.farmerId;
}

function isValidDate(value: unknown): value is string {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00.000Z`));
}

function isFarmerPriceAlertCondition(value: unknown): value is FarmerPriceAlertCondition {
  return value === 'rises_above' || value === 'drops_below' || value === 'selling_window';
}

function getFarmerOwnedFarm(farmId: string, farmerId: string): FarmerFarm | undefined {
  return farmerWorkspace.farms.find((farm) => farm.id === farmId && farm.farmerId === farmerId);
}

interface PendingPriceAlertEmail {
  notificationId: string;
  alert: FarmerPriceAlert;
  currentPrice: number;
  observationDate: string;
  recipient: AppUser | undefined;
  sellingAdvice?: ReturnType<typeof marketService.getForecast>['sellingAdvice'];
}

function formatNepaliPrice(value: number): string {
  return new Intl.NumberFormat('ne-NP', { maximumFractionDigits: 2 }).format(value);
}

function buildNepaliPriceAlertMessage(
  alert: FarmerPriceAlert,
  currentPrice: number,
  observationDate: string,
  sellingAdvice?: ReturnType<typeof marketService.getForecast>['sellingAdvice'],
): string {
  const price = formatNepaliPrice(currentPrice);
  if (alert.condition === 'selling_window') {
    const window = sellingAdvice?.suggestedSellingWindow;
    return window
      ? `${alert.commodityNepaliName} का लागि बेच्ने अनुकूल समय देखिएको छ। हालको बजार मूल्य रु. ${price} प्रति ${alert.unit} छ। अनुमानित अवधि ${window.startDate} देखि ${window.endDate} सम्म हो।`
      : `${alert.commodityNepaliName} का लागि बेच्ने अनुकूल समय देखिएको छ। हालको बजार मूल्य रु. ${price} प्रति ${alert.unit} छ।`;
  }

  const condition = alert.condition === 'rises_above' ? 'भन्दा माथि' : 'भन्दा तल';
  return `${alert.commodityNepaliName} को बजार मूल्य रु. ${price} प्रति ${alert.unit} पुगेको छ र तपाईंले राख्नुभएको रु. ${formatNepaliPrice(alert.targetPrice)} ${condition} को सीमा पूरा भएको छ। बजार अवलोकन मिति: ${observationDate}।`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

async function sendNepaliPriceAlertEmail(
  recipient: AppUser,
  alert: FarmerPriceAlert,
  currentPrice: number,
  observationDate: string,
  sellingAdvice?: ReturnType<typeof marketService.getForecast>['sellingAdvice'],
): Promise<'sent' | 'not_configured'> {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || '465');
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  if (
    !Number.isInteger(port) || port < 1 || port > 65535 ||
    !isConfiguredSecret(user, 'YOUR_') ||
    !isConfiguredSecret(pass, 'YOUR_') ||
    !isConfiguredSecret(from, 'YOUR_')
  ) {
    return 'not_configured';
  }

  const message = buildNepaliPriceAlertMessage(alert, currentPrice, observationDate, sellingAdvice);
  const text = `नमस्कार ${recipient.name},\n\n${message}\n\nबजार मूल्य निर्णय लिनुअघि आफ्नो स्थानीय बजारमा पुष्टि गर्नुहोस्।\n\nAgriSense नेपाल`;
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  await transporter.sendMail({
    from: `"AgriSense Nepal" <${from}>`,
    to: recipient.email,
    subject: `AgriSense मूल्य सूचना: ${alert.commodityNepaliName}`,
    text,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#292524;line-height:1.7"><h2 style="color:#065f46">AgriSense नेपाल</h2><p>नमस्कार ${escapeHtml(recipient.name)},</p><p>${escapeHtml(message)}</p><p>बजार मूल्य निर्णय लिनुअघि आफ्नो स्थानीय बजारमा पुष्टि गर्नुहोस्।</p><p>AgriSense नेपाल</p></div>`,
  });
  return 'sent';
}

async function checkFarmerPriceAlerts(): Promise<void> {
  if (isCheckingPriceAlerts) return;
  isCheckingPriceAlerts = true;
  try {
    const activeAlerts = farmerWorkspace.priceAlerts.filter((alert) => alert.active);
    if (activeAlerts.length === 0) return;

    const commodityById = new Map(marketService.getCommodityList().map((commodity) => [commodity.id, commodity]));
    const forecastById = new Map<string, ReturnType<typeof marketService.getForecast>>();
    const pendingEmails: PendingPriceAlertEmail[] = [];
    const currentTime = new Date().toISOString();
    let changed = false;

    farmerWorkspace.priceAlerts = farmerWorkspace.priceAlerts.map((alert) => {
      if (!alert.active) return alert;
      const commodity = commodityById.get(alert.commodityId);
      if (!commodity || !isMarketObservationFresh(commodity.latestDate)) return alert;

      let sellingAdvice: ReturnType<typeof marketService.getForecast>['sellingAdvice'] | undefined;
      if (alert.condition === 'selling_window') {
        let forecast = forecastById.get(alert.commodityId);
        if (!forecast) {
          forecast = marketService.getForecast(alert.commodityId);
          forecastById.set(alert.commodityId, forecast);
        }
        sellingAdvice = forecast.sellingAdvice;
      }

      const conditionMet = isPriceAlertConditionMet(
        alert.condition,
        alert.targetPrice,
        commodity.latestPrice,
        sellingAdvice?.state,
      );
      const wasMet = alert.lastConditionMet === true;
      if (alert.lastConditionMet !== conditionMet) {
        changed = true;
        alert = { ...alert, lastConditionMet: conditionMet, updatedAt: currentTime };
      }
      if (conditionMet && !wasMet) {
        const notificationId = randomUUID();
        farmerWorkspace.notifications.unshift({
          id: notificationId,
          farmerId: alert.farmerId,
          category: 'Market',
          title: `मूल्य सूचना: ${alert.commodityNepaliName}`,
          message: buildNepaliPriceAlertMessage(alert, commodity.latestPrice, commodity.latestDate, sellingAdvice),
          createdAt: currentTime,
        });
        pendingEmails.push({
          notificationId,
          alert,
          currentPrice: commodity.latestPrice,
          observationDate: commodity.latestDate,
          recipient: usersStore.find((user) => user.role === 'farmer' && user.farmerId === alert.farmerId),
          sellingAdvice,
        });
        changed = true;
      }
      return alert;
    });

    if (changed) saveFarmerWorkspaceStore(farmerWorkspace);

    for (const pending of pendingEmails) {
      let emailStatus: FarmerNotification['emailStatus'] = 'failed';
      try {
        if (!pending.recipient) {
          throw new Error('Farmer account email is unavailable.');
        }
        emailStatus = await sendNepaliPriceAlertEmail(
          pending.recipient,
          pending.alert,
          pending.currentPrice,
          pending.observationDate,
          pending.sellingAdvice,
        );
      } catch (error: unknown) {
        console.error(
          '[MARKET_ALERTS] Nepali email delivery failed:',
          error instanceof Error ? error.message : 'Unknown error',
        );
      }
      if (emailStatus === 'not_configured') {
        console.error('[MARKET_ALERTS] SMTP is not configured; email delivery was skipped.');
      }
      farmerWorkspace.notifications = farmerWorkspace.notifications.map((notification) =>
        notification.id === pending.notificationId ? { ...notification, emailStatus } : notification,
      );
      saveFarmerWorkspaceStore(farmerWorkspace);
    }
  } finally {
    isCheckingPriceAlerts = false;
  }
}

function schedulePriceAlertCheck(): void {
  void checkFarmerPriceAlerts().catch((error: unknown) => {
    console.error('[MARKET_ALERTS] Price alert check failed:', error instanceof Error ? error.message : 'Unknown error');
  });
}

async function refreshMarketPricesForAlerts(): Promise<void> {
  try {
    const result = await marketService.ingestFromKalimati();
    if (result.success && result.updatedCount > 0) {
      schedulePriceAlertCheck();
    } else if (!result.success) {
      console.warn('[MARKET_ALERTS] Automatic market refresh did not complete:', result.message);
    }
  } catch (error: unknown) {
    console.error('[MARKET_ALERTS] Automatic market refresh failed:', error instanceof Error ? error.message : 'Unknown error');
  }
}

// ==========================================
// 1. Intelligent Crop Recommendation Endpoint
// ==========================================
app.post('/api/crops/recommend', (req: Request, res: Response) => {
  try {
    let validatedInputs;
    try {
      validatedInputs = parseCropRequest(req.body);
    } catch (error) {
      return res.status(400).json({ success: false, error: error instanceof Error ? error.message : 'Invalid crop inputs.' });
    }
    const recommendation = recommendCrops(validatedInputs);
    return res.json(recommendation);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[API /api/crops/recommend] Error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

// ==========================================
// 2. Market Intelligence Endpoints
// ==========================================

// List supported commodities
app.get('/api/market/retail', (_req: Request, res: Response) => {
  try {
    res.json({ quotes: retailOverview() });
  } catch {
    res.status(503).json({ error: 'Monthly WFP retail prices are unavailable.' });
  }
});

app.get('/api/market/commodities', (_req: Request, res: Response) => {
  try {
    const list = marketService.getCommodityList();
    return res.json({ success: true, commodities: list });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// 4-Week Price Forecast & Selling Advice for specific commodity
app.get('/api/market/forecast/:commodityId', (req: Request, res: Response) => {
  try {
    const { commodityId } = req.params;
    const marketName = (req.query.market as string) || 'Nepal historical market dataset';
    const forecast = marketService.getForecast(commodityId, marketName);
    return res.json({ success: true, data: forecast });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.startsWith('Unsupported market commodity:')) {
      return res.status(404).json({ success: false, error: message });
    }
    return res.status(500).json({ success: false, error: message });
  }
});

// Live Ingestion from Kalimati Board
app.post('/api/market/ingest', async (_req: Request, res: Response) => {
  try {
    const result = await marketService.ingestFromKalimati();
    if (result.success && result.updatedCount > 0) schedulePriceAlertCheck();
    return res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, message });
  }
});

// Market status & data freshness
app.get('/api/market/status', (_req: Request, res: Response) => {
  try {
    const status = marketService.getStatus();
    return res.json({ success: true, status });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// Verified official Nepalese data sources & health status
app.get('/api/market/sources', (_req: Request, res: Response) => {
  try {
    const sources = marketService.getSources();
    return res.json({ success: true, sources });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// Side-by-side commodity comparison
app.get('/api/market/compare', (req: Request, res: Response) => {
  try {
    const rawIds = typeof req.query.ids === 'string' ? req.query.ids : '';
    const ids = rawIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const comparisons = marketService.getComparison(ids.length > 0 ? ids : undefined);
    return res.json({ success: true, comparisons });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// Smart market fluctuation, anomaly, and data-quality alerts
app.get('/api/market/alerts', (req: Request, res: Response) => {
  try {
    const basisParam = typeof req.query.basis === 'string' ? req.query.basis : undefined;
    const allowedBasis = new Set(['actual_market_price', 'ai_prediction', 'data_quality']);
    const basis =
      basisParam && allowedBasis.has(basisParam)
        ? (basisParam as 'actual_market_price' | 'ai_prediction' | 'data_quality')
        : undefined;
    const commodityId =
      typeof req.query.commodityId === 'string' && req.query.commodityId.trim()
        ? req.query.commodityId.trim()
        : undefined;
    const parsedLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 50;
    const alerts = marketService.getMarketAlerts({ basis, commodityId, limit });
    return res.json({ success: true, alerts });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// Immutable historical observation audit trail for a commodity
app.get('/api/market/history/:commodityId', (req: Request, res: Response) => {
  try {
    const { commodityId } = req.params;
    const parsedLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 200) : 50;
    const history = marketService.getObservationHistory(commodityId, limit);
    return res.json({ success: true, history });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.startsWith('Unsupported market commodity:')) {
      return res.status(404).json({ success: false, error: message });
    }
    return res.status(500).json({ success: false, error: message });
  }
});

// Prepared AWS Free Plan / zero-budget integration status
app.get('/api/market/aws-status', (_req: Request, res: Response) => {
  try {
    const aws = marketService.getAwsIntegrationStatus();
    return res.json({ success: true, aws });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// ==========================================
// 3. Agro-Weather Forecasting Endpoints
// ==========================================
app.get('/api/weather/forecast', async (req: Request, res: Response) => {
  try {
    const locationId = (req.query.locationId as string) || (req.query.district as string) || 'chitwan';
    const latStr = req.query.lat as string;
    const lonStr = req.query.lon as string;
    const forceRefresh = req.query.refresh === 'true';

    let forecast;
    if (latStr && lonStr && !isNaN(Number(latStr)) && !isNaN(Number(lonStr))) {
      forecast = await getAgroWeatherForecast(Number(latStr), Number(lonStr), forceRefresh);
    } else {
      forecast = await getAgroWeatherForecast(locationId, undefined, forceRefresh);
    }

    return res.json(forecast);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[API /api/weather/forecast] Error:', message);
    return res.status(500).json({ success: false, error: message });
  }
});

app.get('/api/weather/locations', (_req: Request, res: Response) => {
  try {
    return res.json({ success: true, locations: NEPAL_LOCATIONS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// ==========================================
// 4. IoT Soil Telemetry & Sensor Platform Endpoints
// ==========================================

const iot = new IoTStore();
const sensors = createIoT(iot, requireRole('admin', 'superadmin'), () => ({
  users: usersStore, farmers: farmersStore, farms: farmerWorkspace.farms,
}));
app.use('/api', sensors.routes);

// ==========================================
// 6. Super Admin Farmer Management & Authentication
// ==========================================
let farmersStore: FarmerRecord[] = [...registeredAccounts.map((account) => account.farmer), ...adminManagedFarmers];
const userFromFarmerRecord = (farmer: FarmerRecord): AppUser => ({
  id: `user-${farmer.id}`,
  farmerId: farmer.farmerId,
  name: farmer.name,
  email: farmer.email,
  role: 'farmer',
  phone: farmer.phone || undefined,
  assignedDistrict: farmer.district,
  municipality: farmer.municipality,
  region: farmer.region,
  farmName: farmer.farmName,
  createdAt: farmer.registeredDate,
  landAreaRopani: farmer.landAreaRopani,
  primaryCrops: farmer.primaryCrops,
  iotDeviceId: farmer.iotDeviceId,
  preferredLanguage: farmer.preferredLanguage,
});
let usersStore: AppUser[] = [
  ...INITIAL_USERS,
  ...registeredAccounts.map((account) => account.user),
  ...adminManagedFarmers.map(userFromFarmerRecord),
];
let isCheckingPriceAlerts = false;
const registeredCredentials = new Map(
  registeredAccounts.map((account) => [
    account.user.email.toLowerCase(),
    { salt: Buffer.from(account.salt, 'hex'), hash: Buffer.from(account.passwordHash, 'hex') },
  ]),
);

// GET: Retrieve all registered farmers
app.get('/api/admin/farmers', requireRole('admin', 'superadmin'), (_req: Request, res: Response) => {
  return res.json({
    success: true,
    count: farmersStore.length,
    farmers: farmersStore.map(record => {
      const user = usersStore.find(u => u.farmerId === record.farmerId && u.email === record.email);
      const linked = farmerWorkspace.farms.filter(f => f.farmerId === record.farmerId)
        .flatMap(f => sensors.linkFor(f, user ?? null)?.deviceId ?? []);
      return linked.length ? { ...record, iotDeviceId: linked.join(', ') } : record;
    }),
  });
});

// POST: Super Admin adds a new farmer
app.post('/api/admin/farmers', requireRole('admin', 'superadmin'), (req: Request, res: Response) => {
  try {
    const { name, email, phone, district, municipality, region, farmName, landAreaRopani, primaryCrops, iotDeviceId, preferredLanguage, notes } = req.body;
    if (iotDeviceId && !INITIAL_IOT_NODES.some(node => node.deviceId === iotDeviceId)) {
      return res.status(400).json({ success: false, error: 'Link registered sensors to a farm in IoT & Soil Monitoring.' });
    }
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
    const cleanDistrict = typeof district === 'string' ? district.trim() : '';
    const cleanMunicipality = typeof municipality === 'string' ? municipality.trim() : '';
    const cleanFarmName = typeof farmName === 'string' ? farmName.trim() : '';
    const cleanRegion = region;
    const cleanLandArea = Number(landAreaRopani);
    const cleanCrops = Array.isArray(primaryCrops)
      ? primaryCrops.filter((crop): crop is string => typeof crop === 'string').map((crop) => crop.trim()).filter(Boolean)
      : [];
    if (
      !cleanName || cleanName.length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
      cleanEmail.length > 254 ||
      cleanPhone.length > 32 ||
      !cleanDistrict || cleanDistrict.length > 80 ||
      cleanMunicipality.length > 120 ||
      !cleanFarmName || cleanFarmName.length > 120 ||
      !isFarmerRegion(cleanRegion) ||
      !Number.isFinite(cleanLandArea) || cleanLandArea < 0.5 || cleanLandArea > 500 ||
      cleanCrops.length === 0 || cleanCrops.length > 20 || cleanCrops.some((crop) => crop.length > 60)
    ) {
      return res.status(400).json({ success: false, error: 'Provide valid farmer, farm, region, land area, and crop details.' });
    }

    if (
      farmersStore.some((f) => f.email.toLowerCase() === cleanEmail) ||
      usersStore.some((user) => user.email.toLowerCase() === cleanEmail)
    ) {
      return res.status(400).json({ success: false, error: 'A farmer with this email already exists' });
    }

    const nextNumber = farmersStore.length + 1;
    const farmerId = `AGR-2026-${String(nextNumber).padStart(5, '0')}`;

    const newFarmer: FarmerRecord = {
      id: `farmer-${Date.now().toString(36)}`,
      farmerId,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      district: cleanDistrict,
      municipality: cleanMunicipality || undefined,
      region: cleanRegion,
      farmName: cleanFarmName,
      landAreaRopani: cleanLandArea,
      primaryCrops: cleanCrops,
      iotDeviceId: typeof iotDeviceId === 'string' && iotDeviceId.trim() ? iotDeviceId.trim() : undefined,
      preferredLanguage: normalizeLanguage(preferredLanguage) ?? undefined,
      status: 'active',
      registeredDate: new Date().toISOString().split('T')[0],
      notes: typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 1000) : undefined,
    };

    const newUser: AppUser = {
      id: `user-${newFarmer.id}`,
      farmerId: newFarmer.farmerId,
      name: newFarmer.name,
      email: newFarmer.email,
      role: 'farmer',
      phone: newFarmer.phone || undefined,
      assignedDistrict: newFarmer.district,
      municipality: newFarmer.municipality,
      region: newFarmer.region,
      farmName: newFarmer.farmName,
      avatar: '👨‍🌾',
      createdAt: newFarmer.registeredDate,
      landAreaRopani: newFarmer.landAreaRopani,
      primaryCrops: newFarmer.primaryCrops,
      iotDeviceId: newFarmer.iotDeviceId,
      preferredLanguage: newFarmer.preferredLanguage,
    };
    const nextAdminManagedFarmers = [newFarmer, ...adminManagedFarmers];
    saveAdminManagedFarmers(nextAdminManagedFarmers);
    adminManagedFarmers = nextAdminManagedFarmers;
    farmersStore = [newFarmer, ...farmersStore];
    usersStore.push(newUser);

    return res.status(201).json({ success: true, farmer: newFarmer });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// DELETE: Super Admin removes a farmer
app.delete('/api/admin/farmers/:id', requireRole('admin', 'superadmin'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const farmer = farmersStore.find((record) => record.id === id);
    if (!farmer) {
      return res.status(404).json({ success: false, error: 'Farmer record not found' });
    }

    if (farmerWorkspace.farms.some(f => f.farmerId === farmer.farmerId && iot.active('farm_id', f.id))) {
      return res.status(409).json({ success: false, error: 'Unlink the sensors before removing the account.' });
    }
    const nextAdminManagedFarmers = adminManagedFarmers.filter((record) => record.id !== id);
    if (nextAdminManagedFarmers.length !== adminManagedFarmers.length) {
      saveAdminManagedFarmers(nextAdminManagedFarmers);
      adminManagedFarmers = nextAdminManagedFarmers;
    }

    const nextAccounts = registeredAccounts.filter((account) => account.farmer.id !== id);
    if (nextAccounts.length !== registeredAccounts.length) {
      saveRegisteredAccounts(nextAccounts);
      registeredAccounts = nextAccounts;
      registeredCredentials.delete(farmer.email.toLowerCase());
    }
    usersStore = usersStore.filter((user) => user.email.toLowerCase() !== farmer.email.toLowerCase());
    revokeAuthSessionsForFarmer(farmer.farmerId);
    farmersStore = farmersStore.filter((f) => f.id !== id);
    return res.json({ success: true, message: 'Farmer removed successfully', removedId: id });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// PATCH: Toggle farmer active status
app.patch('/api/admin/farmers/:id/status', requireRole('admin', 'superadmin'), (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const farmer = farmersStore.find((f) => f.id === id);
    if (!farmer) {
      return res.status(404).json({ success: false, error: 'Farmer not found' });
    }

    const updatedFarmer = { ...farmer, status: farmer.status === 'active' ? 'inactive' as const : 'active' as const };
    const accountIndex = registeredAccounts.findIndex((account) => account.farmer.id === id);
    if (accountIndex !== -1) {
      const updatedAccounts = registeredAccounts.map((account) =>
        account.farmer.id === id ? { ...account, farmer: updatedFarmer } : account,
      );
      saveRegisteredAccounts(updatedAccounts);
      registeredAccounts = updatedAccounts;
    }
    const updatedAdminManagedFarmers = adminManagedFarmers.map((record) =>
      record.id === id ? updatedFarmer : record,
    );
    if (updatedAdminManagedFarmers.some((record) => record.id === id)) {
      saveAdminManagedFarmers(updatedAdminManagedFarmers);
      adminManagedFarmers = updatedAdminManagedFarmers;
    }
    farmersStore = farmersStore.map((record) => record.id === id ? updatedFarmer : record);
    if (updatedFarmer.status !== 'active') revokeAuthSessionsForFarmer(farmer.farmerId);
    return res.json({ success: true, farmer: updatedFarmer });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// ==========================================
// 7. Authentication Endpoints (Login, Register, Forgot Password / OTP)
// ==========================================

// Google OAuth2 client — used to verify ID tokens sent from the frontend
const googleOAuthClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Google identity claims are always verified by this server before creating a session.
app.post('/api/auth/google', async (req: Request, res: Response) => {
  try {
    const { credential, accessToken } =
      req.body as {
        credential?: string;
        accessToken?: string;
      };

    let googleEmail: string;
    let googleName: string;
    let googleAvatar: string | undefined;

    // ── Mode A: ID-token verification ──────────────────────────────────────
    if (credential) {
      if (!process.env.GOOGLE_CLIENT_ID) {
        return res.status(503).json({
          success: false,
          error: 'Google OAuth is not configured on this server. Set GOOGLE_CLIENT_ID in .env.',
        });
      }
      const ticket = await googleOAuthClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      if (!payload?.email || payload.email_verified !== true) {
        return res.status(401).json({ success: false, error: 'Could not verify Google identity.' });
      }
      googleEmail  = payload.email.toLowerCase();
      googleName   = payload.name || payload.email.split('@')[0];
      googleAvatar = payload.picture;

    } else if (typeof accessToken === 'string' && accessToken.length > 0) {
      const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!profileResponse.ok) {
        return res.status(401).json({ success: false, error: 'Google access token is invalid or expired.' });
      }
      const profile = await profileResponse.json() as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };
      if (!profile.sub || !profile.email || profile.email_verified !== true) {
        return res.status(401).json({ success: false, error: 'Google account email is not verified.' });
      }
      googleEmail = profile.email.toLowerCase();
      googleName = profile.name || profile.email.split('@')[0];
      googleAvatar = profile.picture;

    } else {
      return res.status(400).json({
        success: false,
        error: 'A Google ID token or access token is required.',
      });
    }

    // 1. Already a known user?
    const existingUser = usersStore.find((u) => u.email.toLowerCase() === googleEmail);
    if (existingUser) {
      if (existingUser.role !== 'farmer') {
        return res.status(403).json({ success: false, error: 'Google sign-in is not enabled for administrator accounts.' });
      }
      createAuthSession(res, existingUser);
      return res.json({ success: true, user: existingUser, isNewUser: false });
    }

    // 2. Already a registered farmer?
    const existingFarmer = farmersStore.find((f) => f.email.toLowerCase() === googleEmail);
    if (existingFarmer) {
      const farmerUser: AppUser = {
        id: `user-${existingFarmer.id}`,
        farmerId: existingFarmer.farmerId,
        name: existingFarmer.name,
        email: existingFarmer.email,
        role: 'farmer',
        phone: existingFarmer.phone,
        assignedDistrict: existingFarmer.district,
        region: existingFarmer.region,
        farmName: existingFarmer.farmName,
        avatar: googleAvatar || '👨‍🌾',
        createdAt: existingFarmer.registeredDate,
        landAreaRopani: existingFarmer.landAreaRopani,
        primaryCrops: existingFarmer.primaryCrops,
        iotDeviceId: existingFarmer.iotDeviceId,
        preferredLanguage: existingFarmer.preferredLanguage,
      };
      createAuthSession(res, farmerUser);
      return res.json({ success: true, user: farmerUser, isNewUser: false });
    }

    // 3. Auto-register as a new farmer (first Google sign-in)
    const nextNumber = farmersStore.length + 1;
    const farmerId = `AGR-2026-${String(nextNumber).padStart(5, '0')}`;
    const newFarmer = {
      id: `farmer-google-${Date.now().toString(36)}`,
      farmerId,
      name: googleName,
      email: googleEmail,
      phone: '+977 9800000000',
      district: 'chitwan',
      municipality: 'Main Ward Agricultural Zone',
      region: 'Terai' as const,
      farmName: `${googleName}'s Farm`,
      landAreaRopani: 5.0,
      primaryCrops: ['Rice (धान)', 'Vegetables (तरकारी)'],
      preferredLanguage: 'en' as const,
      status: 'active' as const,
      registeredDate: new Date().toISOString().split('T')[0],
      notes: 'Registered via Google OAuth',
    };
    farmersStore = [newFarmer, ...farmersStore];

    const newUser: AppUser = {
      id: `user-${newFarmer.id}`,
      farmerId: newFarmer.farmerId,
      name: newFarmer.name,
      email: newFarmer.email,
      role: 'farmer',
      phone: newFarmer.phone,
      assignedDistrict: newFarmer.district,
      municipality: newFarmer.municipality,
      region: newFarmer.region,
      farmName: newFarmer.farmName,
      avatar: googleAvatar || '👨‍🌾',
      createdAt: newFarmer.registeredDate,
      landAreaRopani: newFarmer.landAreaRopani,
      primaryCrops: newFarmer.primaryCrops,
      preferredLanguage: newFarmer.preferredLanguage,
    };
    usersStore.push(newUser);
    const salt = randomBytes(16);
    const passwordHash = scryptSync(randomBytes(32).toString('hex'), salt, 64).toString('hex');
    const account: RegisteredFarmerAccount = {
      user: newUser,
      farmer: newFarmer,
      salt: salt.toString('hex'),
      passwordHash,
    };
    saveRegisteredAccounts([...registeredAccounts, account]);
    registeredAccounts.push(account);
    registeredCredentials.set(googleEmail, { salt, hash: Buffer.from(passwordHash, 'hex') });

    console.log(`[GOOGLE OAUTH] New farmer registered via Google: ${googleEmail} → ${farmerId}`);
    createAuthSession(res, newUser);
    return res.status(201).json({ success: true, user: newUser, isNewUser: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[GOOGLE OAUTH] Error:', message);
    return res.status(401).json({ success: false, error: `Google sign-in failed: ${message}` });
  }
});

app.get('/api/auth/session', (req: Request, res: Response) => {
  const user = getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ success: false, error: 'No active session.' });
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ success: true, user });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  clearAuthSession(req, res);
  return res.json({ success: true });
});

const otpHmacKey = randomBytes(32);
const otpStore = new Map<string, { otpDigest: string; expiresAt: number; failedAttempts: number }>();
const otpRequestLimits = new Map<string, { count: number; resetAt: number }>();

function hashOtp(otp: string): string {
  return createHmac('sha256', otpHmacKey).update(otp).digest('hex');
}

function generateOtp(): string {
  return String(randomInt(100000, 1_000_000));
}

function normalizePhone(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('977')) {
    return digits.slice(3);
  }
  return digits;
}

function isConfiguredSecret(value: string | undefined, placeholderPrefix: string): value is string {
  return Boolean(value && value.trim().length > 0 && !value.trim().startsWith(placeholderPrefix));
}

async function sendLiveEmailOtp(toEmail: string, otp: string): Promise<boolean> {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || '465');
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;

  if (!isConfiguredSecret(user, 'YOUR_') || !isConfiguredSecret(pass, 'YOUR_')) {
    return false;
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: `"AgriSense Nepal" <${from}>`,
    to: toEmail,
    subject: 'AgriSense Nepal — Password Reset Verification Code',
    text: `Your AgriSense Nepal verification code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request a password reset, please ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e7e5e4; border-radius: 16px;">
        <h2 style="color: #1b4332; margin-top: 0;">🌱 AgriSense Nepal</h2>
        <p style="color: #44403c; font-size: 14px;">Use the 6-digit verification code below to reset your password:</p>
        <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 12px; padding: 16px; text-align: center; margin: 20px 0;">
          <span style="font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #065f46;">${otp}</span>
        </div>
        <p style="color: #78716c; font-size: 12px;">This code expires in 10 minutes. If you did not request this, you can safely ignore this message.</p>
      </div>
    `,
  });

  return true;
}

// POST /api/auth/forgot-password — generate & email an OTP
app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
  try {
    const { contact, method } = req.body as { contact?: string; method?: string };
    if (
      typeof contact !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.trim()) ||
      (method !== undefined && method !== 'email')
    ) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    const key = contact.trim().toLowerCase();
    const now = Date.now();
    for (const [limitKey, limit] of otpRequestLimits) {
      if (limit.resetAt <= now) otpRequestLimits.delete(limitKey);
    }
    const requestKeys = [
      { key: `contact:${key}`, maximum: 5 },
      { key: `ip-contact:${req.ip || 'unknown'}:${key}`, maximum: 3 },
    ];
    if (requestKeys.some(({ key: limitKey, maximum }) => {
      const limit = otpRequestLimits.get(limitKey);
      return limit && limit.resetAt > now && limit.count >= maximum;
    })) {
      return res.status(429).json({ success: false, error: 'Too many verification requests. Please try again later.' });
    }
    for (const { key: limitKey } of requestKeys) {
      const limit = otpRequestLimits.get(limitKey);
      otpRequestLimits.set(
        limitKey,
        limit && limit.resetAt > now
          ? { ...limit, count: limit.count + 1 }
          : { count: 1, resetAt: now + 15 * 60 * 1000 },
      );
    }

    const matchedUser = usersStore.find((user) => user.email.toLowerCase() === key);
    const matchedFarmer = farmersStore.find((farmer) => farmer.email.toLowerCase() === key);
    const match = matchedUser
      ? { email: matchedUser.email.toLowerCase() }
      : matchedFarmer
        ? { email: matchedFarmer.email.toLowerCase() }
        : key === 'admin@agrisense.np'
          ? { email: key }
          : null;
    if (!match) {
      return res.status(404).json({
        success: false,
        error: 'No registered account found for that email address.',
      });
    }
    if (!registeredAccounts.some((account) => account.user.email.toLowerCase() === match.email)) {
      return res.status(409).json({
        success: false,
        error: 'Password recovery is not available for this account. Contact an administrator.',
      });
    }

    const otp = generateOtp();
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes
    otpStore.set(key, { otpDigest: hashOtp(otp), expiresAt, failedAttempts: 0 });

    let sentLive = false;

    try {
      sentLive = await sendLiveEmailOtp(match.email, otp);
    } catch (deliveryErr: unknown) {
      otpStore.delete(key);
      const errMsg = deliveryErr instanceof Error ? deliveryErr.message : 'OTP delivery failed';
      console.error(`[OTP LIVE DELIVERY ERROR] ${errMsg}`);
      return res.status(502).json({
        success: false,
        error: `Failed to deliver verification code: ${errMsg}`,
      });
    }

    if (sentLive) {
      console.log(`[OTP LIVE] Sent email OTP to ${key}`);
      return res.json({
        success: true,
        deliveryMode: 'live',
        message: 'Verification code sent to your email inbox.',
        expiresInSeconds: 600,
      });
    }

    if (process.env.NODE_ENV === 'production') {
      otpStore.delete(key);
      return res.status(503).json({
        success: false,
        error: 'Email delivery is not configured. Contact the administrator.',
      });
    }

    console.log(`[OTP DEV] Email: ${key} | Code: ${otp} | Expires: ${new Date(expiresAt).toISOString()}`);
    return res.json({
      success: true,
      deliveryMode: 'dev',
      message: 'Verification code generated for development. Configure SMTP in .env for email delivery.',
      otp,
      expiresInSeconds: 600,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/auth/verify-otp — verify OTP without resetting password yet
app.post('/api/auth/verify-otp', (req: Request, res: Response) => {
  try {
    const { contact, otp } = req.body as { contact?: string; otp?: string };
    if (
      typeof contact !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.trim()) ||
      typeof otp !== 'string'
    ) {
      return res.status(400).json({ success: false, error: 'A valid email address and verification code are required.' });
    }

    const key = contact.trim().toLowerCase();
    const stored = otpStore.get(key);

    if (!stored) {
      return res.status(400).json({ success: false, error: 'No OTP found for this contact. Please request a new one.' });
    }
    if (Date.now() > stored.expiresAt) {
      otpStore.delete(key);
      return res.status(400).json({ success: false, error: 'The verification code has expired. Please request a new one.' });
    }
    if (stored.failedAttempts >= 5) {
      otpStore.delete(key);
      return res.status(429).json({ success: false, error: 'Too many verification attempts. Request a new code.' });
    }
    if (!/^\d{6}$/.test(otp) || !constantTimeEqual(stored.otpDigest, hashOtp(otp.trim()))) {
      stored.failedAttempts++;
      return res.status(400).json({ success: false, error: 'Invalid verification code. Please try again.' });
    }

    // OTP is valid — keep it until reset-password completes
    return res.json({ success: true, message: 'OTP verified successfully.' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// POST /api/auth/reset-password — verify OTP + set new password
app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  try {
    const { contact, otp, newPassword } = req.body as { contact?: string; otp?: string; newPassword?: string };
    if (
      typeof contact !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.trim()) ||
      typeof otp !== 'string' ||
      typeof newPassword !== 'string' ||
      newPassword.length < 8
    ) {
      return res.status(400).json({ success: false, error: 'A valid email, verification code, and new password (min 8 characters) are required.' });
    }

    const key = contact.trim().toLowerCase();
    const stored = otpStore.get(key);

    if (!stored) {
      return res.status(400).json({ success: false, error: 'Session expired. Please restart the password reset flow.' });
    }
    if (Date.now() > stored.expiresAt) {
      otpStore.delete(key);
      return res.status(400).json({ success: false, error: 'The verification code has expired.' });
    }
    if (stored.failedAttempts >= 5) {
      otpStore.delete(key);
      return res.status(429).json({ success: false, error: 'Too many verification attempts. Request a new code.' });
    }
    if (!/^\d{6}$/.test(otp) || !constantTimeEqual(stored.otpDigest, hashOtp(otp.trim()))) {
      stored.failedAttempts++;
      return res.status(400).json({ success: false, error: 'Invalid verification code.' });
    }

    // Update password for a registered account by email.
    const accountIndex = registeredAccounts.findIndex(
      (a) => a.user.email.toLowerCase() === key,
    );

    if (accountIndex >= 0) {
      const targetEmail = registeredAccounts[accountIndex].user.email.toLowerCase();
      const salt = randomBytes(16);
      const passwordHash = scryptSync(newPassword, salt, 64).toString('hex');
      const updatedAccounts = registeredAccounts.map((acc, idx) =>
        idx === accountIndex
          ? { ...acc, salt: salt.toString('hex'), passwordHash }
          : acc
      );
      saveRegisteredAccounts(updatedAccounts);
      registeredAccounts = updatedAccounts;
      registeredCredentials.set(targetEmail, { salt, hash: Buffer.from(passwordHash, 'hex') });
      revokeAuthSessionsForEmail(targetEmail);
    } else {
      otpStore.delete(key);
      return res.status(409).json({
        success: false,
        error: 'Password recovery is not available for this account. Contact an administrator.',
      });
    }

    otpStore.delete(key);
    console.log(`[PASSWORD RESET] Account ${key} password updated.`);

    return res.json({ success: true, message: 'Password has been reset successfully.' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

const contactRateLimits = new Map<string, { count: number; resetAt: number }>();

app.post('/api/contact', async (req: Request, res: Response) => {
  const { name, email, subject, message } = req.body as {
    name?: unknown;
    email?: unknown;
    subject?: unknown;
    message?: unknown;
  };
  if (
    typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80 ||
    typeof email !== 'string' || email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof subject !== 'string' || subject.trim().length < 3 || subject.trim().length > 120 ||
    /[\r\n]/.test(subject) ||
    typeof message !== 'string' || message.trim().length < 10 || message.trim().length > 2000
  ) {
    return res.status(400).json({ success: false, error: 'Enter a valid name, email, subject, and message.' });
  }

  const now = Date.now();
  for (const [key, limit] of contactRateLimits) {
    if (limit.resetAt <= now) contactRateLimits.delete(key);
  }
  const clientKey = req.ip || 'unknown';
  const currentLimit = contactRateLimits.get(clientKey);
  if (currentLimit && currentLimit.count >= 5 && currentLimit.resetAt > now) {
    return res.status(429).json({ success: false, error: 'Too many messages. Please try again later.' });
  }
  contactRateLimits.set(
    clientKey,
    currentLimit && currentLimit.resetAt > now
      ? { ...currentLimit, count: currentLimit.count + 1 }
      : { count: 1, resetAt: now + 15 * 60 * 1000 },
  );

  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || '465');
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const to = process.env.CONTACT_EMAIL;
  if (
    !Number.isInteger(port) || port < 1 || port > 65535 ||
    !isConfiguredSecret(user, 'YOUR_') || !isConfiguredSecret(pass, 'YOUR_') ||
    !isConfiguredSecret(from, 'YOUR_') || !isConfiguredSecret(to, 'YOUR_')
  ) {
    return res.status(503).json({ success: false, error: 'Contact delivery is not configured. Please try again later.' });
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: `"AgriSense Nepal" <${from}>`,
      to,
      replyTo: email.trim(),
      subject: `[AgriSense contact] ${subject.trim()}`,
      text: `Name: ${name.trim()}\nEmail: ${email.trim()}\n\n${message.trim()}`,
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('[CONTACT] Message delivery failed.');
    return res.status(502).json({ success: false, error: 'Message delivery failed. Please try again later.' });
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (
      typeof email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof password !== 'string' ||
      password.length === 0 ||
      password.length > 128
    ) {
      return res.status(400).json({ success: false, error: 'A valid email address and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@agrisense.np').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;
    const registeredCredential = registeredCredentials.get(cleanEmail);
    if (registeredCredential) {
      const submittedHash = scryptSync(password, registeredCredential.salt, 64);
      if (!timingSafeEqual(submittedHash, registeredCredential.hash)) {
        return res.status(401).json({ success: false, error: 'Invalid credentials or password' });
      }
    } else {
      const isDevelopment = process.env.NODE_ENV !== 'production';
      const isConfiguredAdmin =
        cleanEmail === adminEmail &&
        isConfiguredSecret(adminPassword, 'YOUR_') &&
        adminPassword.length >= 12 &&
        constantTimeEqual(password, adminPassword);
      const isDevelopmentAdmin =
        isDevelopment && cleanEmail === adminEmail && password === 'admin123';
      const isDevelopmentFarmer =
        isDevelopment && cleanEmail === 'farmer@agrisense.np' && password === 'farmer123';
      if (!isConfiguredAdmin && !isDevelopmentAdmin && !isDevelopmentFarmer) {
        return res.status(401).json({ success: false, error: 'Invalid credentials or password' });
      }
    }

    // Check Super Admin
    if (cleanEmail === adminEmail) {
      const superAdmin: AppUser = {
        id: 'user-superadmin-1',
        name: 'Dr. Sandesh Timalsina',
        email: adminEmail,
        role: 'superadmin',
        phone: '+977 9851098765',
        assignedDistrict: 'kathmandu',
        region: 'Hills',
        farmName: 'National Agronomy & IoT Command Hub',
        avatar: '👨‍💼',
        createdAt: '2026-01-10',
      };
      createAuthSession(res, superAdmin);
      return res.json({ success: true, user: superAdmin });
    }

    // Check Farmers
    const userMatch = usersStore.find((u) => u.email.toLowerCase() === cleanEmail);
    if (userMatch) {
      if (userMatch.role === 'farmer' && farmersStore.some((farmer) =>
        farmer.farmerId === userMatch.farmerId && farmer.status !== 'active',
      )) {
        return res.status(403).json({ success: false, error: 'This account is inactive.' });
      }
      createAuthSession(res, userMatch);
      return res.json({ success: true, user: userMatch });
    }

    const farmerMatch = farmersStore.find((f) => f.email.toLowerCase() === cleanEmail);
    if (farmerMatch) {
      const farmerUser: AppUser = {
        id: `user-${farmerMatch.id}`,
        name: farmerMatch.name,
        email: farmerMatch.email,
        role: 'farmer',
        phone: farmerMatch.phone,
        assignedDistrict: farmerMatch.district,
        region: farmerMatch.region,
        farmName: farmerMatch.farmName,
        avatar: '👨‍🌾',
        createdAt: farmerMatch.registeredDate,
        landAreaRopani: farmerMatch.landAreaRopani,
        primaryCrops: farmerMatch.primaryCrops,
        iotDeviceId: farmerMatch.iotDeviceId,
      };
      createAuthSession(res, farmerUser);
      return res.json({ success: true, user: farmerUser });
    }

    return res.status(401).json({ success: false, error: 'Invalid email or credentials' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  try {
    const { name, email, password, phone, district, municipality, region, farmName, landAreaRopani, primaryCrops, preferredLanguage } = req.body;
    if (
      typeof name !== 'string' || !name.trim() || name.trim().length > 100 ||
      typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof password !== 'string' || password.length < 8 || password.length > 128
    ) {
      return res.status(400).json({ success: false, error: 'Provide a valid name, email, and password between 8 and 128 characters.' });
    }
    const normalizedPreferredLanguage = preferredLanguage === undefined ? 'ne' : normalizeLanguage(preferredLanguage);
    if (!normalizedPreferredLanguage) {
      return res.status(400).json({ success: false, error: 'Choose English or Nepali as the preferred language.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const phoneKey = normalizePhone(phone);
    if (farmersStore.some((f) => f.email.toLowerCase() === cleanEmail) || usersStore.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return res.status(400).json({ success: false, error: 'This email is already registered' });
    }
    if (
      phoneKey.length >= 7 &&
      phoneKey !== '9800000000' &&
      (farmersStore.some((f) => normalizePhone(f.phone) === phoneKey) || usersStore.some((u) => normalizePhone(u.phone) === phoneKey))
    ) {
      return res.status(400).json({ success: false, error: 'This phone number is already registered' });
    }

    const nextNumber = farmersStore.length + 1;
    const farmerId = `AGR-2026-${String(nextNumber).padStart(5, '0')}`;

    const newFarmer: FarmerRecord = {
      id: `farmer-${Date.now().toString(36)}`,
      farmerId,
      name: name.trim(),
      email: cleanEmail,
      phone: phone || '+977 9800000000',
      district: district || 'chitwan',
      municipality: municipality || 'Rural Agro Ward',
      region: region || 'Terai',
      farmName: farmName || `${name}'s Farm`,
      landAreaRopani: Number(landAreaRopani) || 5.0,
      primaryCrops: Array.isArray(primaryCrops) && primaryCrops.length > 0 ? primaryCrops : ['Rice (धान)', 'Vegetables (तरकारी)'],
      preferredLanguage: normalizedPreferredLanguage,
      status: 'active',
      registeredDate: new Date().toISOString().split('T')[0],
      notes: 'Self-registered farmer portal account',
    };

    farmersStore = [newFarmer, ...farmersStore];

    const newUser: AppUser = {
      id: `user-${newFarmer.id}`,
      farmerId: newFarmer.farmerId,
      name: newFarmer.name,
      email: newFarmer.email,
      role: 'farmer',
      phone: newFarmer.phone,
      assignedDistrict: newFarmer.district,
      municipality: newFarmer.municipality,
      region: newFarmer.region,
      farmName: newFarmer.farmName,
      avatar: '👨‍🌾',
      createdAt: newFarmer.registeredDate,
      landAreaRopani: newFarmer.landAreaRopani,
      primaryCrops: newFarmer.primaryCrops,
      preferredLanguage: newFarmer.preferredLanguage,
    };
    const salt = randomBytes(16);
    const newAccount: RegisteredFarmerAccount = {
      farmer: newFarmer,
      user: newUser,
      salt: salt.toString('hex'),
      passwordHash: scryptSync(password, salt, 64).toString('hex'),
    };
    saveRegisteredAccounts([...registeredAccounts, newAccount]);
    registeredAccounts.push(newAccount);
    registeredCredentials.set(cleanEmail, {
      salt,
      hash: Buffer.from(newAccount.passwordHash, 'hex'),
    });
    usersStore.push(newUser);

    createAuthSession(res, newUser);
    return res.status(201).json({ success: true, user: newUser, farmer: newFarmer });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// ==========================================
// 8. Farm Diary & Operation Logging Endpoints
// ==========================================
app.get('/api/farmer/diary/:farmerId', (req: Request, res: Response) => {
  const farmerId = getAuthorizedFarmerId(req, res, req.params.farmerId);
  if (!farmerId) return;
  const entries = farmerWorkspace.diary.filter((d) => d.farmerId === farmerId);
  return res.json({ success: true, count: entries.length, entries });
});

app.get('/api/farmer/farms', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const user = getAuthenticatedUser(req);
  let farms = farmerWorkspace.farms.filter((farm) => farm.farmerId === farmerId);
  if (farms.length === 0 && user?.farmName?.trim()) {
    const location = NEPAL_LOCATIONS.find((item) =>
      item.id.toLowerCase() === user.assignedDistrict?.toLowerCase() ||
      item.district.toLowerCase() === user.assignedDistrict?.toLowerCase(),
    );
    const region = user.region || location?.region;
    if (region) {
      const now = new Date().toISOString();
      const farm: FarmerFarm = {
        id: randomUUID(),
        farmerId,
        name: user.farmName,
        location: [user.municipality, user.assignedDistrict].filter(Boolean).join(', '),
        province: location?.province ?? '',
        district: user.assignedDistrict || location?.district || '',
        municipality: user.municipality || '',
        region,
        landArea: user.landAreaRopani ?? 0,
        landAreaUnit: 'Ropani',
        primaryCrops: user.primaryCrops ?? [],
        ...(user.iotDeviceId ? { iotDeviceId: user.iotDeviceId } : {}),
        isPrimary: true,
        createdAt: now,
        updatedAt: now,
      };
      farmerWorkspace.farms.push(farm);
      saveFarmerWorkspaceStore(farmerWorkspace);
      farms = [farm];
    }
  }
  farms = farms.sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary) || left.createdAt.localeCompare(right.createdAt));
  return res.json({ success: true, farms: farms.map(farm => {
    const link = sensors.linkFor(farm, user);
    return link ? { ...farm, iotDeviceId: link.deviceId } : farm;
  }) });
});

app.post('/api/farmer/farms', requireRole('farmer'), (req: Request, res: Response) => {
  try {
    const farmerId = getAuthenticatedFarmerId(req, res);
    if (!farmerId) return;
    const body = req.body as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const location = typeof body.location === 'string' ? body.location.trim() : '';
    const province = typeof body.province === 'string' ? body.province.trim() : '';
    const district = typeof body.district === 'string' ? body.district.trim() : '';
    const municipality = typeof body.municipality === 'string' ? body.municipality.trim() : '';
    const landArea = Number(body.landArea);
    const region = body.region;
    const landAreaUnit = body.landAreaUnit;
    const primaryCrops = Array.isArray(body.primaryCrops)
      ? body.primaryCrops.filter((crop): crop is string => typeof crop === 'string').map((crop) => crop.trim()).filter(Boolean)
      : [];
    const latitude = body.latitude === '' || body.latitude === undefined ? undefined : Number(body.latitude);
    const longitude = body.longitude === '' || body.longitude === undefined ? undefined : Number(body.longitude);
    if (
      !name || name.length > 100 ||
      location.length > 160 ||
      !province || province.length > 100 ||
      !district || district.length > 100 ||
      municipality.length > 100 ||
      !isFarmerRegion(region) ||
      !Number.isFinite(landArea) || landArea <= 0 || landArea > 10000 ||
      !['Ropani', 'Bigha', 'Hectare'].includes(String(landAreaUnit)) ||
      primaryCrops.length > 20 || primaryCrops.some((crop) => crop.length > 60) ||
      (latitude !== undefined && (!Number.isFinite(latitude) || latitude < 26 || latitude > 31)) ||
      (longitude !== undefined && (!Number.isFinite(longitude) || longitude < 80 || longitude > 89))
    ) {
      return res.status(400).json({ success: false, error: 'Provide valid farm, location, region, land area, and crop details.' });
    }
    const authenticatedUser = getAuthenticatedUser(req);
    if (typeof body.iotDeviceId === 'string' && body.iotDeviceId.trim() &&
        authenticatedUser?.iotDeviceId !== body.iotDeviceId.trim()) {
      return res.status(400).json({ success: false, error: 'Only a sensor assigned to your farmer account can be linked.' });
    }

    const farmerFarms = farmerWorkspace.farms.filter((farm) => farm.farmerId === farmerId);
    const makePrimary = farmerFarms.length === 0 || body.isPrimary === true;
    const now = new Date().toISOString();
    const farm: FarmerFarm = {
      id: randomUUID(),
      farmerId,
      name,
      location,
      province,
      district,
      municipality,
      region,
      landArea,
      landAreaUnit: landAreaUnit as FarmerFarm['landAreaUnit'],
      ...(typeof body.soilType === 'string' && body.soilType.trim() ? { soilType: body.soilType.trim().slice(0, 80) } : {}),
      ...(typeof body.soilNotes === 'string' && body.soilNotes.trim() ? { soilNotes: body.soilNotes.trim().slice(0, 1000) } : {}),
      ...(latitude !== undefined ? { latitude } : {}),
      ...(longitude !== undefined ? { longitude } : {}),
      primaryCrops,
      ...(typeof body.iotDeviceId === 'string' && body.iotDeviceId.trim() ? { iotDeviceId: body.iotDeviceId.trim().slice(0, 100) } : {}),
      isPrimary: makePrimary,
      createdAt: now,
      updatedAt: now,
    };
    if (makePrimary) {
      farmerWorkspace.farms = farmerWorkspace.farms.map((item) =>
        item.farmerId === farmerId ? { ...item, isPrimary: false } : item,
      );
    }
    farmerWorkspace.farms = [farm, ...farmerWorkspace.farms];
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.status(201).json({ success: true, farm });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.patch('/api/farmer/farms/:farmId', requireRole('farmer'), (req: Request, res: Response) => {
  try {
    const farmerId = getAuthenticatedFarmerId(req, res);
    if (!farmerId) return;
    const farm = getFarmerOwnedFarm(req.params.farmId, farmerId);
    if (!farm) return res.status(404).json({ success: false, error: 'Farm not found.' });
    const body = req.body as Record<string, unknown>;
    const updates: Partial<FarmerFarm> = {};
    for (const key of ['name', 'location', 'province', 'district', 'municipality', 'soilType', 'soilNotes'] as const) {
      if (body[key] !== undefined) {
        if (typeof body[key] !== 'string' || body[key].trim().length > (key === 'soilNotes' ? 1000 : 160)) {
          return res.status(400).json({ success: false, error: `Invalid ${key}.` });
        }
        updates[key] = body[key].trim();
      }
    }
    if (body.region !== undefined) {
      if (!isFarmerRegion(body.region)) return res.status(400).json({ success: false, error: 'Invalid farm region.' });
      updates.region = body.region;
    }
    if (body.landArea !== undefined) {
      const landArea = Number(body.landArea);
      if (!Number.isFinite(landArea) || landArea <= 0 || landArea > 10000) {
        return res.status(400).json({ success: false, error: 'Land area must be a positive number.' });
      }
      updates.landArea = landArea;
    }
    if (body.landAreaUnit !== undefined) {
      if (!['Ropani', 'Bigha', 'Hectare'].includes(String(body.landAreaUnit))) {
        return res.status(400).json({ success: false, error: 'Invalid land area unit.' });
      }
      updates.landAreaUnit = body.landAreaUnit as FarmerFarm['landAreaUnit'];
    }
    if (body.primaryCrops !== undefined) {
      if (!Array.isArray(body.primaryCrops) || body.primaryCrops.length > 20 ||
          body.primaryCrops.some((crop) => typeof crop !== 'string' || crop.trim().length > 60)) {
        return res.status(400).json({ success: false, error: 'Invalid crop list.' });
      }
      updates.primaryCrops = body.primaryCrops.map((crop: string) => crop.trim()).filter(Boolean);
    }
    if (body.latitude !== undefined || body.longitude !== undefined) {
      const latitude = body.latitude === '' || body.latitude === null ? undefined : Number(body.latitude ?? farm.latitude);
      const longitude = body.longitude === '' || body.longitude === null ? undefined : Number(body.longitude ?? farm.longitude);
      if ((latitude !== undefined && (!Number.isFinite(latitude) || latitude < 26 || latitude > 31)) ||
          (longitude !== undefined && (!Number.isFinite(longitude) || longitude < 80 || longitude > 89))) {
        return res.status(400).json({ success: false, error: 'GPS coordinates must be within Nepal.' });
      }
      updates.latitude = latitude;
      updates.longitude = longitude;
    }
    if (body.iotDeviceId !== undefined) {
      if (typeof body.iotDeviceId !== 'string' || body.iotDeviceId.trim().length > 100) {
        return res.status(400).json({ success: false, error: 'Invalid sensor device ID.' });
      }
      const authenticatedUser = getAuthenticatedUser(req);
      if (body.iotDeviceId.trim() && authenticatedUser?.iotDeviceId !== body.iotDeviceId.trim()) {
        return res.status(400).json({ success: false, error: 'Only a sensor assigned to your farmer account can be linked.' });
      }
      updates.iotDeviceId = body.iotDeviceId.trim() || undefined;
    }

    const makePrimary = body.isPrimary === true;
    if (body.isPrimary !== undefined && typeof body.isPrimary !== 'boolean') {
      return res.status(400).json({ success: false, error: 'Primary farm selection must be a boolean.' });
    }
    const otherFarms = farmerWorkspace.farms.filter((item) => item.farmerId === farmerId && item.id !== farm.id);
    const keepPrimary = makePrimary || (farm.isPrimary && body.isPrimary !== false) || (body.isPrimary === false && otherFarms.length === 0);
    if (makePrimary) {
      farmerWorkspace.farms = farmerWorkspace.farms.map((item) =>
        item.farmerId === farmerId ? { ...item, isPrimary: false } : item,
      );
    } else if (body.isPrimary === false && farm.isPrimary && otherFarms.length > 0) {
      farmerWorkspace.farms = farmerWorkspace.farms.map((item) =>
        item.id === otherFarms[0].id ? { ...item, isPrimary: true } : item,
      );
    }
    const updatedFarm: FarmerFarm = { ...farm, ...updates, isPrimary: keepPrimary, updatedAt: new Date().toISOString() };
    farmerWorkspace.farms = farmerWorkspace.farms.map((item) => item.id === farm.id ? updatedFarm : item);
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.json({ success: true, farm: updatedFarm });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.delete('/api/farmer/farms/:farmId', requireRole('farmer'), (req: Request, res: Response) => {
  try {
    const farmerId = getAuthenticatedFarmerId(req, res);
    if (!farmerId) return;
    const farm = getFarmerOwnedFarm(req.params.farmId, farmerId);
    if (!farm) return res.status(404).json({ success: false, error: 'Farm not found.' });
    if (iot.active('farm_id', farm.id)) return res.status(409).json({ success: false, error: 'Ask an admin to unlink the sensor before deleting this farm.' });
    const remaining = farmerWorkspace.farms.filter((item) => item.farmerId === farmerId && item.id !== farm.id);
    if (remaining.length === 0) {
      return res.status(409).json({ success: false, error: 'Add another farm before deleting your only farm.' });
    }
    farmerWorkspace.farms = farmerWorkspace.farms.filter((item) => item.id !== farm.id);
    if (farm.isPrimary) {
      const replacementId = remaining[0].id;
      farmerWorkspace.farms = farmerWorkspace.farms.map((item) =>
        item.id === replacementId ? { ...item, isPrimary: true } : item,
      );
    }
    farmerWorkspace.crops = farmerWorkspace.crops.filter((crop) => crop.farmId !== farm.id);
    farmerWorkspace.tasks = farmerWorkspace.tasks.filter((task) => task.farmId !== farm.id);
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.json({ success: true, removedId: farm.id });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.get('/api/farmer/crops', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const farmId = typeof req.query.farmId === 'string' ? req.query.farmId : undefined;
  if (farmId && !getFarmerOwnedFarm(farmId, farmerId)) {
    return res.status(404).json({ success: false, error: 'Farm not found.' });
  }
  const crops = farmerWorkspace.crops.filter((crop) =>
    crop.farmerId === farmerId && (!farmId || crop.farmId === farmId),
  );
  return res.json({ success: true, crops });
});

app.post('/api/farmer/crops', requireRole('farmer'), (req: Request, res: Response) => {
  try {
    const farmerId = getAuthenticatedFarmerId(req, res);
    if (!farmerId) return;
    const body = req.body as Record<string, unknown>;
    const farmId = typeof body.farmId === 'string' ? body.farmId : '';
    const farm = getFarmerOwnedFarm(farmId, farmerId);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const plantingDate = body.plantingDate;
    const expectedHarvestDate = body.expectedHarvestDate || undefined;
    const landArea = Number(body.landArea);
    const status = body.status ?? 'growing';
    if (!farm) return res.status(404).json({ success: false, error: 'Select one of your farms.' });
    if (!name || name.length > 100 || !isValidDate(plantingDate) ||
        (expectedHarvestDate !== undefined && !isValidDate(expectedHarvestDate)) ||
        (expectedHarvestDate && expectedHarvestDate < plantingDate) ||
        !Number.isFinite(landArea) || landArea <= 0 || landArea > 10000 ||
        !['planned', 'growing', 'harvested', 'cancelled'].includes(String(status))) {
      return res.status(400).json({ success: false, error: 'Provide a crop name, valid dates, land area, and status.' });
    }
    const now = new Date().toISOString();
    const crop: FarmerCrop = {
      id: randomUUID(),
      farmerId,
      farmId,
      name,
      ...(typeof body.variety === 'string' && body.variety.trim() ? { variety: body.variety.trim().slice(0, 80) } : {}),
      plantingDate,
      ...(expectedHarvestDate ? { expectedHarvestDate } : {}),
      landArea,
      status: status as FarmerCrop['status'],
      ...(typeof body.notes === 'string' && body.notes.trim() ? { notes: body.notes.trim().slice(0, 1000) } : {}),
      createdAt: now,
      updatedAt: now,
    };
    farmerWorkspace.crops = [crop, ...farmerWorkspace.crops];
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.status(201).json({ success: true, crop });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.patch('/api/farmer/crops/:cropId', requireRole('farmer'), (req: Request, res: Response) => {
  try {
    const farmerId = getAuthenticatedFarmerId(req, res);
    if (!farmerId) return;
    const crop = farmerWorkspace.crops.find((item) => item.id === req.params.cropId && item.farmerId === farmerId);
    if (!crop) return res.status(404).json({ success: false, error: 'Crop record not found.' });
    const body = req.body as Record<string, unknown>;
    const updates: Partial<FarmerCrop> = {};
    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100) {
        return res.status(400).json({ success: false, error: 'Invalid crop name.' });
      }
      updates.name = body.name.trim();
    }
    if (body.status !== undefined) {
      if (!['planned', 'growing', 'harvested', 'cancelled'].includes(String(body.status))) {
        return res.status(400).json({ success: false, error: 'Invalid crop status.' });
      }
      updates.status = body.status as FarmerCrop['status'];
    }
    if (body.plantingDate !== undefined) {
      if (!isValidDate(body.plantingDate)) return res.status(400).json({ success: false, error: 'Invalid planting date.' });
      updates.plantingDate = body.plantingDate;
    }
    if (body.expectedHarvestDate !== undefined) {
      if (body.expectedHarvestDate !== '' && !isValidDate(body.expectedHarvestDate)) {
        return res.status(400).json({ success: false, error: 'Invalid expected harvest date.' });
      }
      updates.expectedHarvestDate = body.expectedHarvestDate || undefined;
    }
    if (body.farmId !== undefined) {
      if (typeof body.farmId !== 'string' || !getFarmerOwnedFarm(body.farmId, farmerId)) {
        return res.status(400).json({ success: false, error: 'Select one of your farms.' });
      }
      updates.farmId = body.farmId;
    }
    if (body.landArea !== undefined) {
      const landArea = Number(body.landArea);
      if (!Number.isFinite(landArea) || landArea <= 0 || landArea > 10000) {
        return res.status(400).json({ success: false, error: 'Invalid cultivated area.' });
      }
      updates.landArea = landArea;
    }
    if (body.variety !== undefined || body.notes !== undefined) {
      for (const key of ['variety', 'notes'] as const) {
        if (body[key] !== undefined) {
          if (typeof body[key] !== 'string' || body[key].length > (key === 'notes' ? 1000 : 80)) {
            return res.status(400).json({ success: false, error: `Invalid ${key}.` });
          }
          updates[key] = body[key].trim() || undefined;
        }
      }
      const plantingDate = updates.plantingDate ?? crop.plantingDate;
      const harvestDate = body.expectedHarvestDate === undefined
        ? crop.expectedHarvestDate
        : body.expectedHarvestDate || undefined;
      if (harvestDate && harvestDate < plantingDate) {
        return res.status(400).json({ success: false, error: 'Expected harvest date cannot be before planting date.' });
      }
    }
    const updatedCrop: FarmerCrop = { ...crop, ...updates, updatedAt: new Date().toISOString() };
    farmerWorkspace.crops = farmerWorkspace.crops.map((item) => item.id === crop.id ? updatedCrop : item);
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.json({ success: true, crop: updatedCrop });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.delete('/api/farmer/crops/:cropId', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const crop = farmerWorkspace.crops.find((item) => item.id === req.params.cropId && item.farmerId === farmerId);
  if (!crop) return res.status(404).json({ success: false, error: 'Crop record not found.' });
  farmerWorkspace.crops = farmerWorkspace.crops.filter((item) => item.id !== crop.id);
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true, removedId: crop.id });
});

app.get('/api/farmer/tasks', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  return res.json({ success: true, tasks: farmerWorkspace.tasks.filter((task) => task.farmerId === farmerId) });
});

app.post('/api/farmer/tasks', requireRole('farmer'), (req: Request, res: Response) => {
  try {
    const farmerId = getAuthenticatedFarmerId(req, res);
    if (!farmerId) return;
    const body = req.body as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const category = body.category;
    const dueDate = body.dueDate;
    const farmId = typeof body.farmId === 'string' && body.farmId ? body.farmId : undefined;
    if (!title || title.length > 120 || !isValidDate(dueDate) ||
        !['Planting', 'Irrigation', 'Fertilizer', 'Harvest', 'Other'].includes(String(category)) ||
        (farmId && !getFarmerOwnedFarm(farmId, farmerId))) {
      return res.status(400).json({ success: false, error: 'Provide a task, category, valid date, and your own farm.' });
    }
    const now = new Date().toISOString();
    const task: FarmingTask = {
      id: randomUUID(),
      farmerId,
      ...(farmId ? { farmId } : {}),
      title,
      category: category as FarmingTask['category'],
      dueDate,
      ...(typeof body.notes === 'string' && body.notes.trim() ? { notes: body.notes.trim().slice(0, 1000) } : {}),
      completed: false,
      createdAt: now,
      updatedAt: now,
    };
    farmerWorkspace.tasks = [task, ...farmerWorkspace.tasks];
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.status(201).json({ success: true, task });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.patch('/api/farmer/tasks/:taskId', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const task = farmerWorkspace.tasks.find((item) => item.id === req.params.taskId && item.farmerId === farmerId);
  if (!task) return res.status(404).json({ success: false, error: 'Task not found.' });
  const body = req.body as Record<string, unknown>;
  const updates: Partial<FarmingTask> = {};
  if (body.completed !== undefined) {
    if (typeof body.completed !== 'boolean') return res.status(400).json({ success: false, error: 'Invalid task completion state.' });
    updates.completed = body.completed;
  }
  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
      return res.status(400).json({ success: false, error: 'Invalid task title.' });
    }
    updates.title = body.title.trim();
  }
  if (body.dueDate !== undefined) {
    if (!isValidDate(body.dueDate)) return res.status(400).json({ success: false, error: 'Invalid task date.' });
    updates.dueDate = body.dueDate;
  }
  if (body.category !== undefined) {
    if (!['Planting', 'Irrigation', 'Fertilizer', 'Harvest', 'Other'].includes(String(body.category))) {
      return res.status(400).json({ success: false, error: 'Invalid task category.' });
    }
    updates.category = body.category as FarmingTask['category'];
  }
  if (body.notes !== undefined) {
    if (typeof body.notes !== 'string' || body.notes.length > 1000) {
      return res.status(400).json({ success: false, error: 'Task notes are too long.' });
    }
    updates.notes = body.notes.trim() || undefined;
  }
  if (body.farmId !== undefined) {
    if (typeof body.farmId !== 'string' || (body.farmId && !getFarmerOwnedFarm(body.farmId, farmerId))) {
      return res.status(400).json({ success: false, error: 'Select one of your farms.' });
    }
    updates.farmId = body.farmId || undefined;
  }
  const updatedTask: FarmingTask = { ...task, ...updates, updatedAt: new Date().toISOString() };
  farmerWorkspace.tasks = farmerWorkspace.tasks.map((item) => item.id === task.id ? updatedTask : item);
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true, task: updatedTask });
});

app.delete('/api/farmer/tasks/:taskId', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const task = farmerWorkspace.tasks.find((item) => item.id === req.params.taskId && item.farmerId === farmerId);
  if (!task) return res.status(404).json({ success: false, error: 'Task not found.' });
  farmerWorkspace.tasks = farmerWorkspace.tasks.filter((item) => item.id !== task.id);
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true, removedId: task.id });
});

app.get('/api/farmer/profile', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const user = getAuthenticatedUser(req);
  if (!user || user.farmerId !== farmerId) return res.status(401).json({ success: false, error: 'Authentication required.' });
  return res.json({ success: true, profile: user });
});

app.patch('/api/farmer/profile', requireRole('farmer'), (req: Request, res: Response) => {
  try {
    const farmerId = getAuthenticatedFarmerId(req, res);
    if (!farmerId) return;
    const user = getAuthenticatedUser(req);
    if (!user || user.farmerId !== farmerId) return res.status(401).json({ success: false, error: 'Authentication required.' });
    const accountIndex = registeredAccounts.findIndex((account) => account.user.farmerId === farmerId);
    if (accountIndex === -1) {
      return res.status(409).json({ success: false, error: 'This profile is not stored as a registered account and cannot be changed here.' });
    }

    const body = req.body as Record<string, unknown>;
    const currentAccount = registeredAccounts[accountIndex];
    const nextName = body.name === undefined ? currentAccount.user.name : typeof body.name === 'string' ? body.name.trim() : '';
    const nextPhone = body.phone === undefined ? currentAccount.farmer.phone : typeof body.phone === 'string' ? body.phone.trim() : '';
    const nextDistrict = body.assignedDistrict === undefined
      ? currentAccount.farmer.district
      : typeof body.assignedDistrict === 'string' ? body.assignedDistrict.trim() : '';
    const nextMunicipality = body.municipality === undefined
      ? currentAccount.farmer.municipality ?? ''
      : typeof body.municipality === 'string' ? body.municipality.trim() : '';
    const nextFarmName = body.farmName === undefined
      ? currentAccount.farmer.farmName
      : typeof body.farmName === 'string' ? body.farmName.trim() : '';
    const nextRegion = body.region === undefined ? currentAccount.farmer.region : body.region;
    const nextLandArea = body.landAreaRopani === undefined ? currentAccount.farmer.landAreaRopani : Number(body.landAreaRopani);
    const nextCrops = body.primaryCrops === undefined
      ? currentAccount.farmer.primaryCrops
      : Array.isArray(body.primaryCrops)
        ? body.primaryCrops.filter((crop): crop is string => typeof crop === 'string').map((crop) => crop.trim()).filter(Boolean)
        : null;
    const nextPreferredLanguage = body.preferredLanguage === undefined
      ? normalizeLanguage(currentAccount.farmer.preferredLanguage) ?? undefined
      : normalizeLanguage(body.preferredLanguage);
    if (!nextName || nextName.length > 100 || nextPhone.length > 32 ||
        !nextDistrict || nextDistrict.length > 100 || nextMunicipality.length > 120 ||
        !nextFarmName || nextFarmName.length > 120 ||
        !isFarmerRegion(nextRegion) ||
        !Number.isFinite(nextLandArea) || nextLandArea < 0 || nextLandArea > 10000 ||
        !nextCrops || nextCrops.length > 20 || nextCrops.some((crop) => crop.length > 60) ||
        (body.preferredLanguage !== undefined && !nextPreferredLanguage)) {
      return res.status(400).json({ success: false, error: 'Provide valid name, contact, location, farm, and crop details.' });
    }

    const updatedFarmer: FarmerRecord = {
      ...currentAccount.farmer,
      name: nextName,
      phone: nextPhone,
      district: nextDistrict,
      municipality: nextMunicipality || undefined,
      farmName: nextFarmName,
      region: nextRegion,
      landAreaRopani: nextLandArea,
      primaryCrops: nextCrops,
      preferredLanguage: nextPreferredLanguage ?? undefined,
    };
    const updatedUser: AppUser = {
      ...currentAccount.user,
      name: nextName,
      phone: nextPhone || undefined,
      assignedDistrict: nextDistrict,
      municipality: nextMunicipality || undefined,
      farmName: nextFarmName,
      region: nextRegion,
      landAreaRopani: nextLandArea,
      primaryCrops: nextCrops,
      preferredLanguage: updatedFarmer.preferredLanguage,
    };
    const updatedAccounts = registeredAccounts.map((account, index) =>
      index === accountIndex ? { ...account, user: updatedUser, farmer: updatedFarmer } : account,
    );
    saveRegisteredAccounts(updatedAccounts);
    registeredAccounts = updatedAccounts;
    farmersStore = farmersStore.map((farmer) => farmer.farmerId === farmerId ? updatedFarmer : farmer);
    usersStore = usersStore.map((storedUser) => storedUser.farmerId === farmerId ? updatedUser : storedUser);
    const sessionId = getSessionId(req);
    const session = sessionId ? authSessions.get(sessionId) : undefined;
    if (session) session.user = updatedUser;
    return res.json({ success: true, profile: updatedUser });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.put('/api/farmer/profile/password', requireRole('farmer'), (req: Request, res: Response) => {
  try {
    const farmerId = getAuthenticatedFarmerId(req, res);
    if (!farmerId) return;
    const user = getAuthenticatedUser(req);
    if (!user || user.farmerId !== farmerId) return res.status(401).json({ success: false, error: 'Authentication required.' });
    const accountIndex = registeredAccounts.findIndex((account) => account.user.farmerId === farmerId);
    if (accountIndex === -1) {
      return res.status(409).json({ success: false, error: 'Password changes are unavailable for this account type.' });
    }
    const { currentPassword, newPassword } = req.body as { currentPassword?: unknown; newPassword?: unknown };
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' ||
        newPassword.length < 12 || newPassword.length > 256) {
      return res.status(400).json({ success: false, error: 'Enter your current password and a new password of at least 12 characters.' });
    }
    const account = registeredAccounts[accountIndex];
    const currentHash = scryptSync(currentPassword, Buffer.from(account.salt, 'hex'), 64);
    if (!constantTimeEqual(currentHash.toString('hex'), account.passwordHash)) {
      return res.status(400).json({ success: false, error: 'The current password is incorrect.' });
    }
    const salt = randomBytes(16);
    const passwordHash = scryptSync(newPassword, salt, 64).toString('hex');
    const updatedAccounts = registeredAccounts.map((item, index) =>
      index === accountIndex ? { ...item, salt: salt.toString('hex'), passwordHash } : item,
    );
    saveRegisteredAccounts(updatedAccounts);
    registeredAccounts = updatedAccounts;
    registeredCredentials.set(account.user.email.toLowerCase(), { salt, hash: Buffer.from(passwordHash, 'hex') });
    return res.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.post('/api/farmer/diary', (req: Request, res: Response) => {
  try {
    const { farmerId, date, activityType, cropName, plotName, costNpr, laborCount, notes } = req.body;
    if (typeof farmerId !== 'string' || typeof activityType !== 'string' ||
        typeof cropName !== 'string' || !cropName.trim() ||
        !['Ploughing / Land Prep', 'Seed Sowing / Transplanting', 'Manure & Fertilizer Application',
          'Weeding & Intercultural', 'Irrigation / Watering', 'Pest / Disease Spraying',
          'Harvesting & Threshing', 'Post-Harvest Curing & Storage'].includes(activityType) ||
        (date !== undefined && !isValidDate(date)) ||
        (costNpr !== undefined && (!Number.isFinite(Number(costNpr)) || Number(costNpr) < 0)) ||
        (laborCount !== undefined && (!Number.isFinite(Number(laborCount)) || Number(laborCount) < 0)) ||
        (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000))) {
      return res.status(400).json({ success: false, error: 'Provide a valid activity, crop, date, cost, labor count, and notes.' });
    }
    const authorizedFarmerId = getAuthorizedFarmerId(req, res, farmerId);
    if (!authorizedFarmerId) return;

    const newEntry: FarmDiaryEntry = {
      id: randomUUID(),
      farmerId: authorizedFarmerId,
      date: date || new Date().toISOString().split('T')[0],
      activityType: activityType as FarmDiaryEntry['activityType'],
      cropName: cropName.trim().slice(0, 100),
      plotName: typeof plotName === 'string' ? plotName.trim().slice(0, 100) : '',
      ...(costNpr !== undefined ? { costNpr: Number(costNpr) } : {}),
      ...(laborCount !== undefined ? { laborCount: Number(laborCount) } : {}),
      notes: typeof notes === 'string' ? notes.trim() : '',
      createdAt: new Date().toISOString(),
    };

    farmerWorkspace.diary = [newEntry, ...farmerWorkspace.diary];
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.status(201).json({ success: true, entry: newEntry });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.put('/api/farmer/diary/:id', (req: Request, res: Response) => {
  try {
    const entry = farmerWorkspace.diary.find((record) => record.id === req.params.id);
    if (!entry) return res.status(404).json({ success: false, error: 'Diary entry not found.' });
    if (!getAuthorizedFarmerId(req, res, entry.farmerId)) return;
    const body = req.body as Partial<FarmDiaryEntry>;
    if (body.date !== undefined && !isValidDate(body.date)) {
      return res.status(400).json({ success: false, error: 'Invalid diary date.' });
    }
    if (body.cropName !== undefined && (typeof body.cropName !== 'string' || !body.cropName.trim() || body.cropName.length > 100)) {
      return res.status(400).json({ success: false, error: 'Invalid crop name.' });
    }
    if (body.plotName !== undefined && (typeof body.plotName !== 'string' || body.plotName.length > 100)) {
      return res.status(400).json({ success: false, error: 'Invalid farm or plot name.' });
    }
    if (body.notes !== undefined && (typeof body.notes !== 'string' || body.notes.length > 2000)) {
      return res.status(400).json({ success: false, error: 'Diary notes are too long.' });
    }
    const updatedEntry: FarmDiaryEntry = {
      ...entry,
      ...(body.date !== undefined ? { date: body.date } : {}),
      ...(body.cropName !== undefined ? { cropName: body.cropName.trim() } : {}),
      ...(body.plotName !== undefined ? { plotName: body.plotName.trim() } : {}),
      ...(body.notes !== undefined ? { notes: body.notes.trim() } : {}),
      ...(body.costNpr !== undefined && Number.isFinite(body.costNpr) && body.costNpr >= 0 ? { costNpr: body.costNpr } : {}),
      ...(body.laborCount !== undefined && Number.isFinite(body.laborCount) && body.laborCount >= 0 ? { laborCount: body.laborCount } : {}),
    };
    if ((body.costNpr !== undefined && (!Number.isFinite(body.costNpr) || body.costNpr < 0)) ||
        (body.laborCount !== undefined && (!Number.isFinite(body.laborCount) || body.laborCount < 0))) {
      return res.status(400).json({ success: false, error: 'Cost and labor count must be non-negative numbers.' });
    }
    farmerWorkspace.diary = farmerWorkspace.diary.map((item) => item.id === entry.id ? updatedEntry : item);
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.json({ success: true, entry: updatedEntry });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.delete('/api/farmer/diary/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const entry = farmerWorkspace.diary.find((record) => record.id === id);
  if (!entry) return res.status(404).json({ success: false, error: 'Diary entry not found.' });
  if (!getAuthorizedFarmerId(req, res, entry.farmerId)) return;
  farmerWorkspace.diary = farmerWorkspace.diary.filter((d) => d.id !== id);
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true, removedId: id });
});

// ==========================================
// 9. Saved Predictions & Agronomic Bookmarks
// ==========================================
app.get('/api/farmer/saved-predictions/:farmerId', (req: Request, res: Response) => {
  const farmerId = getAuthorizedFarmerId(req, res, req.params.farmerId);
  if (!farmerId) return;
  const predictions = farmerWorkspace.predictions.filter((p) => p.farmerId === farmerId);
  return res.json({ success: true, count: predictions.length, predictions });
});

app.post('/api/farmer/saved-predictions', (req: Request, res: Response) => {
  try {
    const { farmerId, type, title, district, summary, details } = req.body;
    if (typeof farmerId !== 'string' || typeof title !== 'string' || !title.trim() || title.length > 160 ||
        (type !== undefined && type !== 'crop_plan' && type !== 'market_forecast') ||
        (district !== undefined && (typeof district !== 'string' || district.length > 100)) ||
        (summary !== undefined && (typeof summary !== 'string' || summary.length > 2000)) ||
        (details !== undefined && (!details || typeof details !== 'object' || Array.isArray(details)))) {
      return res.status(400).json({ success: false, error: 'Provide a valid saved recommendation or forecast.' });
    }
    const authorizedFarmerId = getAuthorizedFarmerId(req, res, farmerId);
    if (!authorizedFarmerId) return;

    const newPred: SavedPrediction = {
      id: randomUUID(),
      farmerId: authorizedFarmerId,
      type: type || 'crop_plan',
      title: title.trim(),
      date: new Date().toISOString().split('T')[0],
      district: district || '',
      summary: summary || '',
      details: details || {},
      createdAt: new Date().toISOString(),
    };

    farmerWorkspace.predictions = [newPred, ...farmerWorkspace.predictions];
    saveFarmerWorkspaceStore(farmerWorkspace);
    return res.status(201).json({ success: true, prediction: newPred });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.delete('/api/farmer/saved-predictions/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const prediction = farmerWorkspace.predictions.find((record) => record.id === id);
  if (!prediction) return res.status(404).json({ success: false, error: 'Saved prediction not found.' });
  if (!getAuthorizedFarmerId(req, res, prediction.farmerId)) return;
  farmerWorkspace.predictions = farmerWorkspace.predictions.filter((p) => p.id !== id);
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true, removedId: id });
});

app.get('/api/farmer/price-alerts', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const alerts = farmerWorkspace.priceAlerts
    .filter((alert) => alert.farmerId === farmerId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  return res.json({ success: true, alerts });
});

app.post('/api/farmer/price-alerts', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const body = req.body as {
    commodityId?: unknown;
    targetPrice?: unknown;
    condition?: unknown;
  };
  const condition = body.condition;
  const targetPrice = condition === 'selling_window'
    ? 0
    : typeof body.targetPrice === 'number' ? body.targetPrice : Number.NaN;
  if (
    typeof body.commodityId !== 'string' || !body.commodityId.trim() ||
    !Number.isFinite(targetPrice) ||
    (condition !== 'selling_window' && (targetPrice < 5 || targetPrice > 3000)) ||
    !isFarmerPriceAlertCondition(condition)
  ) {
    return res.status(400).json({ success: false, error: 'Choose a crop, a valid target price, and an alert condition.' });
  }

  const commodity = marketService.getCommodityList().find((item) => item.id === body.commodityId);
  if (!commodity) {
    return res.status(400).json({ success: false, error: 'Choose a supported market commodity.' });
  }
  const farmerAlerts = farmerWorkspace.priceAlerts.filter((alert) => alert.farmerId === farmerId);
  if (farmerAlerts.length >= 50) {
    return res.status(409).json({ success: false, error: 'You can save up to 50 price alert rules.' });
  }
  if (farmerAlerts.some((alert) =>
    alert.commodityId === commodity.id &&
    alert.condition === condition &&
    alert.targetPrice === targetPrice
  )) {
    return res.status(409).json({ success: false, error: 'This price alert rule is already saved.' });
  }

  const now = new Date().toISOString();
  const alert: FarmerPriceAlert = {
    id: randomUUID(),
    farmerId,
    commodityId: commodity.id,
    commodityName: commodity.name,
    commodityNepaliName: commodity.nepaliName,
    unit: commodity.unit,
    targetPrice,
    condition,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  farmerWorkspace.priceAlerts.unshift(alert);
  saveFarmerWorkspaceStore(farmerWorkspace);
  schedulePriceAlertCheck();
  return res.status(201).json({ success: true, alert });
});

app.patch('/api/farmer/price-alerts/:alertId', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const body = req.body as { active?: unknown };
  if (typeof body.active !== 'boolean') {
    return res.status(400).json({ success: false, error: 'Provide an active state for the price alert.' });
  }
  const alert = farmerWorkspace.priceAlerts.find((item) =>
    item.id === req.params.alertId && item.farmerId === farmerId,
  );
  if (!alert) return res.status(404).json({ success: false, error: 'Price alert rule not found.' });
  const updatedAlert = {
    ...alert,
    active: body.active,
    lastConditionMet: false,
    updatedAt: new Date().toISOString(),
  };
  farmerWorkspace.priceAlerts = farmerWorkspace.priceAlerts.map((item) =>
    item.id === alert.id ? updatedAlert : item,
  );
  saveFarmerWorkspaceStore(farmerWorkspace);
  if (updatedAlert.active) schedulePriceAlertCheck();
  return res.json({ success: true, alert: updatedAlert });
});

app.delete('/api/farmer/price-alerts/:alertId', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const alert = farmerWorkspace.priceAlerts.find((item) =>
    item.id === req.params.alertId && item.farmerId === farmerId,
  );
  if (!alert) return res.status(404).json({ success: false, error: 'Price alert rule not found.' });
  farmerWorkspace.priceAlerts = farmerWorkspace.priceAlerts.filter((item) => item.id !== alert.id);
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true, removedId: alert.id });
});

app.get('/api/farmer/notifications', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const notifications = farmerWorkspace.notifications
    .filter((notification) => notification.farmerId === farmerId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  return res.json({ success: true, notifications, unreadCount: notifications.filter((item) => !item.readAt).length });
});

app.get('/api/farmer/soil/:farmId', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const farm = getFarmerOwnedFarm(req.params.farmId, farmerId);
  if (!farm) return res.status(404).json({ success: false, error: 'Farm not found.' });
  const user = getAuthenticatedUser(req);
  const link = sensors.linkFor(farm, user);
  if (link) {
    const node = iot.node(link.deviceId, link.id);
    if (!node) throw new IoTError(404, 'Device unavailable.');
    const history = iot.history(link.deviceId, 20, link.id);
    const { deviceId, name, status, lastPingTime, source } = node;
    return res.json({ success: true, farmId: farm.id, device: { deviceId, name, status, lastPingTime, source },
      reading: node.telemetry, history, historyAvailable: history.length > 0 });
  }
  if (!farm.iotDeviceId) {
    return res.json({ success: true, farmId: farm.id, device: null, reading: null, historyAvailable: false });
  }
  if (!user || user.iotDeviceId !== farm.iotDeviceId) {
    return res.status(403).json({ success: false, error: 'This sensor is not assigned to your farmer account.' });
  }
  const node = INITIAL_IOT_NODES.find((item) => item.deviceId === farm.iotDeviceId);
  if (!node) {
    return res.json({
      success: true,
      farmId: farm.id,
      device: { deviceId: farm.iotDeviceId, status: 'offline' },
      reading: null,
      historyAvailable: false,
    });
  }
  return res.json({
    success: true,
    farmId: farm.id,
    device: {
      deviceId: node.deviceId,
      name: node.name,
      status: node.status,
      lastPingTime: node.lastPingTime,
    },
    reading: node.telemetry,
    historyAvailable: false,
  });
});

app.patch('/api/farmer/notifications/read-all', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const readAt = new Date().toISOString();
  farmerWorkspace.notifications = farmerWorkspace.notifications.map((item) =>
    item.farmerId === farmerId && !item.readAt ? { ...item, readAt } : item,
  );
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true });
});

app.patch('/api/farmer/notifications/:notificationId/read', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const notification = farmerWorkspace.notifications.find((item) =>
    item.id === req.params.notificationId && item.farmerId === farmerId,
  );
  if (!notification) return res.status(404).json({ success: false, error: 'Notification not found.' });
  const updated = { ...notification, readAt: new Date().toISOString() };
  farmerWorkspace.notifications = farmerWorkspace.notifications.map((item) => item.id === updated.id ? updated : item);
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true, notification: updated });
});

app.delete('/api/farmer/notifications/:notificationId', requireRole('farmer'), (req: Request, res: Response) => {
  const farmerId = getAuthenticatedFarmerId(req, res);
  if (!farmerId) return;
  const notification = farmerWorkspace.notifications.find((item) =>
    item.id === req.params.notificationId && item.farmerId === farmerId,
  );
  if (!notification) return res.status(404).json({ success: false, error: 'Notification not found.' });
  farmerWorkspace.notifications = farmerWorkspace.notifications.filter((item) => item.id !== notification.id);
  saveFarmerWorkspaceStore(farmerWorkspace);
  return res.json({ success: true });
});

// ==========================================
// 10. NDVI Satellite Vegetation Monitoring Endpoint
// ==========================================
app.get('/api/ndvi/status', (_req: Request, res: Response) => {
  return res.status(503).json({
    success: false,
    error: 'Live satellite NDVI is unavailable because no satellite data provider is configured.',
  });
});

// ==========================================
// 11. Technology Acceptance Model (TAM) Usability Evaluation
// ==========================================
app.get('/api/tam/metrics', (_req: Request, res: Response) => {
  const summarize = (key: keyof TAMSurveyResponse['scores']) => {
    if (tamSurveyStore.length === 0) return { meanScore: null, stdDev: null };
    const values = tamSurveyStore.map((response) => response.scores[key]);
    const meanScore = values.reduce((sum, score) => sum + score, 0) / values.length;
    const variance = values.length > 1
      ? values.reduce((sum, score) => sum + (score - meanScore) ** 2, 0) / (values.length - 1)
      : null;
    return {
      meanScore: Number(meanScore.toFixed(2)),
      stdDev: variance === null ? null : Number(Math.sqrt(variance).toFixed(2)),
    };
  };
  const pu = summarize('pu');
  const peu = summarize('peu');
  const bi = summarize('bi');
  const responseMetrics: TAMAggregateMetrics = {
    totalRespondents: tamSurveyStore.length,
    farmerResponses: tamSurveyStore.filter((response) =>
      response.farmerRole === 'Smallholder Farmer' || response.farmerRole === 'Commercial Grower',
    ).length,
    puAverage: pu.meanScore,
    peuAverage: peu.meanScore,
    biAverage: bi.meanScore,
    dimensionBreakdown: [
      { dimension: 'Perceived Usefulness (PU)', ...pu },
      { dimension: 'Perceived Ease of Use (PEU)', ...peu },
      { dimension: 'Behavioral Intention to Use (BI)', ...bi },
    ],
  };

  return res.json({ success: true, metrics: responseMetrics });
});

app.post('/api/tam/submit', (req: Request, res: Response) => {
  try {
    const { farmerRole, district, scores, consent } = req.body as {
      farmerRole?: unknown;
      district?: unknown;
      scores?: unknown;
      consent?: unknown;
    };
    const validRoles = ['Smallholder Farmer', 'Commercial Grower', 'Agricultural Officer', 'Agronomy Student'];
    const districtName = typeof district === 'string' ? district.trim() : '';
    const submittedScores = scores && typeof scores === 'object'
      ? scores as Record<string, unknown>
      : {};
    const isValidScores = ['pu', 'peu', 'bi'].every((key) => {
      const score = submittedScores[key];
      return Number.isInteger(score) && Number(score) >= 1 && Number(score) <= 5;
    });

    if (consent !== true) {
      return res.status(400).json({ success: false, error: 'Informed consent is required' });
    }
    if (typeof farmerRole !== 'string' || !validRoles.includes(farmerRole)) {
      return res.status(400).json({ success: false, error: 'A valid respondent role is required' });
    }
    if (districtName.length < 2 || districtName.length > 80) {
      return res.status(400).json({ success: false, error: 'District must be between 2 and 80 characters' });
    }
    if (!isValidScores) {
      return res.status(400).json({ success: false, error: 'All three ratings must be integers from 1 to 5' });
    }

    const newSurvey: TAMSurveyResponse = {
      id: `tam-${randomUUID()}`,
      farmerRole: farmerRole as TAMSurveyResponse['farmerRole'],
      district: districtName,
      timestamp: new Date().toISOString().split('T')[0],
      scores: {
        pu: Number(submittedScores.pu),
        peu: Number(submittedScores.peu),
        bi: Number(submittedScores.bi),
      },
    };

    const updatedResponses = [newSurvey, ...tamSurveyStore];
    saveTAMResponses(updatedResponses);
    tamSurveyStore = updatedResponses;
    return res.status(201).json({ success: true, response: newSurvey });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

// ==========================================
// 12. Extension Officer Community Analytics
// ==========================================
app.get('/api/admin/extension-analytics', requireRole('admin', 'superadmin'), (_req: Request, res: Response) => {
  const totalFarmers = farmersStore.length;
  const totalAcreage = farmersStore.reduce((sum, f) => sum + (f.landAreaRopani || 0), 0);

  const cropCounts: Record<string, number> = {};
  farmersStore.forEach((f) => {
    f.primaryCrops.forEach((c) => {
      const clean = c.split(' (')[0];
      cropCounts[clean] = (cropCounts[clean] || 0) + 1;
    });
  });

  const districtDistribution: Record<string, number> = {};
  const registrationByMonth: Record<string, number> = {};
  farmersStore.forEach((f) => {
    districtDistribution[f.district] = (districtDistribution[f.district] || 0) + 1;
    const registrationMonth = f.registeredDate.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(registrationMonth)) {
      registrationByMonth[registrationMonth] = (registrationByMonth[registrationMonth] || 0) + 1;
    }
  });

  const marketStatus = marketService.getStatus();
  const registeredNodes = iot.list();
  const onlineDevices = registeredNodes.filter((node) => node.status === 'online').length;

  return res.json({
    success: true,
    totalFarmers,
    totalFarms: farmersStore.filter((farmer) => Boolean(farmer.farmName.trim())).length,
    totalCultivatedRopani: totalAcreage,
    cropFrequency: cropCounts,
    districtDistribution,
    registrationByMonth,
    zoneBreakdown: {
      Terai: farmersStore.filter((f) => f.region === 'Terai').length,
      Hills: farmersStore.filter((f) => f.region === 'Hills').length,
      Mountains: farmersStore.filter((f) => f.region === 'Mountains').length,
    },
    iotSummary: {
      total: registeredNodes.length,
      online: onlineDevices,
      disconnected: registeredNodes.length - onlineDevices,
      latestTelemetryAt: registeredNodes
        .map((node) => node.telemetry?.timestamp)
        .filter(Boolean)
        .sort()
        .at(-1) ?? null,
    },
    marketStatus,
    modelMetrics: EVALUATION_BENCHMARK_DATA,
    recommendationHistoryAvailable: false,
    notificationHistoryAvailable: false,
  });
});

app.get('/api/admin/system-status', requireRole('admin', 'superadmin'), (_req: Request, res: Response) => {
  const marketStatus = marketService.getStatus();
  const registeredNodes = iot.list();
  return res.json({
    success: true,
    storage: {
      type: 'JSON files and SQLite (IoT)',
      status: 'active',
    },
    weather: {
      provider: 'Open-Meteo',
      credentialsRequired: false,
      requestMonitoring: 'not recorded by the current service',
    },
    market: {
      provider: marketStatus.dataSource,
      status: 'available',
      lastUpdated: marketStatus.lastUpdated,
      lastObservationDate: marketStatus.lastObservationDate,
    },
    googleAuthentication: {
      configured: Boolean(process.env.GOOGLE_CLIENT_ID),
    },
    iot: {
      registryType: 'SQLite',
      registeredDevices: registeredNodes.length,
      onlineDevices: registeredNodes.filter((node) => node.status === 'online').length,
    },
  });
});

app.get('/api/admin/models/metrics', requireRole('admin', 'superadmin'), (_req: Request, res: Response) => {
  return res.json({ success: true, metrics: EVALUATION_BENCHMARK_DATA });
});

// ==========================================
// 8. Model Benchmark & Evaluation Endpoint
// ==========================================
app.get('/api/models/metrics', (_req: Request, res: Response) => {
  try {
    return res.json({
      success: true,
      metrics: EVALUATION_BENCHMARK_DATA,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return res.status(500).json({ success: false, error: message });
  }
});

app.use('/api', (error: unknown, req: Request, res: Response, next: express.NextFunction) => {
  if (error instanceof IoTError) return res.status(error.status).json({ success: false, error: error.message });
  if (req.path.startsWith('/iot/') || req.path.startsWith('/admin/iot/') || req.path.startsWith('/farmer/soil/')) {
    const invalidBody = error instanceof SyntaxError;
    return res.status(invalidBody ? 400 : 500).json({ success: false, error: invalidBody ? 'Invalid JSON.' : 'Sensor storage unavailable.' });
  }
  return next(error);
});

app.use('/api', (_req: Request, res: Response) => {
  return res.status(404).json({ success: false, error: 'API endpoint not found.' });
});

// ==========================================
// 9. Vite Middlewares / Static Serving
// ==========================================
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.resolve(process.cwd(), 'frontend', 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[AgriSense Server] Open http://localhost:${PORT} in your browser`);
    schedulePriceAlertCheck();
    setInterval(schedulePriceAlertCheck, 5 * 60 * 1000);
    void refreshMarketPricesForAlerts();
    setInterval(() => void refreshMarketPricesForAlerts(), 6 * 60 * 60 * 1000);
  });
}

// Importing the API in integration tests must not start listeners or external price jobs.
export { app, iot };
if (process.argv[1] && !path.relative(path.resolve(process.argv[1]), fileURLToPath(import.meta.url))) {
  startServer().catch((err) => {
    console.error('[AgriSense Server] Failed to start:', err);
    process.exitCode = 1;
  });
}
