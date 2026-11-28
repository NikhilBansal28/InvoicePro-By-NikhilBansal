import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeInvoice } from '../src/domain/calc.js';

const item = (qty, unitPrice, taxRate = '18', discountPct = '') => ({ qty, unitPrice, taxRate, discountPct });

describe('computeInvoice: line totals', () => {
  it('multiplies quantity by rate', () => {
    const t = computeInvoice({ items: [item('3', '250')], taxMode: 'none' });
    assert.equal(t.subtotal, 75000);
    assert.equal(t.total, 75000);
  });
  it('supports fractional quantities to three decimals', () => {
    const t = computeInvoice({ items: [item('2.5', '199.99'), item('0.125', '80')], taxMode: 'none' });
    assert.deepEqual(t.lines.map((l) => l.gross), [49998, 1000]); // 499.975 rounds to 499.98
  });
  it('adds amounts that drift in floating point without error', () => {
    assert.notEqual(0.1 + 0.2, 0.3);
    const t = computeInvoice({ items: [item('1', '0.10'), item('1', '0.20')], taxMode: 'none' });
    assert.equal(t.subtotal, 30);
  });
  it('treats blank, invalid and negative input as zero', () => {
    const t = computeInvoice({ items: [item('', '100'), item('abc', '100'), item('2', '-50'), item('1', '')], taxMode: 'none' });
    assert.equal(t.total, 0);
  });
  it('returns zeros for an invoice with no items', () => {
    const t = computeInvoice({ items: [] });
    assert.equal(t.total, 0);
    assert.deepEqual(t.lines, []);
    assert.deepEqual(t.taxSummary, []);
  });
});

describe('computeInvoice: tax added on top', () => {
  it('charges a single tax (IGST) on the taxable value', () => {
    const t = computeInvoice({ items: [item('1', '1000', '18')], taxMode: 'single' });
    assert.equal(t.taxableTotal, 100000);
    assert.equal(t.igst, 18000);
    assert.equal(t.cgst, 0);
    assert.equal(t.sgst, 0);
    assert.equal(t.total, 118000);
  });
  it('splits tax into equal CGST and SGST within a state', () => {
    const t = computeInvoice({ items: [item('2', '499.99', '18')], taxMode: 'split' });
    assert.equal(t.taxableTotal, 99998);
    assert.equal(t.taxTotal, 18000);
    assert.equal(t.cgst, 9000);
    assert.equal(t.sgst, 9000);
    assert.equal(t.igst, 0);
  });
  it('keeps CGST + SGST equal to the tax when the tax is an odd number of paise', () => {
    const t = computeInvoice({ items: [item('1', '10.10', '5')], taxMode: 'split' });
    assert.equal(t.taxTotal, 51);
    assert.equal(t.cgst, 26);
    assert.equal(t.sgst, 25);
    assert.equal(t.cgst + t.sgst, t.taxTotal);
  });
  it('charges no tax in "none" mode whatever the item rate says', () => {
    const t = computeInvoice({ items: [item('1', '1000', '28')], taxMode: 'none' });
    assert.equal(t.taxTotal, 0);
    assert.equal(t.total, 100000);
  });
  it('clamps a tax rate above 100% and below 0%', () => {
    assert.equal(computeInvoice({ items: [item('1', '100', '250')], taxMode: 'single' }).taxTotal, 10000);
    assert.equal(computeInvoice({ items: [item('1', '100', '-5')], taxMode: 'single' }).taxTotal, 0);
  });
});

describe('computeInvoice: tax-inclusive prices', () => {
  it('backs the tax out of the price', () => {
    const t = computeInvoice({ items: [item('1', '118', '18')], taxMode: 'single', pricesIncludeTax: true });
    assert.equal(t.taxableTotal, 10000);
    assert.equal(t.taxTotal, 1800);
    assert.equal(t.total, 11800);
  });
  it('keeps taxable + tax equal to the price the customer was quoted', () => {
    for (const price of ['99.99', '1', '0.01', '1234.56', '49999.95']) {
      for (const rate of ['5', '12', '18', '28']) {
        const t = computeInvoice({ items: [item('1', price, rate)], taxMode: 'split', pricesIncludeTax: true });
        assert.equal(t.taxableTotal + t.taxTotal, t.subtotal, `${price} at ${rate}%`);
        assert.equal(t.cgst + t.sgst, t.taxTotal);
      }
    }
  });
});

describe('computeInvoice: discounts', () => {
  it('applies a per-line percentage before tax', () => {
    const t = computeInvoice({ items: [item('1', '1000', '18', '10')], taxMode: 'single' });
    assert.equal(t.discountTotal, 10000);
    assert.equal(t.taxableTotal, 90000);
    assert.equal(t.taxTotal, 16200);
    assert.equal(t.total, 106200);
  });
  it('applies an invoice-level percentage across all lines', () => {
    const t = computeInvoice({
      items: [item('1', '700', '18'), item('1', '300', '5')], taxMode: 'single', discount: { type: 'percent', value: '10' },
    });
    assert.equal(t.invoiceDiscount, 10000);
    assert.deepEqual(t.lines.map((l) => l.taxable), [63000, 27000]);
    assert.equal(t.taxTotal, 11340 + 1350);
  });
  it('spreads a fixed discount in proportion to line value and loses no paisa', () => {
    const t = computeInvoice({
      items: [item('1', '100', '0'), item('1', '100', '0'), item('1', '100', '0')], taxMode: 'none',
      discount: { type: 'amount', value: '100' },
    });
    assert.deepEqual(t.lines.map((l) => l.discount), [3334, 3333, 3333]);
    assert.equal(t.total, 20000);
  });
  it('never discounts below zero', () => {
    const t = computeInvoice({ items: [item('1', '50', '18')], taxMode: 'single', discount: { type: 'amount', value: '500' } });
    assert.equal(t.invoiceDiscount, 5000);
    assert.equal(t.total, 0);
  });
  it('clamps percentages to the range 0 to 100', () => {
    const over = computeInvoice({ items: [item('1', '100', '0', '150')], taxMode: 'none' });
    assert.equal(over.total, 0);
    const under = computeInvoice({ items: [item('1', '100', '0')], taxMode: 'none', discount: { type: 'percent', value: '-20' } });
    assert.equal(under.total, 10000);
  });
  it('combines line and invoice discounts in that order', () => {
    const t = computeInvoice({
      items: [item('2', '500', '18', '10')], taxMode: 'single', discount: { type: 'percent', value: '5' },
    });
    // 1000.00 - 10% = 900.00, then - 5% = 855.00, plus 18% = 1008.90
    assert.equal(t.taxableTotal, 85500);
    assert.equal(t.total, 100890);
    assert.equal(t.discountTotal, 14500);
  });
});

