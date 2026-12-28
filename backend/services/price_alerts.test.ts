import assert from 'node:assert/strict';
import { isMarketObservationFresh, isPriceAlertConditionMet } from './price_alerts';

const now = Date.parse('2026-12-27T00:00:00.000Z');

assert.equal(isMarketObservationFresh('2026-12-20', now), true);
assert.equal(isMarketObservationFresh('2026-12-19', now), false);
assert.equal(isMarketObservationFresh('2026-12-28', now), false);
assert.equal(isMarketObservationFresh('not-a-date', now), false);

assert.equal(isPriceAlertConditionMet('rises_above', 100, 101), true);
assert.equal(isPriceAlertConditionMet('rises_above', 100, 100), false);
assert.equal(isPriceAlertConditionMet('drops_below', 100, 99), true);
assert.equal(isPriceAlertConditionMet('drops_below', 100, 100), false);
assert.equal(isPriceAlertConditionMet('selling_window', 0, 100, 'POTENTIALLY_FAVORABLE'), true);
assert.equal(isPriceAlertConditionMet('selling_window', 0, 100, 'INSUFFICIENT_EVIDENCE'), false);
