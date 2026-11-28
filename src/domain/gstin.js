/**
 * GSTIN (Indian Goods and Services Tax Identification Number) checks.
 *
 * A GSTIN has 15 characters: a 2-digit state code, the 10-character PAN, an
 * entity number, the letter Z, and a check character. The check character is a
 * base-36 Luhn-style checksum over the first 14, so a mistyped number is
 * caught before it is printed on an invoice.
 */

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** GST state and union territory codes. */
export const STATES = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
  '97': 'Other Territory',
};

export const normalizeGstin = (value) => String(value ?? '').replace(/\s+/g, '').toUpperCase();

/**
 * Check character for the first 14 characters of a GSTIN.
 * @param {string} body 14 characters from 0-9 and A-Z
 */
export function gstinCheckChar(body) {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = ALPHABET.indexOf(body[i]);
    if (value < 0) throw new RangeError(`Invalid GSTIN character at position ${i + 1}`);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return ALPHABET[(36 - (sum % 36)) % 36];
}

/**
 * @param {unknown} value
 * @returns {{valid: true, gstin: string, state: string} | {valid: false, reason: string}}
 */
export function checkGstin(value) {
  const gstin = normalizeGstin(value);
  if (gstin.length !== 15) return { valid: false, reason: 'A GSTIN has 15 characters.' };
  if (!SHAPE.test(gstin)) return { valid: false, reason: 'This does not match the GSTIN format.' };
  const state = gstin.slice(0, 2);
  if (!STATES[state]) return { valid: false, reason: `${state} is not a GST state code.` };
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) {
    return { valid: false, reason: 'The check character does not match. Look for a typing mistake.' };
  }
  return { valid: true, gstin, state };
}

/**
 * Which tax applies to a supply.
 * @param {'gst' | 'simple' | 'none'} taxSystem
 * @param {string} [sellerState] GST state code
 * @param {string} [buyerState] GST state code (place of supply)
 * @returns {import('./calc.js').TaxMode}
 */
export function resolveTaxMode(taxSystem, sellerState, buyerState) {
  if (taxSystem === 'none') return 'none';
  if (taxSystem === 'simple') return 'single';
  // GST: a supply within one state is CGST + SGST, across states it is IGST.
  return sellerState && buyerState && sellerState !== buyerState ? 'single' : 'split';
}
