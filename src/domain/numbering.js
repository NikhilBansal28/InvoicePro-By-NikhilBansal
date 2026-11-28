/**
 * Sequential invoice numbers, for example INV/2026-27/0007.
 * Tax invoices must be numbered consecutively within a financial year, so the
 * next number is derived from the numbers already issued, never from a random value.
 */
import { isValidDate } from './dates.js';

/**
 * Financial year containing a date.
 * @param {string} iso
 * @param {number} startMonth first month of the year, 1 to 12 (4 = April, the Indian financial year)
 * @returns {{startYear: number, label: string}}
 */
export function financialYear(iso, startMonth = 4) {
  if (!isValidDate(iso)) throw new RangeError(`Invalid date: ${iso}`);
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const startYear = month >= startMonth ? year : year - 1;
  const label = startMonth === 1 ? String(startYear) : `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
  return { startYear, label };
}

export function formatInvoiceNumber({ prefix, yearLabel, sequence, pad = 4 }) {
  return `${prefix}/${yearLabel}/${String(sequence).padStart(pad, '0')}`;
}

/** The sequence part of a number in this prefix and year, or null when it belongs to another series. */
export function sequenceOf(number, prefix, yearLabel) {
  const head = `${prefix}/${yearLabel}/`;
  if (typeof number !== 'string' || !number.startsWith(head)) return null;
  const tail = number.slice(head.length);
  return /^\d+$/.test(tail) ? Number(tail) : null;
}

/**
 * @param {string[]} existing numbers already used
 * @param {{prefix?: string, pad?: number, yearStartMonth?: number}} options
 * @param {string} issueDate ISO date of the new invoice
 */
export function nextInvoiceNumber(existing, options, issueDate) {
  const prefix = (options.prefix || 'INV').trim();
  const { label } = financialYear(issueDate, options.yearStartMonth ?? 4);
  let highest = 0;
  for (const number of existing) {
    const sequence = sequenceOf(number, prefix, label);
    if (sequence !== null && sequence > highest) highest = sequence;
  }
  return formatInvoiceNumber({ prefix, yearLabel: label, sequence: highest + 1, pad: options.pad ?? 4 });
}
