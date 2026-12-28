import React, { useEffect, useState } from 'react';
import type { IoTSensorNode, SoilTelemetryReading } from '../types';

export type FarmOption = { farmId: string; farmerId: string; name: string; district: string };
export const measurement = (value?: number | null, unit = '') => value == null ? '—' : String(value) + unit;
const field = 'rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm min-w-0';
const button = 'rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok || data.success !== true) throw new Error(data.error || 'Sensor request failed.');
  return data;
}

export function ReadingHistory({ rows }: { rows: SoilTelemetryReading[] }) {
  if (!rows.length) return <p className="text-sm text-stone-600">No readings yet.</p>;
  return <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
    <table className="w-full whitespace-nowrap text-left text-sm">
      <thead className="bg-stone-50 text-stone-600"><tr>
        {['Sample time', 'Source', 'Humidity', 'Air', 'Moisture', 'Soil temp.', 'N / P / K', 'pH'].map(label =>
          <th key={label} className="p-3">{label}</th>)}
      </tr></thead>
      <tbody>{rows.map(r => <tr key={r.readingId} className="border-t border-stone-100">
        <td className="p-3">{new Date(r.timestamp).toLocaleString()}{!r.measuredAt && ' (received)'}</td>
        <td className="p-3">{r.source}</td><td className="p-3">{measurement(r.humidity, '%')}</td>
        <td className="p-3">{measurement(r.airTemperature, ' °C')}</td><td className="p-3">{measurement(r.soilMoisture, '%')}</td>
        <td className="p-3">{measurement(r.soilTemperature, ' °C')}</td>
        <td className="p-3">{[r.nitrogen, r.phosphorus, r.potassium].map(v => measurement(v)).join(' / ')}</td>
        <td className="p-3">{measurement(r.ph)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function SensorTools({ nodes, farms, refresh }: {
  nodes: IoTSensorNode[]; farms: FarmOption[]; refresh: () => Promise<void>;
}) {
  const [credentials, setCredentials] = useState<{ id: string; key: string } | null>(null);
  const [selected, setSelected] = useState('');
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<SoilTelemetryReading[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyError, setHistoryError] = useState('');
  const device = nodes.find(n => n.deviceId === selected);
  const id = device?.deviceId;
  const latest = device?.telemetry?.readingId;

  useEffect(() => {
    setRows([]);
    setHistoryError('');
    if (!id) return;
    let active = true;
    void request('/api/iot/nodes/' + id + '/history?limit=20')
      .then(data => { if (active) setRows(data.readings); })
      .catch(e => { if (active) setHistoryError(e.message); });
    return () => { active = false; };
  }, [id, latest, device?.farmId, revision]);

  async function perform(work: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    setError('');
    try { await work(); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Request failed.'); }
    finally { setBusy(false); }
  }

  function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    const apiKey = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
    void perform(async () => {
      const { node } = await request('/api/iot/nodes/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, apiKey, firmwareVersion: body.source === 'wokwi' ? 'wokwi-1' : 'unspecified' }),
      });
      setCredentials({ id: node.deviceId, key: apiKey });
      setSelected(node.deviceId);
      form.reset();
    });
  }

  return <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5">
    <h3 className="font-bold text-stone-900">Register a sensor</h3>
    <p className="text-sm text-stone-600">For the included Wokwi sketch use NODE-001 and Wokwi ESP32. Choose your district and region before registering.</p>
    <form onSubmit={register} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <input name="deviceId" defaultValue={nodes.length === 0 ? "NODE-001" : ""} aria-label="Device ID" className={field} required maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9_\-]*" placeholder="Device ID (NODE-001)" />
      <input name="name" aria-label="Device name" className={field} required maxLength={100} placeholder="Device name" />
      <input name="locationDistrict" aria-label="District" className={field} required maxLength={80} placeholder="District" />
      <select name="zone" aria-label="Region" required className={field}><option value="">Choose region</option><option>Terai</option><option>Hills</option><option>Mountains</option></select>
      <select name="source" aria-label="Source" className={field}>
        <option value="wokwi">Wokwi ESP32</option><option value="hardware">Physical sensor</option><option value="simulator">Browser simulator</option>
      </select>
      <button className={button} disabled={busy || !!credentials}>Register device</button>
    </form>
    {credentials && <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
      <p>Save this key privately for {credentials.id}. It appears only once. Keep it out of shared Wokwi code.</p>
      <code className="block break-all select-all">{credentials.key}</code>
      <button type="button" className={button} onClick={() => setCredentials(null)}>I saved the key</button>
    </div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {nodes.length > 0 && <select value={selected} disabled={busy} aria-label="Manage device" className={field + ' w-full'}
      onChange={e => { setSelected(e.target.value); setNotice(''); setError(''); }}>
      <option value="">Choose a device for linking, upload or history</option>
      {nodes.map(node => <option key={node.deviceId} value={node.deviceId}>{node.name} · {node.deviceId} · {node.source}</option>)}
    </select>}
    {device && <div key={id} className="space-y-4">
      <form className="flex flex-wrap items-center gap-3" onSubmit={event => {
        event.preventDefault();
        const farm = farms.find(f => f.farmId === new FormData(event.currentTarget).get('farmId'));
        if (device.farmId && !window.confirm('End this link? The farmer will lose access to its readings.')) return;
        void perform(async () => {
          await request('/api/iot/nodes/' + id + '/assignment', device.farmId ? { method: 'DELETE' } : {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(farm),
          });
          setNotice(device.farmId ? 'Device unlinked.' : 'Farm linked. New readings will appear on the farmer dashboard.');
        });
      }}>
        {device.farmId ? <span className="text-sm">Linked farm · {device.farmId}</span> :
          <select name="farmId" required className={field} aria-label="Choose farm">
            <option value="">Only farms with a unique owner appear here</option>
            {farms.map(f => <option value={f.farmId} key={f.farmId}>{f.name} · {f.district} · {f.farmerId}</option>)}
          </select>}
        <button className={button} disabled={busy || (!device.farmId && !farms.length)}>{device.farmId ? 'Unlink farm' : 'Link farm'}</button>
      </form>
      {device.source === 'wokwi' && <form className="grid gap-2 rounded-xl bg-stone-50 p-4" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        void perform(async () => {
          const sample = JSON.parse(String(values.get('sample')));
          if (!sample?.readingId) throw new Error('Paste a complete sample with its readingId.');
          const result = await request('/api/iot/telemetry/' + id, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-iot-api-key': String(values.get('key')).trim() },
            body: JSON.stringify(sample),
          });
          setRevision(n => n + 1);
          setNotice(result.duplicate ? 'This reading was already saved.' : 'Wokwi reading saved.');
          form.reset();
        });
      }}>
        <label className="text-sm font-semibold" htmlFor="sample">Paste one JSON line from the Wokwi Serial Monitor</label>
        <textarea className={field} required name="sample" id="sample" rows={3} />
        <input type="password" className={field} required name="key" autoComplete="off" placeholder="Device key" aria-label="Device key" />
        <button className={button} disabled={busy}>Save Wokwi reading</button>
      </form>}
      <div className="flex items-center justify-between">
        <h4 className="font-semibold">Recent device readings</h4>
        <button type="button" className="text-sm font-semibold text-emerald-800" onClick={() => setRevision(n => n + 1)}>Refresh history</button>
      </div>
      {historyError ? <p role="alert">{historyError}</p> : <ReadingHistory rows={rows} />}
    </div>}
  </div>;
}
