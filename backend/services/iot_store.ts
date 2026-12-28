import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { SoilTelemetryReading, IoTSensorNode } from '../../frontend/src/types';

export class IoTError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const limits = {
  nitrogen: [0, 250], phosphorus: [0, 200], potassium: [0, 250],
  ph: [0, 14], soilMoisture: [0, 100], soilTemperature: [-40, 85],
  airTemperature: [-40, 80], humidity: [0, 100],
  electricalConductivityUsCm: [0, 100000], batteryPct: [0, 100],
};
const fields = Object.keys(limits) as (keyof typeof limits)[];
const columns = fields.join(', ');
const readingColumns = `reading_id AS readingId, measured_at AS measuredAt, received_at AS receivedAt,
  COALESCE(measured_at, received_at) AS timestamp, source, quality, ` + columns;
const digest = (key: string) => createHash('sha256').update(key).digest();
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const invalid = (message: string): never => { throw new IoTError(400, message); };

function payload(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('A JSON object is required.');
  return value as Record<string, unknown>;
}

function clean(value: unknown, label: string, max = 100): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\x00-\x1f]/.test(value)) {
    return invalid('Invalid ' + label + '.');
  }
  return value.trim();
}

function measuredAt(value: unknown) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) {
    return invalid('Use a UTC ISO timestamp ending in Z.');
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || ms > Date.now() + 60000 || new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) {
    return invalid('Invalid measurement time.');
  }
  return new Date(ms).toISOString();
}

export type FarmLink = { farmId: string; farmerId: string; userId: string };
type ActiveLink = FarmLink & { id: number; deviceId: string; startedAt: string };
type NodeInfo = Pick<IoTSensorNode, 'deviceId' | 'name' | 'zone' | 'locationDistrict' | 'hardwareChip' | 'firmwareVersion' | 'protocol' | 'source'>;

export class IoTStore {
  private db: DatabaseSync;

  constructor(file = path.resolve('backend/data/iot.sqlite')) {
    mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    const db = this.db;
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    const version = db.prepare('PRAGMA user_version').get()?.user_version;
    if (version !== 0 && version !== 1) throw new Error('Unsupported IoT database version.');
    db.exec('PRAGMA journal_mode=WAL;');
    if (version === 0) this.transaction(() => db.exec(`
      CREATE TABLE iot_devices (
        device_id TEXT PRIMARY KEY, name TEXT NOT NULL, district TEXT NOT NULL, zone TEXT NOT NULL,
        protocol TEXT NOT NULL, firmware TEXT NOT NULL, hardware TEXT NOT NULL, source TEXT NOT NULL,
        key_hash BLOB NOT NULL UNIQUE, registered_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE iot_assignments (
        id INTEGER PRIMARY KEY, device_id TEXT NOT NULL REFERENCES iot_devices(device_id),
        farm_id TEXT NOT NULL, farmer_id TEXT NOT NULL, user_id TEXT NOT NULL,
        started_at TEXT NOT NULL, ended_at TEXT
      ) STRICT;
      CREATE UNIQUE INDEX active_device ON iot_assignments(device_id) WHERE ended_at IS NULL;
      CREATE UNIQUE INDEX active_farm ON iot_assignments(farm_id) WHERE ended_at IS NULL;
      CREATE TABLE iot_readings (
        id INTEGER PRIMARY KEY, device_id TEXT NOT NULL REFERENCES iot_devices(device_id),
        assignment_id INTEGER REFERENCES iot_assignments(id), reading_id TEXT NOT NULL,
        measured_at TEXT, received_at TEXT NOT NULL, source TEXT NOT NULL, quality TEXT NOT NULL,
        ` + fields.map(field => field + ' REAL CHECK (' + field + ' BETWEEN ' + limits[field].join(' AND ') + ')').join(', ') + `,
        UNIQUE(device_id, reading_id)
      ) STRICT;
      CREATE INDEX device_time ON iot_readings(device_id, COALESCE(measured_at, received_at) DESC, id DESC);
      CREATE INDEX device_receipt ON iot_readings(device_id, id DESC);
      CREATE INDEX assignment_time ON iot_readings(assignment_id, COALESCE(measured_at, received_at) DESC, id DESC);
      PRAGMA user_version=1;
    `));
  }

