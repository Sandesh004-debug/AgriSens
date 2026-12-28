import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { CROP_FEATURES, CROP_SCHEMA, regions } from '../../frontend/src/data/crop_contract';
import { CORE_30_SET, featureRanges, getCropFamily, parseCropCsv, sourceFile, stratify, type CropRow } from '../../ml/crop_recommendation/crop_dataset';

const csv = fs.readFileSync(sourceFile);
const { samples, duplicates } = parseCropCsv(csv.toString('utf8'));
const labels = [...new Set(samples.map(s => s.label))].sort();
const groups = [...new Set(labels.map(getCropFamily))].sort();
const core = samples.filter(row => CORE_30_SET.has(getCropFamily(row.label)));
const dictionary = labels.map(label => {
  const rows = samples.filter(s=>s.label === label);
  const group = getCropFamily(label);
  return { rawLabel: rows[0].rawLabel, label, group, core30: CORE_30_SET.has(group),
    needsReview: group === 'clive', rows: rows.length,
    byRegion: Object.fromEntries(regions.map(r=>[r,rows.filter(s=>s.region===r).length])) };
});

function plan(rows: CropRow[], grouped: boolean) {
  const { train,test } = stratify(rows, row => grouped ? getCropFamily(row.label) : row.label);
  return { train: train.map(row=>row.sourceRow), test: test.map(row=>row.sourceRow) };
}
const splits = { full: plan(samples,false), grouped: plan(samples,true), core30: plan(core,true) };
const manifest = {
  schema: CROP_SCHEMA, source: path.basename(sourceFile),
  sha256: createHash('sha256').update(csv).digest('hex'),
  provenance: 'Supplied local CSV. Collection method, field locations, sampling dates, NPK units and rainfall period undocumented.',
  rows: samples.length, exactLabels: labels.length, reportingGroups: groups.length,
  reviewedSpellingChanges: dictionary.filter(d=>d.label !== d.rawLabel.replace(/\s*\(/g,' (')).length,
  singleRegionLabels: dictionary.filter(d=>Object.values(d.byRegion).filter(n=>n>0).length===1).length,
  duplicates, numericFeatures: CROP_FEATURES, observed: featureRanges(samples), categoricalFeature: 'region',
  regions: regions.map(region=>{
    const subset = samples.filter(row=>row.region===region);
    return { region, rows: subset.length, labels: new Set(subset.map(r=>r.label)).size, observed: featureRanges(subset) };
  }),
  limitations: [
    'The model uses region as a gate and prior. Region may identify labels in this sample.',
    'The holdouts are stratified by label and region. No field or date IDs exist for independent field or temporal testing.',
    'Clive is an unresolved source name. No species or cultivation advice is inferred.',
    'District, altitude, soil texture, season and irrigation are context only.',
  ],
};
const output = path.resolve(path.dirname(sourceFile),'crop-processed');
fs.mkdirSync(output,{recursive:true});
function publish(name:string, text:string) {
  const target = path.join(output,name);
  const tmp = target + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp,text+'\n',{flag:'wx'});
  fs.renameSync(tmp,target);
}
publish('crop-features.ndjson',samples.map(row=>JSON.stringify({
  sourceRow:row.sourceRow, region:row.region,
  ...Object.fromEntries(CROP_FEATURES.map(({key},i)=>[key,row.features[i]])),
})).join('\n'));
publish('crop-labels.ndjson',samples.map(({sourceRow,label,rawLabel})=>JSON.stringify({
  sourceRow, rawLabel, label, group:getCropFamily(label),
})).join('\n'));
publish('label-dictionary.json',JSON.stringify(dictionary,null,2));
publish('holdouts.json',JSON.stringify(splits));
publish('manifest.json',JSON.stringify(manifest,null,2));
console.log({rows:samples.length,labels:labels.length,groups:groups.length,coreGroups:new Set(core.map(r=>getCropFamily(r.label))).size,
  singleRegionLabels:manifest.singleRegionLabels,duplicates:duplicates.length,
  holdouts:Object.fromEntries(Object.entries(splits).map(([key,s])=>[key,[s.train.length,s.test.length]]))});
