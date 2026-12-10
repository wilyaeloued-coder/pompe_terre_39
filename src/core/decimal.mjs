const SCALE = 1000000n;

export function parseDecimal(value) {
  const raw = String(value ?? '').trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٬,\s]/g, '').replace('٫', '.');
  if (!raw || !/^-?\d+(?:\.\d+)?$/.test(raw)) throw new Error('invalid_decimal');
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [whole, fraction = ''] = unsigned.split('.');
  const digits = (fraction + '000000').slice(0, 6);
  const result = BigInt(whole) * SCALE + BigInt(digits);
  return negative ? -result : result;
}

export function addDecimal(values) {
  return values.reduce((total, value) => total + (typeof value === 'bigint' ? value : parseDecimal(value)), 0n);
}

export function decimalToString(value, digits = 6) {
  const n = typeof value === 'bigint' ? value : parseDecimal(value);
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const whole = abs / SCALE;
  const fraction = String(abs % SCALE).padStart(6, '0').slice(0, digits).replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

export function sumQuantities(rows) {
  return decimalToString(addDecimal(rows.map(row => row.quantity ?? row.qty ?? 0)));
}
