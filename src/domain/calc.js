/**
 * Invoice totals. Pure functions over plain data, all amounts in minor units.
 *
 * Order of operations for one invoice:
 *   1. line gross     = quantity x unit price
 *   2. line discount  = a percentage of the line gross
 *   3. invoice discount (percent or fixed) is spread across the lines in
 *      proportion to their net value, so tax is charged on the reduced base
 *   4. tax per line, either added on top or backed out of a tax-inclusive price
 *   5. split tax (CGST + SGST) is divided so the halves always add up
 *   6. shipping is added after tax, then the optional round-off to a whole unit
 */
import { allocate, parseScaled, percentOf, roundDiv } from './money.js';

/** @typedef {'split' | 'single' | 'none'} TaxMode  split = two equal halves (CGST + SGST) */

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Parse a field, treating blank or invalid input as zero. Validation reports the error separately. */
function scaled(value, scale) {
  const n = parseScaled(value ?? 0, scale);
  return Number.isNaN(n) ? 0 : n;
}

/**
 * @param {object} invoice
 * @param {Array<{qty: unknown, unitPrice: unknown, discountPct?: unknown, taxRate?: unknown}>} invoice.items
 * @param {{type: 'percent' | 'amount', value: unknown}} [invoice.discount]
 * @param {TaxMode} [invoice.taxMode]
 * @param {boolean} [invoice.pricesIncludeTax]
 * @param {unknown} [invoice.shipping]
 * @param {boolean} [invoice.roundOff]
 * @param {unknown} [invoice.amountPaid]
 */
export function computeInvoice(invoice) {
  const taxMode = invoice.taxMode ?? 'single';
  const items = invoice.items ?? [];

  const lines = items.map((item) => {
    const qtyMilli = Math.max(0, scaled(item.qty, 3));
    const unitPrice = Math.max(0, scaled(item.unitPrice, 2));
    const gross = roundDiv(unitPrice * qtyMilli, 1000);
    const lineDiscount = percentOf(gross, clamp(scaled(item.discountPct, 2), 0, 10000));
    const rate = taxMode === 'none' ? 0 : clamp(scaled(item.taxRate, 2), 0, 10000);
    return { gross, lineDiscount, net: gross - lineDiscount, rate };
  });

  const netTotal = lines.reduce((sum, line) => sum + line.net, 0);
  const discount = invoice.discount ?? { type: 'percent', value: 0 };
  const invoiceDiscount = discount.type === 'amount'
    ? clamp(scaled(discount.value, 2), 0, netTotal)
    : percentOf(netTotal, clamp(scaled(discount.value, 2), 0, 10000));
  const shares = allocate(invoiceDiscount, lines.map((line) => line.net));

  const computed = lines.map((line, i) => {
    const net = line.net - shares[i];
    const taxable = invoice.pricesIncludeTax ? roundDiv(net * 10000, 10000 + line.rate) : net;
    const tax = invoice.pricesIncludeTax ? net - taxable : percentOf(taxable, line.rate);
    const [cgst, sgst] = taxMode === 'split' ? allocate(tax, [1, 1]) : [0, 0];
    return {
      gross: line.gross,
      discount: line.lineDiscount + shares[i],
      taxable,
      rate: line.rate,
      tax,
      cgst,
      sgst,
      igst: taxMode === 'single' ? tax : 0,
      total: taxable + tax,
    };
  });

  const byRate = new Map();
  for (const line of computed) {
    if (line.rate === 0 && line.taxable === 0) continue;
    const row = byRate.get(line.rate) ?? { rate: line.rate, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 };
    row.taxable += line.taxable;
    row.cgst += line.cgst;
    row.sgst += line.sgst;
    row.igst += line.igst;
    row.tax += line.tax;
    byRate.set(line.rate, row);
  }

  const sum = (key) => computed.reduce((total, line) => total + line[key], 0);
  const taxableTotal = sum('taxable');
  const taxTotal = sum('tax');
  const shipping = Math.max(0, scaled(invoice.shipping, 2));
  const beforeRounding = taxableTotal + taxTotal + shipping;
  const total = invoice.roundOff ? roundDiv(beforeRounding, 100) * 100 : beforeRounding;
  const amountPaid = Math.max(0, scaled(invoice.amountPaid, 2));

  return {
    taxMode,
    lines: computed,
    subtotal: sum('gross'),
    discountTotal: sum('discount'),
    invoiceDiscount,
    taxableTotal,
    cgst: sum('cgst'),
    sgst: sum('sgst'),
    igst: sum('igst'),
    taxTotal,
    taxSummary: [...byRate.values()].sort((a, b) => a.rate - b.rate),
    shipping,
    roundOff: total - beforeRounding,
    total,
    amountPaid,
    balanceDue: total - amountPaid,
  };
}
