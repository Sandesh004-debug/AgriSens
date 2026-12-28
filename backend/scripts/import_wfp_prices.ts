import fs from 'node:fs';
import path from 'node:path';
import { originalRetailPath, runtimeRetailPath, retailRows } from '../services/retail_prices';
import { WFP_HDX_CSV_URL } from '../services/market_sources';

// Explicit --fetch or a local file replaces only the active retail snapshot.
// Never write to a supplied dataset or the wholesale ledger.
const arg = process.argv[2];
let input: Buffer;
if (arg === '--fetch') {
  const response = await fetch(WFP_HDX_CSV_URL, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('WFP download failed with HTTP ' + response.status);
  input = Buffer.from(await response.arrayBuffer());
} else {
  input = fs.readFileSync(arg ?? originalRetailPath);
}
fs.mkdirSync(path.dirname(runtimeRetailPath), { recursive: true });
const staged = runtimeRetailPath + '.' + process.pid + '.tmp';
fs.writeFileSync(staged, input, { flag: 'wx' });
try {
  const rows = retailRows(staged);
  if (fs.existsSync(runtimeRetailPath)) {
    fs.copyFileSync(runtimeRetailPath, runtimeRetailPath + '.' + Date.now() + '.bak', fs.constants.COPYFILE_EXCL);
  }
  fs.renameSync(staged, runtimeRetailPath);
  console.log('Validated', rows.length, 'monthly retail prices at', runtimeRetailPath);
} finally {
  if (fs.existsSync(staged)) fs.unlinkSync(staged);
}
