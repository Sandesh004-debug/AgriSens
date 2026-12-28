import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

export function parseCsvLine(line: string, strict = false): string[] {
  const cells: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const character = line[i];
    if (character === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (character === ',' && !inQuotes) {
      cells.push(cell);
      cell = '';
    } else {
      cell += character;
    }
  }

  if (strict && inQuotes) throw new Error('Unclosed quoted CSV field.');
  cells.push(cell);
  return cells;
}

export function readDatasetCsv(fileName: string): Record<string, string>[] {
  const candidates = [
    path.resolve(process.cwd(), 'datasets', fileName),
    path.resolve(process.cwd(), 'AgriSens', 'datasets', fileName),
    path.resolve(currentDir, '..', 'datasets', fileName),
    path.resolve(currentDir, '..', '..', 'datasets', fileName),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    throw new Error(`Required dataset file was not found: ${fileName} in candidates: ${candidates.join(', ')}`);
  }

  const content = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/);
  const headers = parseCsvLine(lines.shift() ?? '');

  return lines
    .filter((line) => line.length > 0)
    .map((line) => {
      const cells = parseCsvLine(line);
      return Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? '']));
    });
}
