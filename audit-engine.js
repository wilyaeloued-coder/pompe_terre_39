/* Independent, read-only shipment audit engine. Keeps the application's record schema unchanged. */
(function (root) {
  'use strict';
  const validDate = s => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === s;
  };
  const cleanPlate = p => { const raw=String(p == null ? '' : p).normalize('NFKC').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,''); const sep=/[\s.\-‐‑‒–—−/\\_،,؛:]+/g, compact=raw.replace(sep,''); const groups=raw.split(sep).filter(Boolean), validGroups=groups.length===3&&/^\d{4,7}$/.test(groups[0])&&/^\d{2,3}$/.test(groups[1])&&/^\d{2}$/.test(groups[2]); return /^\d+$/.test(compact)&&(/^\d{8,12}$/.test(compact)||validGroups)?compact:raw.trim().replace(/\s+/g,' '); };
  const isSummary = p => /^(?:المجموع|مجموع|الاجمالي|اجمالي|total|grandtotal|subtotal|soustotal|somme|sommetotale)/i.test(String(p == null ? '' : p).normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/[\s:：.,،;؛/_\-–—()٠-٩۰-۹0-9]+/g, '').toLowerCase());
  function decimalParts(value) {
    let s = String(value == null ? '' : value).trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\u066c/g, '').replace(/\u066b/g, '.').replace(/\s/g, '');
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
  function sumDecimal(values) {
    const ps = values.map(decimalParts);
    if (ps.some(x => !x)) return {exact: null, value: null};
    const scale = Math.max(0, ...ps.map(x => x.scale));
    const total = ps.reduce((a, x) => a + x.digits * (10n ** BigInt(scale - x.scale)), 0n);
    const neg = total < 0n, raw = (neg ? -total : total).toString().padStart(scale + 1, '0');
    const exact = (neg ? '-' : '') + (scale ? raw.slice(0, -scale) + '.' + raw.slice(-scale) : raw);
    return {exact, value: Number(exact)};
  }
  function audit(records, filters) {
    filters = filters || {};
    const normalizeDest = typeof filters.normalizeDest === 'function' ? filters.normalizeDest : (root.WilayaCatalog ? root.WilayaCatalog.group : value => String(value == null ? '' : value).trim());
    const eligible = [], excluded = [], duplicatesByDay = new Map();
    for (const r of (Array.isArray(records) ? records : [])) {
      const plate = String(r && r.plate != null ? r.plate : ''), date = String(r && r.date || ''), dest = String(r && r.dest || '').trim();
      const q = decimalParts(r && r.qty);
      const reason = isSummary(plate) ? 'صف إجمالي وليس سجل شاحنة' : !cleanPlate(plate) ? 'ترقيم مفقود' : !q || q.digits <= 0n ? 'كمية غير صالحة' : !validDate(date) ? 'تاريخ غير صالح' : !dest ? 'وجهة مفقودة' : '';
      if (reason) { excluded.push({record:r, reason}); continue; }
      if ((filters.from && date < filters.from) || (filters.to && date > filters.to) || (filters.dest && normalizeDest(dest) !== normalizeDest(filters.dest))) continue;
      eligible.push(r);
      const pk = cleanPlate(plate), dk = pk + '|' + date;
      if (!duplicatesByDay.has(dk)) duplicatesByDay.set(dk, []);
      duplicatesByDay.get(dk).push(r);
    }
    const total = sumDecimal(eligible.map(r => r.qty));
    const expectedParsed = filters.expectedTotal == null || String(filters.expectedTotal).trim() === '' ? null : decimalParts(filters.expectedTotal);
    const expectedComparison = total.exact != null && expectedParsed && expectedParsed.digits >= 0n
      ? {expected: sumDecimal([filters.expectedTotal]).exact, difference: sumDecimal([total.exact, '-' + String(filters.expectedTotal)]).exact}
      : null;
    const groups = keyFn => {
      const m = new Map();
      for (const r of eligible) { const key = keyFn(r); if (!m.has(key)) m.set(key, []); m.get(key).push(r); }
      return [...m].map(([key, rows]) => ({key, count:rows.length, sum:sumDecimal(rows.map(r=>r.qty)).exact, records:rows}));
    };
    const days = groups(r=>r.date), weeks = groups(r=>{
      const d=new Date(r.date+'T00:00:00Z'), day=d.getUTCDay()||7; d.setUTCDate(d.getUTCDate()-day+1); return d.toISOString().slice(0,10);
    }), months = groups(r=>r.date.slice(0,7)), destinations = groups(r=>normalizeDest(r.dest));
    const sameDayDuplicates = [...duplicatesByDay].filter(([,rs])=>rs.length>1).map(([key,rs])=>({key,records:rs,count:rs.length}));
    const crossDay = []; // Reuse across dates is valid and is never a duplicate warning.
    const groupTotal = sumDecimal(destinations.map(x=>x.sum));
    return {checked:(Array.isArray(records)?records.length:0), eligible:eligible.length, excluded, total:total.exact, totalValue:total.value,
      dayTotal:sumDecimal(days.map(x=>x.sum)).exact, weekTotal:sumDecimal(weeks.map(x=>x.sum)).exact, monthTotal:sumDecimal(months.map(x=>x.sum)).exact,
      destinationTotal:groupTotal.exact, detailMatches:total.exact===groupTotal.exact, expectedComparison, days, weeks, months, destinations, sameDayDuplicates, crossDay,
      filter:{from:filters.from||'',to:filters.to||'',dest:filters.dest||''}};
  }
  const api = Object.freeze({audit, sumDecimal, decimalParts, validDate, cleanPlate});
  root.PompeAudit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
