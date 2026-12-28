// Offline checks. Import only data modules, never the server or the recommender.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { CROP_FEATURES, cropVector, cropWeather, parseCropRequest, soilTypes } from '../../frontend/src/data/crop_contract';
import { NEPAL_DISTRICT_PRESETS } from '../../frontend/src/data/nepal_agronomy';
import { canonicalCrop, CORE_30_SET, getCropFamily, loadCropData, parseCropCsv, profileKey,
  sourceFile, stratify, supportWarnings } from './crop_dataset';

const input = {
  nitrogen:0, phosphorus:10, potassium:25, temperature:28, humidity:61, ph:6.4, rainfall:90,
  region:'Hills', soilType:'Silty', season:'Rabi (Winter)', irrigation:'Rainfed Only',
};
const expected = [0,10,25,28,61,6.4,90];
const api = parseCropRequest({...input, label:'Rice', soilMoisture:99});
assert.deepEqual(cropVector(api),expected);
assert.equal(api.mode,'all102');
assert.ok(!('label' in api) && !('soilMoisture' in api));
for (const soilType of soilTypes) {
  assert.deepEqual(cropVector(parseCropRequest({...input,soilType,altitudeMeters:1000,mode:'core30'})),expected);
}
for (const preset of Object.values(NEPAL_DISTRICT_PRESETS)) {
  const {n,p,k,ph} = preset.defaultNPK;
  parseCropRequest({...input,nitrogen:n,phosphorus:p,potassium:k,ph,region:preset.region,soilType:preset.predominantSoil,
    temperature:preset.avgTemp,humidity:preset.avgHumidity});
}
for (const {key,min,max} of CROP_FEATURES) {
  for (const n of [min,max]) assert.equal(parseCropRequest({...input,[key]:n})[key],n);
  for (const bad of [min-0.001,max+1,'',null,undefined,NaN,Infinity,'25',false,[]]) {
    assert.throws(()=>parseCropRequest({...input,[key]:bad}), new RegExp(key));
  }
}
for (const invalid of [null,{},[],{...input,region:'Mountain'},{...input,mode:'other'},
  {...input,soilType:['Silty']},{...input,irrigation:null},{...input,season:'Kharif'},{...input,district:1}]) {
  assert.throws(()=>parseCropRequest(invalid));
}
assert.deepEqual(cropWeather(27,65,0),{temperature:27,humidity:65,rain7dMm:0});
assert.equal(cropWeather(27,65,undefined).rain7dMm,null);
assert.throws(()=>cropWeather(-5,65,0));
assert.equal(parseCropRequest({...input,...cropWeather(28,61,45)}).rainfall,90);

const header='label,region,K,ph,humidity,temperature,N,P,rainfall';
const record='Red Cabbbage,Hills,25,6.4,61,28,0,10,90';
const csv=(...rows:string[])=>[header,...rows].join('\n');
const sample=parseCropCsv(csv(record,record));
assert.deepEqual(sample.samples[0].features,expected);
assert.equal(sample.samples[0].label,'Red Cabbage');
assert.deepEqual(sample.duplicates,[{sourceRow:3,originalRow:2}]);
assert.throws(()=>parseCropCsv(csv(record,record.replace('Red Cabbbage','Rice'))),/Conflicting/);
for (const row of [record.replace(',0,',', ,'),record.replace('Hills','Hill'),record.replace('25','0x19'),
  record.replace('6.4','NaN'),record.replace(',61,',',105,'),record+',extra',record.slice(record.indexOf(','))]) {
  assert.throws(()=>parseCropCsv(csv(row)),/row 2/);
}
assert.throws(()=>parseCropCsv(csv(record).replace(',ph,',',K,')));
assert.equal(getCropFamily('Brocauli'),'broccoli');
assert.equal(getCropFamily('Cauli Local(Jyapu)'),'cauliflower');
assert.equal(getCropFamily('Cow pea(Long)'),getCropFamily('Cowpea(Short)'));
assert.equal(getCropFamily('Raddish White(Hybrid)'),'radish');
assert.equal(getCropFamily('Red Cabbbage'),'cabbage');
assert.equal(getCropFamily('Clive Dry'),'clive');
assert.equal(profileKey('Onion Green'),undefined);
assert.equal(profileKey('Tomato Small(Tunnel)'),'tomato');
assert.equal(profileKey('Sweet Potato'),'sweet potato');
assert.notEqual(profileKey('Garlic Green'),'garlic');

const {samples,duplicates}=loadCropData();
assert.equal(samples.length,10200);
assert.equal(duplicates.length,0);
assert.equal(new Set(samples.map(r=>r.label)).size,102);
assert.equal(new Set(samples.map(r=>getCropFamily(r.label))).size,74);
assert.equal(new Set(samples.map(r=>r.features.join('|'))).size,10200);
assert.ok(supportWarnings({...api,phosphorus:190},samples).some(w=>w.includes('phosphorus')));
const root=path.join(path.dirname(sourceFile),'crop-processed');
const json=(name:string)=>JSON.parse(fs.readFileSync(path.join(root,name+'.json'),'utf8'));
const rows=(name:string)=>fs.readFileSync(path.join(root,name+'.ndjson'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
const manifest=json('manifest');
assert.equal(manifest.sha256,createHash('sha256').update(fs.readFileSync(sourceFile)).digest('hex'));
const features=rows('crop-features'), labels=rows('crop-labels');
assert.equal(features.length,samples.length);
assert.equal(labels.length,samples.length);
for (const [i,s] of samples.entries()) {
  assert.equal(canonicalCrop(s.label),s.label);
  assert.deepEqual(labels[i],{sourceRow:s.sourceRow,rawLabel:s.rawLabel,label:s.label,group:getCropFamily(s.label)});
  assert.deepEqual(Object.keys(features[i]),['sourceRow','region',...CROP_FEATURES.map(f=>f.key)]);
  assert.equal(features[i].sourceRow,s.sourceRow);
  assert.equal(features[i].region,s.region);
  assert.deepEqual(cropVector(parseCropRequest({...input,...features[i]})),s.features);
}
const splits=json('holdouts');
for (const mode of ['full','grouped','core30']) {
  const group=(s: typeof samples[number])=>mode==='full'?s.label:getCropFamily(s.label);
  const selected=mode==='core30'?samples.filter(r=>CORE_30_SET.has(group(r))):samples;
  const {train,test}=stratify(selected,group);
  assert.equal(test.length,mode==='core30'?750:2026);
  assert.equal(train.length+test.length,selected.length);
  assert.deepEqual(splits[mode],{train:train.map(s=>s.sourceRow),test:test.map(s=>s.sourceRow)});
  const seen=new Set(train.map(s=>s.features.join('|')));
  const groups=new Set(train.map(s=>s.region+'|'+group(s)));
  assert.ok(test.every(s=>!seen.has(s.features.join('|')) && groups.has(s.region+'|'+group(s))));
}
console.log('Verified all 10,200 crop vectors, labels, API bounds, presets, weather and three holdouts without model calls.');
