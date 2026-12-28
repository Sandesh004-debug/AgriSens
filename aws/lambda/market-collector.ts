import crypto from 'node:crypto';

export interface CollectorConfig {
  tableName: string;
  marketApiUrl: string;
  marketLocation: string;
  sourceId: string;
  alertTopicArn?: string;
}

export interface RawQuote {
  commodityname?: unknown;
  commodityunit?: unknown;
  minprice?: unknown;
  maxprice?: unknown;
  avgprice?: unknown;
}

export interface DynamoObservationItem {
  pk: string; // COMMODITY#<normalized>#MARKET#<market>
  sk: string; // OBS#<YYYY-MM-DD>#<sourceId>#<sha16>
  observationId: string;
  commodityName: string;
  unit: string;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  publicationDate: string;
  collectedAt: string;
  marketLocation: string;
  sourceId: string;
  sourceUrl: string;
}

export interface CollectorRepository {
  /**
   * Must execute an immutable append-only write using:
   *   ConditionExpression: 'attribute_not_exists(pk) AND attribute_not_exists(sk)'
   * Returns true if inserted, false if identical observation already exists.
   */
  putImmutable(item: DynamoObservationItem): Promise<boolean>;
}

export interface CollectorNotifier {
  publish(subject: string, message: string): Promise<void>;
}

export interface CollectorResult {
  success: boolean;
  publicationDate: string | null;
  fetchedCount: number;
  insertedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  staleWarning: boolean;
  message: string;
}

const MAX_STALE_DAYS = 7;

