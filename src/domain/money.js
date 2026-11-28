/**
 * Money arithmetic on integers.
 *
 * Every amount in the app is an integer count of minor units (paise, cents).
 * Binary floating point cannot represent most decimal fractions, so sums such
 * as 0.1 + 0.2 drift; integers do not. Decimal input is parsed from its text,
 * never through a float multiplication.
 */

/**
 * Integer division rounded half away from zero.
 * @param {number} n dividend (integer)
 * @param {number} d divisor (non-zero integer)
 * @returns {number}
 */
export function roundDiv(n, d) {
  if (d === 0) throw new RangeError('Division by zero');
  const negative = (n < 0) !== (d < 0);
  const a = Math.abs(n);
  const b = Math.abs(d);
  const q = Math.floor(a / b);
  const r = a - q * b;
  const rounded = r * 2 >= b ? q + 1 : q;
  return negative && rounded !== 0 ? -rounded : rounded;
}

/**
 * Parse a decimal into an integer scaled by 10^scale, rounding half up on any
 * extra digits. Accepts numbers and strings with optional thousands commas.
 * @param {unknown} input
 * @param {number} scale number of decimal places kept
 * @returns {number} the scaled integer, or NaN when the input is not a decimal
 */
export function parseScaled(input, scale) {
  let text = input;
  if (typeof text === 'number') {
    if (!Number.isFinite(text)) return NaN;
    const plain = String(text);
    text = plain.includes('e') ? text.toFixed(scale + 1) : plain;
  }
  if (typeof text !== 'string') return NaN;
  const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(text.trim().replace(/,/g, ''));
  if (!match) return NaN;
  const whole = match[2];
  const fraction = match[3] ?? '';
  if (whole === '' && fraction === '') return NaN;
  let value = Number((whole || '0') + fraction.slice(0, scale).padEnd(scale, '0'));
  if (fraction.length > scale && fraction.charCodeAt(scale) >= 53) value += 1; // next digit is 5 or more
  if (!Number.isSafeInteger(value)) return NaN;
  return match[1] === '-' && value !== 0 ? -value : value;
}

/** Decimal amount ("1,234.50", 1234.5) to minor units (123450). NaN when invalid. */
export const toMinor = (input) => parseScaled(input, 2);

/** Minor units to a plain decimal string: 123450 -> "1234.50". */
export function toDecimalString(minor) {
  const abs = Math.abs(minor);
  const text = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return minor < 0 ? `-${text}` : text;
}

/**
 * A percentage of an amount.
 * @param {number} minor amount in minor units
 * @param {number} basisPoints rate in hundredths of a percent (18% = 1800)
 */
export const percentOf = (minor, basisPoints) => roundDiv(minor * basisPoints, 10000);

/**
 * Split an amount by weights so the parts add up to exactly the total
 * (largest-remainder method; ties go to the earlier part).
 * When every weight is zero the whole amount goes to the first part.
 * @param {number} total minor units
 * @param {number[]} weights non-negative integers
 * @returns {number[]}
 */
export function allocate(total, weights) {
  if (weights.length === 0) return [];
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map((_, i) => (i === 0 ? total : 0));
  const sign = total < 0 ? -1 : 1;
  const amount = Math.abs(total);
  const parts = weights.map((w) => Math.floor((amount * w) / sum));
  let left = amount - parts.reduce((a, b) => a + b, 0);
  const order = weights
    .map((w, i) => ({ i, remainder: (amount * w) % sum }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (let k = 0; left > 0; k += 1, left -= 1) parts[order[k % order.length].i] += 1;
  return parts.map((p) => (p === 0 ? 0 : sign * p));
}

export const CURRENCIES = {
  INR: { locale: 'en-IN', label: 'Indian Rupee (INR)' },
  USD: { locale: 'en-US', label: 'US Dollar (USD)' },
  EUR: { locale: 'en-IE', label: 'Euro (EUR)' },
  GBP: { locale: 'en-GB', label: 'Pound Sterling (GBP)' },
  AED: { locale: 'en-AE', label: 'UAE Dirham (AED)' },
};

const formatters = new Map();

/** Minor units to display text, for example 12345678 -> "₹1,23,456.78". */
export function formatMoney(minor, currency = 'INR') {
  let formatter = formatters.get(currency);
  if (!formatter) {
    const locale = CURRENCIES[currency]?.locale ?? 'en-IN';
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(currency, formatter);
  }
  return formatter.format(minor / 100);
}
