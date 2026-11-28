/**
 * Amount in words, as printed on invoices ("Rupees One Lakh Twenty Thousand Only").
 * Indian grouping (lakh, crore) for INR, western grouping (million, billion) otherwise.
 */

const ONES = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const UNITS = {
  INR: ['Rupees', 'Paise'],
  USD: ['Dollars', 'Cents'],
  EUR: ['Euros', 'Cents'],
  GBP: ['Pounds', 'Pence'],
  AED: ['Dirhams', 'Fils'],
};

function belowThousand(n) {
  const parts = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(n % 10 ? `${TENS[Math.floor(n / 10)]}-${ONES[n % 10]}` : TENS[Math.floor(n / 10)]);
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(' ');
}

/** @param {number} n non-negative integer */
export function integerToWords(n, system = 'indian') {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Expected a non-negative integer');
  if (n === 0) return ONES[0];
  /** @type {Array<[number, string]>} */
  const scales = system === 'indian'
    ? [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']]
    : [[1000000000, 'Billion'], [1000000, 'Million'], [1000, 'Thousand']];
  const parts = [];
  let rest = n;
  for (const [size, name] of scales) {
    if (rest >= size) {
      const count = Math.floor(rest / size);
      // The top Indian unit repeats above 999 crore: "One Lakh Crore".
      parts.push(`${count >= 1000 ? integerToWords(count, system) : belowThousand(count)} ${name}`);
      rest %= size;
    }
  }
  if (rest > 0) parts.push(belowThousand(rest));
  return parts.join(' ');
}

/** @param {number} minor amount in minor units */
export function amountInWords(minor, currency = 'INR') {
  const [major, fraction] = UNITS[currency] ?? [currency, 'Cents'];
  const system = currency === 'INR' ? 'indian' : 'western';
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const part = abs % 100;
  let text = `${major} ${integerToWords(whole, system)}`;
  if (part > 0) text += ` and ${integerToWords(part, system)} ${fraction}`;
  return `${minor < 0 ? 'Minus ' : ''}${text} Only`;
}
