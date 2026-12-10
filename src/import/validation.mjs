import { parseDecimal, decimalToString, addDecimal } from '../core/decimal.mjs';

const normalizeDigits = value => String(value ?? '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

export function normalizeRow(row, index = 0) {
  const plate = String(row.plate ?? row.truck_plate ?? '').trim();
  const destination = String(row.destination ?? row.dest ?? '').trim();
  const date = String(row.date ?? '').trim();
  const quantityRaw = normalizeDigits(row.quantity ?? row.qty ?? '');
  try {
    const quantity = parseDecimal(quantityRaw.replace(/٬/g, '').replace(',', '.'));
    return { sourceRow: row.sourceRow ?? index + 1, sheet: row.sheet ?? '', plate, destination, date, quantity: decimalToString(quantity), price: row.price ?? '', status: 'valid' };
  } catch {
    return { sourceRow: row.sourceRow ?? index + 1, sheet: row.sheet ?? '', plate, destination, date, quantity: quantityRaw, price: row.price ?? '', status: 'invalid', reason: 'الكمية غير صالحة' };
  }
}

export function validateImport(rows, existing = []) {
  const seen = new Map(existing.map(row => [`${row.plate}|${row.date}`, row]));
  const accepted = [], duplicates = [], conflicts = [], invalid = [];
  for (const [index, raw] of rows.entries()) {
    const row = normalizeRow(raw, index);
    if (row.status === 'invalid' || !row.plate || !row.destination || !row.date) { invalid.push({ ...row, reason: row.reason || 'بيانات أساسية ناقصة' }); continue; }
    const key = `${row.plate}|${row.date}`;
    const old = seen.get(key);
    if (old) {
      if (String(old.destination).trim() === row.destination && String(old.quantity) === row.quantity) duplicates.push(row);
      else conflicts.push({ ...row, existing: old, reason: 'تعارض في سجل يحمل نفس الشاحنة والتاريخ' });
      continue;
    }
    seen.set(key, row); accepted.push(row);
  }
  return {
    accepted, duplicates, conflicts, invalid,
    totals: {
      rows: rows.length,
      acceptedRows: accepted.length,
      duplicateRows: duplicates.length,
      conflictRows: conflicts.length,
      invalidRows: invalid.length,
      acceptedQuantity: decimalToString(addDecimal(accepted.map(row => row.quantity))),
      fileQuantity: decimalToString(addDecimal(rows.map(row => row.quantity).filter(Boolean).map(value => { try { return parseDecimal(normalizeDigits(value).replace(',', '.')); } catch { return 0n; } })))
    }
  };
}