describe('computeInvoice: tax summary', () => {
  it('groups lines by rate, lowest rate first', () => {
    const t = computeInvoice({
      items: [item('1', '1000', '18'), item('1', '200', '5'), item('2', '500', '18'), item('1', '100', '0')], taxMode: 'split',
    });
    assert.deepEqual(t.taxSummary.map((row) => [row.rate, row.taxable, row.tax]), [
      [0, 10000, 0], [500, 20000, 1000], [1800, 200000, 36000],
    ]);
    assert.equal(t.taxSummary[2].cgst, 18000);
    assert.equal(t.taxSummary[2].sgst, 18000);
  });
  it('adds up to the invoice tax', () => {
    const t = computeInvoice({
      items: [item('3', '33.33', '12'), item('7', '14.29', '28'), item('1', '0.99', '5')], taxMode: 'split',
    });
    assert.equal(t.taxSummary.reduce((sum, row) => sum + row.tax, 0), t.taxTotal);
    assert.equal(t.taxSummary.reduce((sum, row) => sum + row.cgst + row.sgst, 0), t.taxTotal);
  });
});

describe('computeInvoice: shipping, round-off and payment', () => {
  it('adds shipping after tax', () => {
    const t = computeInvoice({ items: [item('1', '100', '18')], taxMode: 'single', shipping: '50' });
    assert.equal(t.total, 11800 + 5000);
  });
  it('rounds the total to a whole rupee and reports the difference', () => {
    const down = computeInvoice({ items: [item('1', '100.40', '0')], taxMode: 'none', roundOff: true });
    assert.equal(down.total, 10000);
    assert.equal(down.roundOff, -40);
    const up = computeInvoice({ items: [item('1', '100.50', '0')], taxMode: 'none', roundOff: true });
    assert.equal(up.total, 10100);
    assert.equal(up.roundOff, 50);
  });
  it('leaves the total alone without round-off', () => {
    const t = computeInvoice({ items: [item('1', '100.40', '0')], taxMode: 'none' });
    assert.equal(t.total, 10040);
    assert.equal(t.roundOff, 0);
  });
  it('works out the balance due, including an overpayment', () => {
    const part = computeInvoice({ items: [item('1', '1000', '0')], taxMode: 'none', amountPaid: '400' });
    assert.equal(part.balanceDue, 60000);
    const over = computeInvoice({ items: [item('1', '1000', '0')], taxMode: 'none', amountPaid: '1200' });
    assert.equal(over.balanceDue, -20000);
  });
});

describe('computeInvoice: invariants', () => {
  // A small deterministic generator, so a failure can be reproduced exactly.
  function* random(seed) {
    let s = seed;
    for (;;) {
      s = (s * 1664525 + 1013904223) % 4294967296;
      yield s / 4294967296;
    }
  }
  it('holds its accounting identities over 500 generated invoices', () => {
    const next = random(20261128);
    const pick = (list) => list[Math.floor(next.next().value * list.length)];
    for (let n = 0; n < 500; n += 1) {
      const items = Array.from({ length: 1 + Math.floor(next.next().value * 6) }, () => item(
        (next.next().value * 20).toFixed(pick([0, 1, 3])),
        (next.next().value * 5000).toFixed(2),
        pick(['0', '5', '12', '18', '28']),
        pick(['', '', '5', '12.5']),
      ));
      const invoice = {
        items,
        taxMode: pick(['split', 'single', 'none']),
        pricesIncludeTax: pick([true, false]),
        discount: pick([{ type: 'percent', value: '7.5' }, { type: 'amount', value: '150' }, { type: 'percent', value: '' }]),
        shipping: pick(['', '80']),
        roundOff: pick([true, false]),
      };
      const t = computeInvoice(invoice);
      const sum = (key) => t.lines.reduce((total, line) => total + line[key], 0);
      const label = `invoice ${n}: ${JSON.stringify(invoice)}`;
      assert.equal(t.subtotal - t.discountTotal, sum('taxable') + (invoice.pricesIncludeTax ? t.taxTotal : 0), label);
      assert.equal(t.cgst + t.sgst + t.igst, t.taxTotal, label);
      assert.equal(t.taxableTotal + t.taxTotal + t.shipping + t.roundOff, t.total, label);
      assert.ok(Math.abs(t.roundOff) <= 50, label);
      assert.ok(t.lines.every((line) => line.taxable >= 0 && line.tax >= 0), label);
      for (const value of [t.subtotal, t.total, t.taxTotal, t.taxableTotal]) assert.ok(Number.isSafeInteger(value), label);
    }
  });
});
