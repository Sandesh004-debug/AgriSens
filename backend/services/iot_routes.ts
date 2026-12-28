import { Router, type RequestHandler } from 'express';
import type { AppUser, FarmerFarm, FarmerRecord } from '../../frontend/src/types';
import { INITIAL_IOT_NODES as demos } from '../../frontend/src/data/mock_iot_auth';
import { IoTError, IoTStore } from './iot_store';

type Registry = { users: AppUser[]; farmers: FarmerRecord[]; farms: FarmerFarm[] };

export function createIoT(store: IoTStore, admin: RequestHandler, registry: () => Registry) {
  const routes = Router();

  // A shared legacy farmer ID cannot authorize a link. Recheck ownership on each read.
  function ownerOf(farm: FarmerFarm) {
    const { users, farmers, farms } = registry();
    const owners = users.filter(u => u.role === 'farmer' && u.farmerId === farm.farmerId);
    const records = farmers.filter(f => f.farmerId === farm.farmerId);
    if (owners.length !== 1 || records.length !== 1 || records[0].status !== 'active' ||
        records[0].email.toLowerCase() !== owners[0].email.toLowerCase() ||
        farms.filter(f => f.id === farm.id).length !== 1 || farm.iotDeviceId) return null;
    return owners[0];
  }

  function linkFor(farm: FarmerFarm, user: AppUser | null) {
    const link = store.active('farm_id', farm.id);
    return user && link && link.farmerId === farm.farmerId && link.userId === user.id &&
      ownerOf(farm)?.id === user.id ? link : null;
  }

  routes.get(['/iot/nodes', '/admin/iot/nodes'], admin, (_req, res) => {
    const nodes = store.list();
    const farms = registry().farms.flatMap(farm => ownerOf(farm) && !store.active('farm_id', farm.id)
      ? [{ farmId: farm.id, name: farm.name, district: farm.district, farmerId: farm.farmerId }] : []);
    res.json({ success: true, count: nodes.length, nodes, farms, demos });
  });

  routes.get('/iot/nodes/:deviceId', admin, (req, res) => {
    const node = store.node(req.params.deviceId) ?? demos.find(n => n.deviceId === req.params.deviceId);
    if (!node) throw new IoTError(404, 'Unknown device.');
    res.json({ success: true, node });
  });

  routes.post('/iot/nodes/register', admin, (req, res) => {
    const { farms, users } = registry();
    const node = store.register(req.body, id => demos.some(n => n.deviceId === id) ||
      farms.some(f => f.iotDeviceId === id) || users.some(u => u.iotDeviceId === id));
    res.status(201).json({ success: true, node });
  });

  routes.put('/iot/nodes/:deviceId/assignment', admin, (req, res) => {
    const farm = registry().farms.find(f => f.id === req.body?.farmId);
    const owner = farm && ownerOf(farm);
    if (!farm || !owner || req.body.farmerId !== farm.farmerId) {
      throw new IoTError(409, 'A unique active account and an unlinked farm are required.');
    }
    store.assign(req.params.deviceId, { farmId: farm.id, farmerId: farm.farmerId, userId: owner.id });
    res.json({ success: true });
  });

  routes.delete('/iot/nodes/:deviceId/assignment', admin, (req, res) => {
    store.assign(req.params.deviceId, null);
    res.json({ success: true });
  });

  routes.get('/iot/nodes/:deviceId/history', admin, (req, res) => {
    const limit = Number(req.query.limit ?? 50);
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new IoTError(400, 'Use a limit from 1 to 500.');
    if (!store.node(req.params.deviceId)) throw new IoTError(404, 'Unknown device.');
    res.json({ success: true, readings: store.history(req.params.deviceId, limit) });
  });

  routes.post('/iot/telemetry/:deviceId', (req, res) => {
    const receipt = store.record(req.params.deviceId, req.header('x-iot-api-key'), req.body);
    res.json({ success: true, ...receipt });
  });

  return { routes, linkFor };
}