function getNepalTodayIso(nowMs: number): string {
  const nptOffsetMs = (5 * 60 + 45) * 60 * 1000;
  return new Date(nowMs + nptOffsetMs).toISOString().slice(0, 10);
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildObservationHash(item: {
  commodityName: string;
  marketLocation: string;
  publicationDate: string;
  sourceId: string;
  unit: string;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
}): string {
  const payload = [
    normalizeKey(item.commodityName),
    normalizeKey(item.marketLocation),
    item.publicationDate,
    item.sourceId,
    item.unit.toLowerCase(),
    item.minPrice.toFixed(2),
    item.maxPrice.toFixed(2),
    item.avgPrice.toFixed(2),
  ].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

/**
 * Pure, dependency-injected collector workflow so it can be unit-tested offline
 * and deployed safely to AWS Lambda (Always Free tier).
 */
export async function runMarketCollection(
  config: CollectorConfig,
  deps: {
    fetchImpl?: typeof fetch;
    repository: CollectorRepository;
    notifier?: CollectorNotifier;
    nowMs?: number;
  },
): Promise<CollectorResult> {
  const fetchFn = deps.fetchImpl ?? fetch;
  const nowMs = deps.nowMs ?? Date.now();
  const collectedAt = new Date(nowMs).toISOString();

  const response = await fetchFn(config.marketApiUrl, {
    headers: {
      'User-Agent': 'AgriSense-AWS-Collector/2.0 (Official Market Ingestion)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const msg = `Official market API returned HTTP ${response.status}`;
    if (deps.notifier) {
      await deps.notifier.publish('AgriSense Market Collector Error', msg);
    }
    throw new Error(msg);
  }

  const payload = (await response.json()) as { date?: unknown; prices?: unknown };
  if (!payload || !Array.isArray(payload.prices)) {
    throw new Error('Official market API returned an invalid payload structure.');
  }

  if (!isValidIsoDate(payload.date)) {
    const msg = `Missing or invalid publication date from API: ${String(payload.date)}`;
    if (deps.notifier) {
      await deps.notifier.publish('AgriSense Market Data Validation Alert', msg);
    }
    throw new Error(msg);
  }

  const publicationDate = payload.date;
  const todayNpt = getNepalTodayIso(nowMs);
  const ageDays = Math.round(
    (Date.parse(`${todayNpt}T00:00:00Z`) - Date.parse(`${publicationDate}T00:00:00Z`)) / 86_400_000,
  );
  if (ageDays < 0) {
    throw new Error(`Rejected future publication date ${publicationDate} (today NPT: ${todayNpt}).`);
  }

  const staleWarning = ageDays > MAX_STALE_DAYS;
  if (staleWarning && deps.notifier) {
    await deps.notifier.publish(
      'AgriSense Stale Market Data Warning',
      `Latest official publication date is ${publicationDate} (${ageDays} days old). Verify source availability.`,
    );
  }

  let insertedCount = 0;
  let duplicateCount = 0;
  let rejectedCount = 0;

  for (const raw of payload.prices as RawQuote[]) {
    const commodityName = typeof raw.commodityname === 'string' ? raw.commodityname.trim() : '';
    const unitRaw = typeof raw.commodityunit === 'string' ? raw.commodityunit.trim() : '';
    const minPrice = Number(raw.minprice);
    const maxPrice = Number(raw.maxprice);
    const avgPrice = Number(raw.avgprice);

    if (
      !commodityName ||
      !unitRaw ||
      !Number.isFinite(minPrice) ||
      !Number.isFinite(maxPrice) ||
      !Number.isFinite(avgPrice) ||
      minPrice <= 0 ||
      maxPrice < minPrice ||
      avgPrice < minPrice - 0.5 ||
      avgPrice > maxPrice + 0.5
    ) {
      rejectedCount++;
      continue;
    }

    const unit = unitRaw.toLowerCase() === 'kg' ? 'KG' : unitRaw;
    const hash = buildObservationHash({
      commodityName,
      marketLocation: config.marketLocation,
      publicationDate,
      sourceId: config.sourceId,
      unit,
      minPrice,
      maxPrice,
      avgPrice,
    });

    const item: DynamoObservationItem = {
      pk: `COMMODITY#${normalizeKey(commodityName)}#MARKET#${normalizeKey(config.marketLocation)}`,
      sk: `OBS#${publicationDate}#${config.sourceId}#${hash}`,
      observationId: `obs_${publicationDate}_${hash}`,
      commodityName,
      unit,
      minPrice: Number(minPrice.toFixed(2)),
      maxPrice: Number(maxPrice.toFixed(2)),
      avgPrice: Number(avgPrice.toFixed(2)),
      publicationDate,
      collectedAt,
      marketLocation: config.marketLocation,
      sourceId: config.sourceId,
      sourceUrl: config.marketApiUrl,
    };

    const inserted = await deps.repository.putImmutable(item);
    if (inserted) insertedCount++;
    else duplicateCount++;
  }

  const result: CollectorResult = {
    success: true,
    publicationDate,
    fetchedCount: payload.prices.length,
    insertedCount,
    duplicateCount,
    rejectedCount,
    staleWarning,
    message: `Processed ${payload.prices.length} quotes for ${publicationDate}: ${insertedCount} appended, ${duplicateCount} duplicate(s) skipped, ${rejectedCount} invalid rejected.`,
  };

  // Structured log for CloudWatch Logs (stays well under 5 GB Always Free limit)
  console.log(JSON.stringify({ service: 'agrisense-market-collector', ...result }));
  return result;
}

/**
 * AWS Lambda entrypoint.
 * Expects `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, and `@aws-sdk/client-sns`
 * (pre-installed in AWS Lambda Node.js 22.x runtime — zero extra bundle cost!).
 */
export async function handler(): Promise<CollectorResult> {
  const tableName = process.env.TABLE_NAME ?? 'agrisense-market-observations';
  const marketApiUrl =
    process.env.MARKET_API_URL ?? 'https://kalimatimarket.gov.np/api/daily-prices/en';
  const marketLocation = process.env.MARKET_LOCATION ?? 'Kalimati Wholesale Market, Kathmandu';
  const sourceId = process.env.SOURCE_ID ?? 'kalimati-official-api';
  const alertTopicArn = process.env.ALERT_TOPIC_ARN;

  // Dynamic import keeps local tests dependency-free while using Lambda's built-in AWS SDK v3.
  // @ts-expect-error Built-in AWS Lambda Node.js 22.x runtime dependency
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  // @ts-expect-error Built-in AWS Lambda Node.js 22.x runtime dependency
  const { DynamoDBDocumentClient, PutCommand } = await import('@aws-sdk/lib-dynamodb');
  // @ts-expect-error Built-in AWS Lambda Node.js 22.x runtime dependency
  const { SNSClient, PublishCommand } = await import('@aws-sdk/client-sns');

  const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const snsClient = new SNSClient({});

  const repository: CollectorRepository = {
    async putImmutable(item) {
      try {
        await docClient.send(
          new PutCommand({
            TableName: tableName,
            Item: item,
            // CRITICAL: Never overwrite existing observations or revisions!
            ConditionExpression: 'attribute_not_exists(pk) AND attribute_not_exists(sk)',
          }),
        );
        return true;
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'name' in err && err.name === 'ConditionalCheckFailedException') {
          return false;
        }
        throw err;
      }
    },
  };

  const notifier: CollectorNotifier | undefined = alertTopicArn
    ? {
        async publish(subject, message) {
          await snsClient.send(
            new PublishCommand({
              TopicArn: alertTopicArn,
              Subject: subject,
              Message: message,
            }),
          );
        },
      }
    : undefined;

  return runMarketCollection(
    { tableName, marketApiUrl, marketLocation, sourceId, alertTopicArn },
    { repository, notifier },
  );
}
