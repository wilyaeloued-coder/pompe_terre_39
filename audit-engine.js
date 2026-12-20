/* Independent, read-only shipment audit engine. Keeps the application's record schema unchanged. */
(function (root) {
  'use strict';

  const validDate = value => {
    const s = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === s;
  };

  const plateText = value => String(value == null ? '' : value).normalize('NFKC')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, '');
  const plateSeparators = /[\s.\-‐‑‒–—−/\\_،,؛;:]+/g;
  function normalizePlate(value) {
    const raw = plateText(value), compact = raw.replace(plateSeparators, ''), groups = raw.split(plateSeparators).filter(Boolean);
    const validGroups = groups.length === 3 && /^\d{4,7}$/.test(groups[0]) && /^\d{2,3}$/.test(groups[1]) && /^\d{2}$/.test(groups[2]);
    return /^\d+$/.test(compact) && (/^\d{8,12}$/.test(compact) || validGroups || compact.length > 12)
      ? compact : raw.trim().replace(/\s+/g, ' ');
  }
  function isConventionalPlate(value) {
    const raw = plateText(value), sep = /[\s.\-‐‑‒–—−/\\_،,؛:]+/;
    if (sep.test(raw)) { const groups = raw.split(sep).filter(Boolean); return groups.length === 3 && /^\d{4,7}$/.test(groups[0]) && /^\d{2,3}$/.test(groups[1]) && /^\d{2}$/.test(groups[2]); }
    if (!/^\d+$/.test(raw) || raw.length < 8) return false;
    const tail = raw.slice(-2), middle = raw.slice(0, -2);
    for (let n = 2; n <= 3; n++) { const first = middle.slice(0, -n), second = middle.slice(-n); if (first.length >= 4 && first.length <= 7 && second.length >= 2 && second.length <= 3) return true; }
    return false;
  }
  const hasPlate = value => /\d/.test(normalizePlate(value));
  const cleanPlate = normalizePlate; // Backwards-compatible alias; both names share one implementation.

  const isSummary = value => /^(?:المجموع|مجموع|الاجمالي|اجمالي|total|grandtotal|subtotal|soustotal|somme|sommetotale)/i.test(String(value == null ? '' : value).normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/[\s:：.,،;؛/_\-–—()٠-٩۰-۹0-9]+/g, '').toLowerCase());

  function decimalParts(value) {
    let s = String(value == null ? '' : value).trim()
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/\u066c/g, '').replace(/\u066b/g, '.').replace(/\s/g, '');
    if (!s) return null;
    if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (s.includes(',')) s = s.replace(',', '.');
    const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(s);
    if (!m) return null;
    const exp = Number(m[4] || 0), frac = m[3] || '';
    if (!Number.isSafeInteger(exp) || Math.abs(exp) > 12) return null;
    let digits = BigInt((m[2] + frac) || '0'), scale = frac.length - exp;
    if (scale < 0) { digits *= 10n ** BigInt(-scale); scale = 0; }
    if (m[1] === '-') digits = -digits;
    return {digits, scale};
  }

  function decimalString(parts) {
    if (!parts) return null;
    const negative = parts.digits < 0n;
    const raw = (negative ? -parts.digits : parts.digits).toString().padStart(parts.scale + 1, '0');
    return (negative ? '-' : '') + (parts.scale ? raw.slice(0, -parts.scale) + '.' + raw.slice(-parts.scale) : raw);
  }
  const normalizeDecimal = value => decimalString(decimalParts(value));
  const formatDecimal = normalizeDecimal;
  function canonicalDecimal(value) {
    const parts = decimalParts(value);
    if (!parts) return null;
    while (parts.scale > 0 && parts.digits % 10n === 0n) { parts.digits /= 10n; parts.scale--; }
    return decimalString(parts);
  }
  function canonicalPrice(value) {
    const raw = String(value == null ? '' : value).normalize('NFKC').trim();
    return raw === '' ? '' : (canonicalDecimal(raw) ?? raw);
  }
  function safeDecimalNumber(exact) {
    const value = Number(exact);
    if (!Number.isFinite(value)) return null;
    return canonicalDecimal(String(value)) === canonicalDecimal(exact) ? value : null;
  }
  function sumDecimal(values) {
    const parts = values.map(decimalParts);
    if (parts.some(x => !x)) return {exact: null, value: null};
    const scale = Math.max(0, ...parts.map(x => x.scale));
    const total = parts.reduce((a, x) => a + x.digits * (10n ** BigInt(scale - x.scale)), 0n);
    const exact = decimalString({digits: total, scale});
    return {exact, value: safeDecimalNumber(exact)};
  }
  function compareDecimal(a, b) {
    const x = decimalParts(a), y = decimalParts(b);
    if (!x || !y) return null;
    const scale = Math.max(x.scale, y.scale);
    const left = x.digits * (10n ** BigInt(scale - x.scale));
    const right = y.digits * (10n ** BigInt(scale - y.scale));
    return left < right ? -1 : left > right ? 1 : 0;
  }
  function ratioDecimal(numerator, denominator, places, multiplier) {
    const x = decimalParts(numerator), y = decimalParts(denominator), p = Number(places);
    if (!x || !y || y.digits === 0n || !Number.isSafeInteger(p) || p < 0 || p > 100) return {exact: null, value: null};
    const sign = (x.digits < 0n) !== (y.digits < 0n) ? -1n : 1n;
    const top = (x.digits < 0n ? -x.digits : x.digits) * (10n ** BigInt(y.scale + p)) * BigInt(multiplier);
    const bottom = (y.digits < 0n ? -y.digits : y.digits) * (10n ** BigInt(x.scale));
    let quotient = top / bottom;
    if ((top % bottom) * 2n >= bottom) quotient++;
    const exact = decimalString({digits: sign * quotient, scale: p});
    return {exact, value: safeDecimalNumber(exact)};
  }
  const divideDecimal = (numerator, denominator, places = 2) => ratioDecimal(numerator, denominator, places, 1);
  const percentOf = (numerator, denominator, places = 2) => ratioDecimal(numerator, denominator, places, 100);
  function absoluteDecimal(value) {
    const parts = decimalParts(value);
    return parts ? decimalString({digits: parts.digits < 0n ? -parts.digits : parts.digits, scale: parts.scale}) : null;
  }
  function percentChange(value, baseline, places = 0) {
    const direction = compareDecimal(value, baseline);
    if (direction == null || compareDecimal(baseline, '0') === 0) return {direction: null, magnitude: null};
    const difference = sumDecimal([value, '-' + String(baseline)]).exact;
    return {direction, magnitude: percentOf(absoluteDecimal(difference), absoluteDecimal(baseline), places).exact};
  }
  function divideByPowerOfTen(value, places) {
    const parts = decimalParts(value), n = places == null ? 1 : Number(places);
    if (!parts || !Number.isSafeInteger(n) || n < 0 || n > 1000) return {exact: null, value: null};
    parts.scale += n;
    const exact = decimalString(parts);
    return {exact, value: safeDecimalNumber(exact)};
  }

  function duplicateKey(plate, date) {
    const p = normalizePlate(plate), d = String(date || '');
    return p && validDate(d) ? p + '|' + d : null;
  }
  function destinationIdentity(value, normalizeDest) {
    const raw = String(value == null ? '' : value).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
    const result = typeof normalizeDest === 'function' ? normalizeDest(value) : raw;
    const normalized = String(result == null ? '' : result).trim();
    return !normalized || normalized === 'غير معروف' ? 'raw:' + raw : 'known:' + normalized;
  }
  function operationSignature(record, normalizeDest) {
    const r = record || {};
    return JSON.stringify([
      destinationIdentity(r.dest, normalizeDest),
      canonicalDecimal(r.qty),
      canonicalPrice(r.price)
    ]);
  }
  function sameOperation(a, b, normalizeDest) {
    const key = duplicateKey(a && a.plate, a && a.date);
    return !!key && key === duplicateKey(b && b.plate, b && b.date) && operationSignature(a, normalizeDest) === operationSignature(b, normalizeDest);
  }

  function groupBy(records, keyFn) {
    const groups = new Map();
    for (const record of Array.isArray(records) ? records : []) {
      const key = String(typeof keyFn === 'function' ? keyFn(record) : '');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record);
    }
    return [...groups].map(([key, rows]) => ({key, count: rows.length, sum: sumDecimal(rows.map(r => r && r.qty)).exact, records: rows}));
  }

  function audit(records, filters) {
    filters = filters || {};
    const normalizeDest = typeof filters.normalizeDest === 'function' ? filters.normalizeDest : (root.WilayaCatalog ? root.WilayaCatalog.group : value => String(value == null ? '' : value).trim());
    const eligible = [], excluded = [], duplicatesByDay = new Map(), plateDates = new Map();
    for (const r of (Array.isArray(records) ? records : [])) {
      const plate = String(r && r.plate != null ? r.plate : ''), date = String(r && r.date || ''), dest = String(r && r.dest || '').trim();
      const q = decimalParts(r && r.qty);
      const reason = isSummary(plate) ? 'صف إجمالي وليس سجل شاحنة' : !hasPlate(plate) ? 'ترقيم مفقود' : !q || q.digits <= 0n ? 'كمية غير صالحة' : !validDate(date) ? 'تاريخ غير صالح' : !dest ? 'وجهة مفقودة' : '';
      if (reason) { excluded.push({record: r, reason}); continue; }
      if ((filters.from && date < filters.from) || (filters.to && date > filters.to) || (filters.dest && normalizeDest(dest) !== normalizeDest(filters.dest))) continue;
      eligible.push(r);
      const pk = normalizePlate(plate), dk = duplicateKey(plate, date);
      if (!duplicatesByDay.has(dk)) duplicatesByDay.set(dk, []);
      duplicatesByDay.get(dk).push(r);
      if (!plateDates.has(pk)) plateDates.set(pk, new Map());
      plateDates.get(pk).set(date, (plateDates.get(pk).get(date) || 0) + 1);
    }
    const total = sumDecimal(eligible.map(r => r.qty));
    const expectedParsed = filters.expectedTotal == null || String(filters.expectedTotal).trim() === '' ? null : decimalParts(filters.expectedTotal);
    const expectedComparison = total.exact != null && expectedParsed && expectedParsed.digits >= 0n
      ? {expected: sumDecimal([filters.expectedTotal]).exact, difference: sumDecimal([total.exact, '-' + String(filters.expectedTotal)]).exact}
      : null;
    const groups = keyFn => groupBy(eligible, keyFn);
    const days = groups(r => r.date);
    const weeks = groups(r => {
      const d = new Date(r.date + 'T00:00:00Z'), day = d.getUTCDay() || 7;
      d.setUTCDate(d.getUTCDate() - day + 1);
      return d.toISOString().slice(0, 10);
    });
    const months = groups(r => r.date.slice(0, 7));
    const destinations = groups(r => normalizeDest(r.dest));
    const sameDayDuplicates = [...duplicatesByDay].filter(([, rows]) => rows.length > 1).map(([key, rows]) => {
      const destinations = new Set(rows.map(r => destinationIdentity(r.dest, normalizeDest)));
      const weights = new Set(rows.map(r => canonicalDecimal(r.qty)));
      const prices = new Set(rows.map(r => canonicalPrice(r.price)));
      const differentDestination = destinations.size > 1, differentWeight = weights.size > 1, differentPrice = prices.size > 1;
      return {key, plate: String(rows[0].plate == null ? '' : rows[0].plate), normalizedPlate: normalizePlate(rows[0].plate), date: String(rows[0].date || ''), count: rows.length,
        differentDestination, differentWeight, differentPrice, conflict: differentDestination || differentWeight || differentPrice, records: rows};
    });
    const destinationTotal = sumDecimal(destinations.map(x => x.sum));
    const crossDay = [...plateDates].filter(([, dates]) => dates.size > 1).map(([plate, dates]) => ({plate, dates: [...dates.keys()], count: [...dates.values()].reduce((a, b) => a + b, 0)}));
    return {checked: (Array.isArray(records) ? records.length : 0), eligible: eligible.length, excluded,
      total: total.exact, totalValue: total.value, dayTotal: sumDecimal(days.map(x => x.sum)).exact,
      weekTotal: sumDecimal(weeks.map(x => x.sum)).exact, monthTotal: sumDecimal(months.map(x => x.sum)).exact,
      destinationTotal: destinationTotal.exact, detailMatches: total.exact === destinationTotal.exact, expectedComparison,
      days, weeks, months, destinations, sameDayDuplicates, crossDay,
      filter: {from: filters.from || '', to: filters.to || '', dest: filters.dest || ''}};
  }

  const api = Object.freeze({audit, sumDecimal, decimalParts, normalizeDecimal, formatDecimal, canonicalDecimal, canonicalPrice, compareDecimal, divideDecimal, percentOf, percentChange, divideByPowerOfTen,
    normalizePlate, cleanPlate, hasPlate, isConventionalPlate, validDate, duplicateKey, operationSignature, sameOperation, groupBy});
  root.PompeAudit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
