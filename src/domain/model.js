/**
 * The invoice model: factories, derived totals and derived status.
 * An invoice keeps a snapshot of the seller and client as they were when it
 * was written, so later edits to the business profile never rewrite history.
 */
import { computeInvoice } from './calc.js';
import { addDays } from './dates.js';
import { resolveTaxMode } from './gstin.js';
import { nextInvoiceNumber } from './numbering.js';

export const DEFAULT_SETTINGS = Object.freeze({
  business: Object.freeze({ name: '', email: '', phone: '', address: '', gstin: '', state: '', logo: '', signature: '', bank: '' }),
  currency: 'INR',
  taxSystem: 'gst',
  defaultTaxRate: '18',
  paymentTermsDays: 15,
  numberPrefix: 'INV',
  numberPad: 4,
  yearStartMonth: 4,
  notes: '',
  terms: '1. Payment is due by the date shown above.\n2. Please quote the invoice number with your payment.',
});

const newId = () => globalThis.crypto.randomUUID();

export function createItem(overrides = {}) {
  return { id: newId(), description: '', hsn: '', qty: '1', unitPrice: '', discountPct: '', taxRate: '18', ...overrides };
}

export function createClient(overrides = {}) {
  return { id: newId(), name: '', email: '', phone: '', address: '', gstin: '', state: '', ...overrides };
}

/**
 * A new draft invoice with the next number in the series.
 * @param {object} settings
 * @param {string[]} existingNumbers
 * @param {string} today ISO date
 */
export function createInvoice(settings, existingNumbers, today) {
  const now = new Date().toISOString();
  return {
    id: newId(),
    number: nextInvoiceNumber(existingNumbers, {
      prefix: settings.numberPrefix, pad: Number(settings.numberPad) || 4, yearStartMonth: Number(settings.yearStartMonth) || 4,
    }, today),
    status: 'draft',
    issueDate: today,
    dueDate: addDays(today, Number(settings.paymentTermsDays) || 0),
    currency: settings.currency,
    taxSystem: settings.taxSystem,
    seller: { ...settings.business },
    client: { id: '', name: '', email: '', phone: '', address: '', gstin: '', state: '' },
    items: [createItem({ taxRate: settings.taxSystem === 'none' ? '0' : settings.defaultTaxRate })],
    discount: { type: 'percent', value: '' },
    shipping: '',
    pricesIncludeTax: false,
    roundOff: settings.currency === 'INR',
    amountPaid: '',
    notes: settings.notes,
    terms: settings.terms,
    createdAt: now,
    updatedAt: now,
  };
}

/** A copy of an invoice as a fresh draft with a new number and no payment. */
export function duplicateInvoice(invoice, settings, existingNumbers, today) {
  const fresh = createInvoice(settings, existingNumbers, today);
  return {
    ...structuredClone(invoice),
    id: fresh.id,
    number: fresh.number,
    status: 'draft',
    issueDate: fresh.issueDate,
    dueDate: fresh.dueDate,
    amountPaid: '',
    items: invoice.items.map((item) => ({ ...item, id: newId() })),
    createdAt: fresh.createdAt,
    updatedAt: fresh.updatedAt,
  };
}

export const taxModeOf = (invoice) => resolveTaxMode(invoice.taxSystem, invoice.seller?.state, invoice.client?.state);

export const totalsOf = (invoice) => computeInvoice({ ...invoice, taxMode: taxModeOf(invoice) });

/**
 * Status is derived from the facts, never stored separately from them.
 * @returns {'draft' | 'paid' | 'overdue' | 'partial' | 'unpaid'}
 */
export function statusOf(invoice, today, totals = totalsOf(invoice)) {
  if (invoice.status === 'draft') return 'draft';
  if (totals.total > 0 && totals.balanceDue <= 0) return 'paid';
  if (invoice.dueDate && invoice.dueDate < today) return 'overdue';
  return totals.amountPaid > 0 ? 'partial' : 'unpaid';
}

/** True once the user has typed something worth keeping. */
export function hasContent(invoice) {
  return Boolean(invoice.client?.name?.trim())
    || invoice.items.some((item) => item.description?.trim() || String(item.unitPrice ?? '').trim());
}
