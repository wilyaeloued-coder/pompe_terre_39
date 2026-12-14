/* Central, non-destructive data-integrity engine for official calculations. */
(function (root) {
  'use strict';

  const audit = root.PompeAudit || (typeof require === 'function' ? require('./audit-engine.js') : null);
  if (!audit) throw new Error('PompeAudit is required by data-integrity-engine');

  const STATUS = Object.freeze({VALID: 'VALID', REVIEWED: 'REVIEWED', INVALID: 'INVALID', DUPLICATE: 'DUPLICATE', CONFLICT: 'CONFLICT', INCOMPLETE: 'INCOMPLETE'});
  const asText = value => String(value == null ? '' : value);
  const positive = value => { const p = audit.decimalParts(value); return !!p && p.digits > 0n; };
  const defaultDestination = value => asText(value).trim();
  const isSummary = value => /^(?:المجموع|مجموع|الاجمالي|اجمالي|total|grandtotal|subtotal|soustotal|somme|sommetotale)/i.test(
    asText(value).normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/[\s:：.,،;؛/_\-–—()٠-٩۰-۹0-9]+/g, '').toLowerCase()
  );

  function validateRecord(record, options) {
    const r = record && typeof record === 'object' ? record : {};
    const plate = asText(r.plate), date = asText(r.date), destination = asText(r.dest).trim();
    const reasons = [];
    if (isSummary(plate)) reasons.push('SUMMARY_ROW');
    if (!audit.hasPlate(plate)) reasons.push('MISSING_TRUCK_NUMBER');
    if (!date) reasons.push('MISSING_DATE');
    else if (!audit.validDate(date)) reasons.push('INVALID_DATE');
    if (!destination) reasons.push('MISSING_DESTINATION');
    if (r.qty == null || asText(r.qty).trim() === '') reasons.push('MISSING_QUANTITY');
    else if (!positive(r.qty)) reasons.push('INVALID_QUANTITY');
    if (reasons.includes('SUMMARY_ROW')) return {status: STATUS.INVALID, reasons, key: null};
    if (reasons.some(x => x.startsWith('MISSING_'))) return {status: STATUS.INCOMPLETE, reasons, key: null};
    if (reasons.length) return {status: STATUS.INVALID, reasons, key: null};
    const key = audit.duplicateKey(plate, date);
    return {status: key ? STATUS.VALID : STATUS.INVALID, reasons: key ? [] : ['INVALID_DUPLICATE_KEY'], key};
  }

  const operationSignature = (record, normalizeDestination) => JSON.stringify([
    typeof normalizeDestination === 'function' ? normalizeDestination(record.dest) : defaultDestination(record.dest),
    audit.canonicalDecimal(record.qty),
    audit.canonicalPrice(record.price)
  ]);

  function inspect(records, options) {
    options = options || {};
    const list = Array.isArray(records) ? records : [];
    const normalizeDestination = typeof options.normalizeDestination === 'function' ? options.normalizeDestination : defaultDestination;
    const statuses = list.map(record => validateRecord(record, options));
    const groups = new Map();
    statuses.forEach((entry, index) => {
      if (entry.key && entry.status === STATUS.VALID) {
        const group = groups.get(entry.key) || [];
        group.push(index);
        groups.set(entry.key, group);
      }
    });

    for (const [key, indexes] of groups) {
      if (indexes.length < 2) continue;
      const signatures = new Set(indexes.map(index => operationSignature(list[index], normalizeDestination)));
      if (signatures.size === 1) {
        indexes.slice(1).forEach(index => {
          statuses[index] = {...statuses[index], status: STATUS.DUPLICATE, reasons: ['DUPLICATE_SAME_OPERATION'], key};
        });
      } else {
        const reviewed = indexes.every(index => list[index] && list[index].reviewDecision === 'CONFIRMED_DIFFERENCE' && list[index].reviewGroupKey === key);
        indexes.forEach(index => {
          statuses[index] = {...statuses[index], status: reviewed ? STATUS.REVIEWED : STATUS.CONFLICT, reasons: [reviewed ? 'REVIEWED_DIFFERENCE' : 'SAME_DAY_TRUCK_CONFLICT'], key};
        });
      }
    }

    const officialRecords = [];
    const issues = [];
    const counts = {total: list.length, valid: 0, invalid: 0, duplicate: 0, conflict: 0, incomplete: 0};
    statuses.forEach((entry, index) => {
      counts[entry.status.toLowerCase()] = (counts[entry.status.toLowerCase()] || 0) + 1;
      if (entry.status === STATUS.VALID || entry.status === STATUS.REVIEWED) officialRecords.push(list[index]);
      else issues.push({index, record: list[index], status: entry.status, reasons: entry.reasons.slice(), key: entry.key});
    });
    const statusByRecord = new Map(list.map((record, index) => [record, {...statuses[index], index}]));
    return Object.freeze({
      statuses: Object.freeze(statuses.slice()),
      statusByRecord,
      officialRecords: Object.freeze(officialRecords.slice()),
      issues: Object.freeze(issues),
      groups,
      counts,
      officialCount: officialRecords.length,
      hasBlockingIssues: counts.conflict > 0 || counts.invalid > 0 || counts.incomplete > 0
    });
  }

  const api = Object.freeze({STATUS, validateRecord, inspect, operationSignature, officialRecords: (records, options) => inspect(records, options).officialRecords});
  root.DataIntegrityEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
