import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, daysBetween, formatDate, isValidDate, todayISO } from '../src/domain/dates.js';
import { financialYear, formatInvoiceNumber, nextInvoiceNumber, sequenceOf } from '../src/domain/numbering.js';
import { amountInWords, integerToWords } from '../src/domain/words.js';

describe('integerToWords', () => {
  it('spells small numbers', () => {
    assert.equal(integerToWords(0), 'Zero');
    assert.equal(integerToWords(7), 'Seven');
    assert.equal(integerToWords(13), 'Thirteen');
    assert.equal(integerToWords(40), 'Forty');
    assert.equal(integerToWords(99), 'Ninety-Nine');
    assert.equal(integerToWords(101), 'One Hundred One');
    assert.equal(integerToWords(999), 'Nine Hundred Ninety-Nine');
  });
  it('uses lakh and crore in the Indian system', () => {
    assert.equal(integerToWords(1000), 'One Thousand');
    assert.equal(integerToWords(100000), 'One Lakh');
    assert.equal(integerToWords(1234567), 'Twelve Lakh Thirty-Four Thousand Five Hundred Sixty-Seven');
    assert.equal(integerToWords(10000000), 'One Crore');
    assert.equal(integerToWords(1000000000000), 'One Lakh Crore');
  });
  it('uses million and billion in the western system', () => {
    assert.equal(integerToWords(1234567, 'western'), 'One Million Two Hundred Thirty-Four Thousand Five Hundred Sixty-Seven');
    assert.equal(integerToWords(2000000000, 'western'), 'Two Billion');
  });
  it('rejects negatives and fractions', () => {
    assert.throws(() => integerToWords(-1), RangeError);
    assert.throws(() => integerToWords(1.5), RangeError);
  });
});

describe('amountInWords', () => {
  it('writes rupees and paise', () => {
    assert.equal(amountInWords(12345678), 'Rupees One Lakh Twenty-Three Thousand Four Hundred Fifty-Six and Seventy-Eight Paise Only');
    assert.equal(amountInWords(11800000), 'Rupees One Lakh Eighteen Thousand Only');
    assert.equal(amountInWords(5), 'Rupees Zero and Five Paise Only');
    assert.equal(amountInWords(0), 'Rupees Zero Only');
  });
  it('writes other currencies with their own units', () => {
    assert.equal(amountInWords(150050, 'USD'), 'Dollars One Thousand Five Hundred and Fifty Cents Only');
    assert.equal(amountInWords(100, 'GBP'), 'Pounds One Only');
  });
  it('marks negative amounts', () => {
    assert.equal(amountInWords(-2500), 'Minus Rupees Twenty-Five Only');
  });
});

describe('dates', () => {
  it('validates real calendar dates only', () => {
    assert.equal(isValidDate('2026-11-28'), true);
    assert.equal(isValidDate('2024-02-29'), true);
    assert.equal(isValidDate('2026-02-29'), false);
    assert.equal(isValidDate('2026-13-01'), false);
    assert.equal(isValidDate('28-11-2026'), false);
    assert.equal(isValidDate(''), false);
    assert.equal(isValidDate(undefined), false);
  });
  it('adds days across month, year and leap-day boundaries', () => {
    assert.equal(addDays('2026-11-28', 15), '2026-12-13');
    assert.equal(addDays('2026-12-25', 10), '2027-01-04');
    assert.equal(addDays('2024-02-28', 1), '2024-02-29');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.throws(() => addDays('nope', 1), RangeError);
  });
  it('counts days between two dates', () => {
    assert.equal(daysBetween('2026-11-28', '2026-12-13'), 15);
    assert.equal(daysBetween('2026-12-13', '2026-11-28'), -15);
    assert.equal(daysBetween('2026-01-01', '2026-01-01'), 0);
    assert.throws(() => daysBetween('2026-01-01', 'x'), RangeError);
  });
  it('formats for display', () => {
    assert.equal(formatDate('2026-11-28'), '28 Nov 2026');
    assert.equal(formatDate('bad'), '');
  });
  it('reads today from the local clock, not UTC', () => {
    assert.equal(todayISO(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
    assert.equal(todayISO(new Date(2026, 10, 28, 0, 1)), '2026-11-28');
  });
});

describe('financialYear', () => {
  it('runs April to March by default', () => {
    assert.deepEqual(financialYear('2026-04-01'), { startYear: 2026, label: '2026-27' });
    assert.deepEqual(financialYear('2027-03-31'), { startYear: 2026, label: '2026-27' });
    assert.deepEqual(financialYear('2026-03-31'), { startYear: 2025, label: '2025-26' });
  });
  it('labels a calendar year with a single year', () => {
    assert.deepEqual(financialYear('2026-11-28', 1), { startYear: 2026, label: '2026' });
  });
  it('pads the second year across a century', () => {
    assert.equal(financialYear('2099-06-01').label, '2099-00');
    assert.equal(financialYear('2008-06-01').label, '2008-09');
  });
  it('rejects an invalid date', () => {
    assert.throws(() => financialYear('2026-02-30'), RangeError);
  });
});

describe('invoice numbers', () => {
  it('formats with a padded sequence', () => {
    assert.equal(formatInvoiceNumber({ prefix: 'INV', yearLabel: '2026-27', sequence: 7 }), 'INV/2026-27/0007');
    assert.equal(formatInvoiceNumber({ prefix: 'A', yearLabel: '2026', sequence: 12345, pad: 3 }), 'A/2026/12345');
  });
  it('reads the sequence only from its own series', () => {
    assert.equal(sequenceOf('INV/2026-27/0042', 'INV', '2026-27'), 42);
    assert.equal(sequenceOf('INV/2025-26/0042', 'INV', '2026-27'), null);
    assert.equal(sequenceOf('EXP/2026-27/0042', 'INV', '2026-27'), null);
    assert.equal(sequenceOf('INV/2026-27/12A', 'INV', '2026-27'), null);
    assert.equal(sequenceOf(undefined, 'INV', '2026-27'), null);
  });
  it('starts each financial year at 1', () => {
    assert.equal(nextInvoiceNumber([], {}, '2026-11-28'), 'INV/2026-27/0001');
    assert.equal(nextInvoiceNumber(['INV/2025-26/0099'], {}, '2026-04-01'), 'INV/2026-27/0001');
  });
  it('continues after the highest number used, even with gaps', () => {
    const used = ['INV/2026-27/0001', 'INV/2026-27/0005', 'INV/2026-27/0003', 'custom-number'];
    assert.equal(nextInvoiceNumber(used, {}, '2026-11-28'), 'INV/2026-27/0006');
  });
  it('respects the prefix, padding and year start', () => {
    assert.equal(nextInvoiceNumber(['NB/2026/009'], { prefix: 'NB', pad: 3, yearStartMonth: 1 }, '2026-11-28'), 'NB/2026/010');
  });
});
