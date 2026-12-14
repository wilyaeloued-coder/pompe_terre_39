const assert = require('node:assert/strict');
const engine = require('../data-integrity-engine.js');

const row = (id, plate, date, dest = 'الوادي', qty = '10', price = '72') => ({id, plate, date, dest, qty, price});
const inspect = rows => engine.inspect(rows);

const exact = [row('a', '01234 - 224 - 39', '2026-11-21'), row('b', '0123422439', '2026-11-21')];
const exactResult = inspect(exact);
assert.equal(exactResult.statuses[0].status, engine.STATUS.VALID);
assert.equal(exactResult.statuses[1].status, engine.STATUS.DUPLICATE);
assert.equal(exactResult.officialRecords.length, 1);
assert.equal(exactResult.counts.duplicate, 1);
assert.equal(exact.length, 2, 'duplicate records must be retained');
console.log('PASS integrity: exact same-day duplicate is retained but counted once');

const differentDay = inspect([row('a', '01234.224.39', '2026-11-21'), row('b', '0123422439', '2026-11-22')]);
assert.deepEqual(differentDay.statuses.map(x => x.status), [engine.STATUS.VALID, engine.STATUS.VALID]);
assert.equal(differentDay.officialRecords.length, 2);
console.log('PASS integrity: same truck number is allowed on different days');

const quantityConflict = inspect([row('a', '0123422439', '2026-11-21', 'الوادي', '10'), row('b', '01234-224-39', '2026-11-21', 'الوادي', '11')]);
assert.deepEqual(quantityConflict.statuses.map(x => x.status), [engine.STATUS.CONFLICT, engine.STATUS.CONFLICT]);
assert.equal(quantityConflict.officialRecords.length, 0);
assert.equal(quantityConflict.issues.length, 2);
console.log('PASS integrity: quantity conflict excludes both records without deleting either');

const destinationConflict = inspect([row('a', '0123422439', '2026-11-21', 'الوادي', '10'), row('b', '01234 224 39', '2026-11-21', 'ورقلة', '10')]);
assert.ok(destinationConflict.statuses.every(x => x.status === engine.STATUS.CONFLICT));
assert.equal(destinationConflict.officialRecords.length, 0);
console.log('PASS integrity: destination conflict excludes both records');

const unresolvedReview = inspect([row('review-a', '0123422439', '2026-12-01', 'الوادي', '10'), row('review-b', '01234-224-39', '2026-12-01', 'ورقلة', '12')]);
assert.equal(unresolvedReview.officialRecords.length, 0);
const reviewKey = unresolvedReview.statuses[0].key;
const confirmedReview = inspect([
  {...row('review-a', '0123422439', '2026-12-01', 'الوادي', '10'), reviewDecision: 'CONFIRMED_DIFFERENCE', reviewGroupKey: reviewKey},
  {...row('review-b', '01234-224-39', '2026-12-01', 'ورقلة', '12'), reviewDecision: 'CONFIRMED_DIFFERENCE', reviewGroupKey: reviewKey}
]);
assert.equal(confirmedReview.counts.reviewed, 2);
assert.equal(confirmedReview.officialRecords.length, 2);
assert.equal(confirmedReview.issues.length, 0);
console.log('PASS integrity: confirmed differences enter official calculations only after review');

const malformed = inspect([
  row('a', '', '2026-11-21'),
  row('b', '0123422439', '', 'الوادي', '10'),
  row('c', '0123422439', '2026-02-30', 'الوادي', '10'),
  row('d', '0123422439', '2026-11-21', '', '10'),
  row('e', '0123422439', '2026-11-21', 'الوادي', '0')
]);
assert.equal(malformed.officialRecords.length, 0);
assert.equal(malformed.counts.incomplete, 3);
assert.equal(malformed.counts.invalid, 2);
console.log('PASS integrity: incomplete and invalid records never enter official calculations');

const legacy = [row('old-a', '00012.345.67', '2026-11-21'), row('old-b', '0001234567', '2026-11-21', 'ورقلة', '12')];
const legacyResult = inspect(legacy);
assert.equal(legacyResult.officialRecords.length, 0);
assert.equal(legacyResult.counts.conflict, 2);
assert.equal(legacy.length, 2);
console.log('PASS integrity: legacy conflicts are reported and preserved');

console.log('PASS integrity: all synthetic PHASE 3 cases');
