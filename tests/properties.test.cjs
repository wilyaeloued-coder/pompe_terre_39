const assert = require('node:assert/strict');
const fc = require('fast-check');
const engine = require('../audit-engine.js');

const decimalArb = fc.record({
  coefficient: fc.bigInt({min: 1n, max: 999999999999999999999999999999n}),
  scale: fc.integer({min: 0, max: 12})
}).map(({coefficient, scale}) => {
  const digits = coefficient.toString().padStart(scale + 1, '0');
  return {coefficient, scale, text: scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits};
});
const exactFrom = (coefficient, scale) => {
  const negative = coefficient < 0n;
  const digits = (negative ? -coefficient : coefficient).toString().padStart(scale + 1, '0');
  return (negative ? '-' : '') + (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits);
};
const arbitraryPlate = fc.array(fc.integer({min: 0, max: 9}), {minLength: 8, maxLength: 60});
const arabicIndic = s => s.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const dateArb = fc.record({
  year: fc.integer({min: 2020, max: 2035}),
  month: fc.integer({min: 1, max: 12}),
  day: fc.integer({min: 1, max: 27})
}).map(({year, month, day}) => `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`);

(async () => {
  await fc.assert(fc.asyncProperty(arbitraryPlate, fc.array(fc.constantFrom('-', ' ', '.', '/', '،'), {minLength: 0, maxLength: 59}), async (digits, separators) => {
    const raw = digits.join('');
    const split = [...raw].map((d, i) => d + (separators[i] || '')).join('');
    assert.equal(engine.normalizePlate(split), raw);
    assert.equal(engine.normalizePlate(arabicIndic(split)), raw);
    assert.equal(engine.normalizePlate(`  ${raw.slice(0, Math.ceil(raw.length/2))} - ${raw.slice(Math.ceil(raw.length/2))} `), raw);
  }), {numRuns: 2500});
  console.log('PASS fast-check: 2,500 plate formatting/long-number/leading-zero cases');

  await fc.assert(fc.asyncProperty(fc.array(decimalArb, {minLength: 1, maxLength: 16}), async values => {
    const scale = Math.max(...values.map(v => v.scale));
    const coefficient = values.reduce((sum, v) => sum + v.coefficient * (10n ** BigInt(scale - v.scale)), 0n);
    assert.equal(engine.sumDecimal(values.map(v => v.text)).exact, exactFrom(coefficient, scale));
  }), {numRuns: 2500});
  console.log('PASS fast-check: 2,500 exact decimal sum and large-coefficient cases');

  await fc.assert(fc.asyncProperty(arbitraryPlate, dateArb, async (digits, date) => {
    const raw = digits.join('');
    const variant = raw.length < 2 ? `${raw} - ` : `${raw.slice(0, -1)} - ${raw.slice(-1)}`;
    const [y,m,d] = date.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1, d < 28 ? d + 1 : d - 1)).toISOString().slice(0,10);
    assert.equal(engine.duplicateKey(raw, date), engine.duplicateKey(variant, date));
    assert.notEqual(engine.duplicateKey(raw, date), engine.duplicateKey(variant, next));
    assert.equal(engine.duplicateKey(raw, '2026-02-30'), null);
  }), {numRuns: 2000});
  console.log('PASS fast-check: 2,000 normalized plate/date duplicate-key cases');

  await fc.assert(fc.asyncProperty(arbitraryPlate, dateArb, decimalArb, fc.integer({min: 1, max: 999999}), async (digits, date, q1, delta) => {
    const plate = digits.join(''), weight1 = q1.text;
    const weight2 = exactFrom(q1.coefficient + BigInt(delta) * (10n ** BigInt(q1.scale)), q1.scale);
    const rows = [
      {plate, date, dest:'الوادي', qty:weight1},
      {plate:plate.length < 2 ? `${plate}.` : `${plate.slice(0, -1)}.${plate.slice(-1)}`, date, dest:'ورقلة', qty:weight2}
    ];
    const a = engine.audit(rows);
    assert.equal(a.eligible, 2);
    assert.equal(a.sameDayDuplicates.length, 1);
    assert.equal(a.sameDayDuplicates[0].conflict, true);
    assert.equal(a.sameDayDuplicates[0].differentDestination, true);
    assert.equal(a.sameDayDuplicates[0].differentWeight, true);
  }), {numRuns: 2000});
  console.log('PASS fast-check: 2,000 same-day conflict-retention cases');

  await fc.assert(fc.asyncProperty(fc.array(fc.record({plate: fc.option(fc.string({maxLength: 30}), {nil: ''}), date: fc.constant('2026-02-30'), dest: fc.option(fc.string({maxLength: 20}), {nil: ''}), qty: fc.option(fc.string({maxLength: 16}), {nil: ''})}), {minLength: 1, maxLength: 8}), async partial => {
    const a = engine.audit(partial);
    assert.equal(a.eligible, 0);
    assert.equal(a.excluded.length, partial.length);
    assert.equal(a.total, '0');
  }), {numRuns: 1000});
  console.log('PASS fast-check: 1,000 incomplete/malformed data cases');

  console.log('PASS fast-check: 10,000 generated cases total');
})().catch(error => { console.error(error); process.exit(1); });