  close() { this.db.close(); }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  register(input: unknown, reserved: (id: string) => boolean) {
    const body = payload(input);
    const deviceId = clean(body.deviceId ?? ('ESP32-' + randomUUID()), 'device ID', 64);
    if (!idPattern.test(deviceId)) invalid('Use letters, digits, underscores and hyphens for the device ID.');
    const key = clean(body.apiKey, 'device key');
    if (!/^[a-f0-9]{64}$/.test(key)) invalid('Generate a 32-byte random hex device key.');
    const zone = clean(body.zone ?? 'Terai', 'zone');
    const source = clean(body.source ?? 'hardware', 'source');
    const protocol = clean(body.protocol ?? 'HTTP_REST', 'protocol');
    if (!['Terai', 'Hills', 'Mountains'].includes(zone) || !['wokwi', 'hardware', 'simulator'].includes(source)
        || !['HTTP_REST', 'MQTT', 'LoRaWAN', 'WebSocket'].includes(protocol)) invalid('Invalid zone, source or protocol.');
    const hash = digest(key);
    return this.transaction(() => {
      if (reserved(deviceId) || this.db.prepare('SELECT 1 FROM iot_devices WHERE device_id=? OR key_hash=?').get(deviceId, hash)) {
        throw new IoTError(409, 'Device ID or key is already in use or reserved.');
      }
      this.db.prepare(`INSERT INTO iot_devices
        (device_id, name, district, zone, protocol, firmware, hardware, source, key_hash, registered_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(deviceId, clean(body.name, 'device name'), clean(body.locationDistrict, 'district', 80),
          zone, protocol, clean(body.firmwareVersion ?? 'unspecified', 'firmware'),
          clean(body.hardwareChip ?? 'ESP32', 'hardware'), source, hash, new Date().toISOString());
      return this.node(deviceId);
    });
  }

  active(by: 'device_id' | 'farm_id', value: string) {
    return this.db.prepare(`SELECT id, device_id AS deviceId, farm_id AS farmId, farmer_id AS farmerId,
      user_id AS userId, started_at AS startedAt FROM iot_assignments WHERE ` + by + '=? AND ended_at IS NULL')
      .get(value) as ActiveLink | undefined;
  }

  assign(deviceId: string, link: FarmLink | null) {
    this.transaction(() => {
      if (!this.node(deviceId)) throw new IoTError(404, 'Device not found.');
      const now = new Date().toISOString();
      if (!link) {
        this.db.prepare('UPDATE iot_assignments SET ended_at=? WHERE device_id=? AND ended_at IS NULL').run(now, deviceId);
        return;
      }
      if (this.active('device_id', deviceId) || this.active('farm_id', link.farmId)) {
        throw new IoTError(409, 'Unlink the current device or farm first.');
      }
      this.db.prepare(`INSERT INTO iot_assignments (device_id, farm_id, farmer_id, user_id, started_at)
        VALUES (?, ?, ?, ?, ?)`).run(deviceId, link.farmId, link.farmerId, link.userId, now);
    });
  }

  record(deviceId: string, key: string | undefined, input: unknown) {
    const device = this.db.prepare('SELECT key_hash, source FROM iot_devices WHERE device_id=?').get(deviceId);
    if (!device || !key || !timingSafeEqual(digest(key), device.key_hash as Uint8Array)) {
      throw new IoTError(401, 'Invalid device credentials.');
    }
    const body = payload(input);
    if (body.source !== undefined && body.source !== device.source) invalid('Source must match the registered device.');
    const readingId = clean(body.readingId ?? randomUUID(), 'reading ID', 64);
    if (!idPattern.test(readingId) || (body.deviceId !== undefined && body.deviceId !== deviceId)) invalid('Invalid reading or device ID.');
    const measured = measuredAt(body.measuredAt ?? body.timestamp);
    const values = fields.map(field => {
      const value = body[field];
      if (value == null) return null;
      const [min, max] = limits[field];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
        return invalid(field + ' must be a number from ' + min + ' to ' + max + '.');
      }
      return value;
    });
    if (values.every(v => v === null)) invalid('At least one sensor measurement is required.');
    return this.transaction(() => {
      const previous = this.db.prepare('SELECT ' + readingColumns + ' FROM iot_readings WHERE device_id=? AND reading_id=?')
        .get(deviceId, readingId);
      if (previous) {
        if (previous.measuredAt !== measured || fields.some((field, i) => previous[field] !== values[i])) {
          throw new IoTError(409, 'That reading ID belongs to a different sample.');
        }
        return { readingId, duplicate: true, receivedAt: previous.receivedAt };
      }
      const receivedAt = new Date().toISOString();
      const link = this.active('device_id', deviceId);
      const assignmentId = link && (!measured || measured >= link.startedAt) ? link.id : null;
      const quality = device.source === 'hardware' ? 'unverified' : 'simulated';
      this.db.prepare(`INSERT INTO iot_readings
        (device_id, assignment_id, reading_id, measured_at, received_at, source, quality, ` + columns +
        ') VALUES (?, ?, ?, ?, ?, ?, ?, ' + fields.map(() => '?').join(', ') + ')')
        .run(deviceId, assignmentId, readingId, measured, receivedAt, device.source, quality, ...values);
      return { readingId, duplicate: false, receivedAt };
    });
  }

  history(deviceId: string, count: number, assignmentId?: number) {
    const subset = assignmentId === undefined ? '' : ' AND assignment_id=?';
    return this.db.prepare('SELECT ' + readingColumns + ' FROM iot_readings WHERE device_id=?' + subset +
      ' ORDER BY COALESCE(measured_at, received_at) DESC, id DESC LIMIT ?')
      .all(deviceId, ...(assignmentId === undefined ? [] : [assignmentId]), count) as unknown as SoilTelemetryReading[];
  }

  private describe(info: NodeInfo, assignmentId?: number) {
    const telemetry = this.history(info.deviceId, 1, assignmentId)[0] ?? null;
    const lastPingTime = assignmentId === undefined
      ? this.db.prepare('SELECT received_at FROM iot_readings WHERE device_id=? ORDER BY id DESC LIMIT 1')
          .get(info.deviceId)?.received_at ?? null
      : telemetry?.receivedAt ?? null;
    const status = !telemetry ? 'standby' : Date.now() - Date.parse(telemetry.timestamp) > 300000 ? 'offline' : 'online';
    return { ...info, status, lastPingTime, telemetry };
  }

  private readonly select = `SELECT device_id AS deviceId, name, district AS locationDistrict,
    zone, protocol, firmware AS firmwareVersion, hardware AS hardwareChip, source FROM iot_devices`;

  node(id: string, assignmentId?: number) {
    const row = this.db.prepare(this.select + ' WHERE device_id=?').get(id);
    return row ? this.describe(row as unknown as NodeInfo, assignmentId) : null;
  }

  list() {
    return this.db.prepare(this.select + ' ORDER BY registered_at DESC').all().map(row => ({
      ...this.describe(row as unknown as NodeInfo),
      farmId: this.active('device_id', String(row.deviceId))?.farmId ?? null,
    }));
  }
}
