import assert from 'node:assert/strict';
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  formatLocalizedPrice,
  normalizeLanguage,
  translateText,
} from './language';
import { TRANSLATIONS } from './translations';

// 1. Language code normalization (supports ISO 'en'/'ne' and legacy 'np')
assert.equal(normalizeLanguage('en'), 'en');
assert.equal(normalizeLanguage('ne'), 'ne');
assert.equal(normalizeLanguage('np'), 'ne');
assert.equal(normalizeLanguage(undefined), null);
assert.equal(normalizeLanguage('fr'), null);

// 2. Helper translation selector
assert.equal(translateText('en', 'Hello', 'नमस्ते'), 'Hello');
assert.equal(translateText('ne', 'Hello', 'नमस्ते'), 'नमस्ते');

// 3. Locale-aware number, price, and date formatting
assert.equal(formatLocalizedPrice(1250, 'en'), 'Rs 1,250');
assert(formatLocalizedPrice(1250, 'ne').startsWith('रु '));
assert.equal(formatLocalizedNumber(Number.NaN, 'en'), '—');
assert(formatLocalizedDate('2026-12-28', 'en').includes('2026'));
assert.equal(formatLocalizedDate('not-a-date', 'en'), 'not-a-date');

// 4. Exact 1:1 translation key parity & non-empty values between English and Nepali
const enKeys = Object.keys(TRANSLATIONS.en).sort();
const neKeys = Object.keys(TRANSLATIONS.ne).sort();
assert.deepEqual(neKeys, enKeys, 'English and Nepali translation dictionaries must have identical keys');

for (const key of enKeys as Array<keyof typeof TRANSLATIONS.en>) {
  assert(
    TRANSLATIONS.en[key].trim().length > 0,
    `English translation key "${key}" must not be empty`,
  );
  assert(
    TRANSLATIONS.ne[key].trim().length > 0,
    `Nepali translation key "${key}" must not be empty`,
  );
}

console.log(`✓ Language & i18n tests passed (${enKeys.length} synced EN/NE keys).`);
