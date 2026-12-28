import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const root = path.resolve(import.meta.dirname, '../..');
export const read = (file: string) => fs.readFileSync(path.join(root, file),'utf8');
export const digest = (file: string) => createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
export function check(file: string, expected: string) {
  assert.equal(digest(file), expected, 'Source changed. Review the data snapshot before retraining: ' + file);
}
export const data = (file: string) => JSON.parse(read('datasets/'+file));
export function rows<T>(file: string): T[] {
  return read('datasets/market-processed/'+file+'.ndjson').trim().split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x));
}
export function save(file: string, value: unknown, version: 'ML4'|'ML5'='ML4') {
  const out = path.join(root, 'ml/results',version);
  fs.mkdirSync(out,{recursive:true});
  const text = typeof value === 'string' ? value : JSON.stringify(value, (_,v) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v));
    return v instanceof Map ? { pairs: [...v] } : v;
  },file.endsWith('.gz') ? 0 : 2)+'\n';
  const dest = path.join(out,file);
  fs.writeFileSync(dest+'.tmp',file.endsWith('.gz') ? gzipSync(text) : text);
  fs.renameSync(dest+'.tmp',dest);
}
export function load(file: string, version: 'ML4'|'ML5'='ML4') {
  const out = path.join(root, 'ml/results',version);
  const content = fs.readFileSync(path.join(out,file));
  return JSON.parse((file.endsWith('.gz') ? gunzipSync(content) : content).toString(),
    (_,v)=> v && Array.isArray(v.pairs) ? new Map(v.pairs) : v);
}
export function group<T>(all: T[], key: (x:T)=>string) {
  const m = new Map<string,T[]>();
  for(const x of all) {
    const id = key(x);
    if(!m.has(id)) m.set(id,[]);
    m.get(id)!.push(x);
  }
  return m;
}
export const round = (v:number) => +v.toFixed(2);
export function mean(a:number[]) {
  assert.ok(a.length);
  return a.reduce((x,y)=>x+y,0)/a.length;
}
export function csv(table: (string|number)[][]) {
  return table.map(row=>row.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\n')+'\n';
}
