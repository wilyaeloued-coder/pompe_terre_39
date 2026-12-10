import assert from 'node:assert/strict';
import { addDecimal, decimalToString, parseDecimal } from '../src/core/decimal.mjs';
import { validateImport } from '../src/import/validation.mjs';

assert.equal(decimalToString(addDecimal([parseDecimal('0.1'), parseDecimal('0.2')])), '0.3');
assert.equal(decimalToString(addDecimal(['49054.645', '30790.100000'])), '79844.745');
assert.equal(decimalToString(addDecimal(['١٠٫٢٥', '۰.۷۵'])), '11');

const checked = validateImport([
  { plate: '00123', date: '2026-11-24', destination: 'وهران', quantity: '10.20' },
  { plate: '00123', date: '2026-11-25', destination: 'الجزائر', quantity: '11' },
  { plate: '00123', date: '2026-11-24', destination: 'وهران', quantity: '10.20' },
  { plate: '00123', date: '2026-11-24', destination: 'سطيف', quantity: '12' },
  { plate: '', date: '2026-11-24', destination: 'وهران', quantity: '2' }
]);
assert.equal(checked.accepted.length, 2);
assert.equal(checked.duplicates.length, 1);
assert.equal(checked.conflicts.length, 1);
assert.equal(checked.invalid.length, 1);
assert.equal(checked.totals.acceptedQuantity, '21.2');
console.log('core.test.mjs: passed');
