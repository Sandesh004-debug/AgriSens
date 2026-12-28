import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { IoTStore } from './iot_store';

const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agrisense-iot-'));
const key = randomBytes(32).toString('hex');
const password = randomBytes(16).toString('hex');
process.chdir(tmp);
process.env.NODE_ENV = 'production';
process.env.ADMIN_EMAIL = 'admin@example.test';
process.env.ADMIN_PASSWORD = password;
fs.mkdirSync('backend/data', { recursive: true });
fs.mkdirSync('datasets');
const accounts = ['a', 'b', 'shared', 'shared'].map((farmerId, i) => {
  const salt = randomBytes(16).toString('hex');
  const user = { id: 'u' + i, farmerId, role: 'farmer', name: 'Owner ' + i, email: 'owner' + i + '@example.test' };
  const farmer = { ...user, id: 'f' + i, phone: '', district: 'Kaski', region: 'Hills', farmName: 'Farm ' + i,
    landAreaRopani: 1, primaryCrops: [], status: 'active', registeredDate: '2026-02-01' };
  return { user, farmer, salt, passwordHash: scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex') };
});
const farms = ['a', 'b', 'shared'].map(farmerId => ({
  id: 'plot-' + farmerId, farmerId, name: 'Plot', location: '', province: '', district: 'Kaski', municipality: '',
  region: 'Hills', landArea: 1, landAreaUnit: 'Ropani', primaryCrops: [], isPrimary: true, createdAt: '', updatedAt: '',
}));
const workspace = { farms, crops: [], diary: [], tasks: [], predictions: [], notifications: [], priceAlerts: [] };
fs.writeFileSync('backend/data/farmer_accounts.json', JSON.stringify(accounts));
fs.writeFileSync('backend/data/farmer_workspace.json', JSON.stringify(workspace));
const { app, iot } = await import('../server');
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
assert(address && typeof address !== 'string');
const base = 'http://127.0.0.1:' + address.port + '/api';
async function call(url: string, status: number, cookie = '', body?: unknown, token = '', method = body ? 'POST' : 'GET') {
  const response = await fetch(base + url, {
    method, headers: { cookie, 'content-type': 'application/json', 'x-iot-api-key': token }, body: JSON.stringify(body),
  });
  const text = await response.text();
  assert(!text.includes(key) && !text.includes('key_hash') && !text.includes('apiKey'), 'Credential exposure');
  assert.equal(response.status, status, url + ' returned ' + response.status);
  return { ...JSON.parse(text), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
const login = async (email: string) => (await call('/auth/login', 200, '', { email, password })).cookie;
try {
  const admin = await login('admin@example.test');
  const alice = await login(accounts[0].user.email);
  const bob = await login(accounts[1].user.email);
  const register = '/iot/nodes/register';
  const device = { name: 'Field', deviceId: 'NODE-001', locationDistrict: 'Kaski', zone: 'Hills', source: 'wokwi', apiKey: key };
  await call(register, 401, '', device);
  await call(register, 403, alice, device);
  await call(register, 400, admin, { ...device, deviceId: '../abc' });
  await call(register, 409, admin, { ...device, deviceId: 'ESP32-SOIL-CHITWAN-01' });
  const created = await call(register, 201, admin, device);
  assert.equal(created.node.telemetry, null);
  assert.equal(created.node.status, 'standby');
  await call(register, 409, admin, device);
  const list = await call('/admin/iot/nodes', 200, admin);
  assert.equal(list.count, 1);
  assert.equal(list.farms.length, 2);
  const upload = '/iot/telemetry/NODE-001';
  const node = '/iot/nodes/NODE-001';
  const history = node + '/history';
  const link = node + '/assignment';
  const assign = (farmerId: string, status: number) => call(link, status, admin, { farmerId, farmId: 'plot-' + farmerId }, '', 'PUT');
  const sample = { deviceId: 'NODE-001', source: 'wokwi', readingId: 'sample-1', humidity: 0, airTemperature: 21.5, soilMoisture: 45, nitrogen: 95, phosphorus: 31, potassium: 29 };
  await call(upload, 400, '', { ...sample, deviceId: 'OTHER' }, key);
  await call(upload, 400, '', { ...sample, source: 'hardware' }, key);
  await call(upload, 401, '', sample);
  await call(upload, 401, '', sample, 'wrong');
  for (const bad of [{}, { humidity: 101 }, { humidity: '50' }, { nitrogen: -1 }, { ph: null }, { humidity: 1, measuredAt: 'invalid' }]) {
    await call(upload, 400, '', bad, key);
  }
  await call(upload, 200, '', { readingId: 'old', humidity: 0, measuredAt: '2024-01-01T00:00:00Z' }, key);
  assert.equal((await call(node, 200, admin)).node.status, 'offline');
  await assign('shared', 409);
  await assign('a', 200);
  await assign('b', 409);
  const soil = '/farmer/soil/plot-a';
  assert.equal((await call(soil, 200, alice)).reading, null);
  assert.equal((await call(upload, 200, '', sample, key)).duplicate, false);
  assert.equal((await call(upload, 200, '', sample, key)).duplicate, true);
  await call(upload, 409, '', { ...sample, humidity: 65 }, key);
  await call(history, 403, alice);
  await call(history + '?limit=501', 400, admin);
  assert.equal((await call(history, 200, admin)).readings.length, 2);
  await call(soil, 404, bob);
  const response = await call(soil, 200, alice);
  assert.equal(response.history.length, 1);
  assert.equal(response.device.status, 'online');
  assert.equal(response.reading.humidity, 0);
  assert.equal(response.reading.quality, 'simulated');
  assert.equal(response.reading.soilTemperature, null);
  assert.equal(response.reading.ph, null);
  assert.equal(response.reading.airTemperature, 21.5);
  assert.equal((await call('/farmer/farms', 200, alice)).farms[0].iotDeviceId, 'NODE-001');
  await call(link, 200, admin, undefined, '', 'DELETE');
  await assign('b', 200);
  assert.equal((await call(soil, 200, alice)).reading, null);
  assert.equal((await call('/farmer/soil/plot-b', 200, bob)).reading, null);
  await call(upload, 200, '', { readingId: 'sample-2', humidity: 71 }, key);
  assert.equal((await call('/farmer/soil/plot-b', 200, bob)).reading.nitrogen, null);
  assert.equal(fs.readFileSync('backend/data/farmer_workspace.json', 'utf8'), JSON.stringify(workspace));
  assert.equal(fs.readFileSync('backend/data/farmer_accounts.json', 'utf8'), JSON.stringify(accounts));
  console.log('PASS: registration, auth, input validation, duplicate suppression, assignment isolation, JSON preservation');
} finally {
  server.close();
  await once(server, 'close');
  iot.close();
}
const file = 'backend/data/iot.sqlite';
const reopened = new IoTStore();
assert.equal(reopened.list().length, 1);
assert.equal(reopened.active('farm_id', 'plot-b')?.deviceId, 'NODE-001');
assert.equal(reopened.history('NODE-001', 20).length, 3);
assert.equal(reopened.record('NODE-001', key, { readingId: 'sample-2', humidity: 71 }).duplicate, true);
reopened.close();
const db = new DatabaseSync(file, { readOnly: true });
assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok');
assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
db.close();
assert(!fs.readFileSync(file).includes(key));
process.chdir(root);
await fs.promises.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
console.log('PASS: persistence across reopen, key verification, SQLite integrity and foreign keys');
