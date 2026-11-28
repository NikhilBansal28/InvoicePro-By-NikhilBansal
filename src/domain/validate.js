/**
 * Validation. Returns a map from field path ("client.name", "items.2.qty") to
 * a message a person can act on. An empty map means the invoice can be issued.
 */
import { isValidDate } from './dates.js';
import { checkGstin, STATES } from './gstin.js';
import { parseScaled } from './money.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const blank = (value) => value === undefined || value === null || String(value).trim() === '';

function checkParty(party, path, label, errors) {
  if (blank(party?.name)) errors[`${path}.name`] = `Enter the ${label} name.`;
  if (!blank(party?.email) && !EMAIL.test(String(party.email).trim())) errors[`${path}.email`] = 'Enter a valid email address.';
  if (!blank(party?.gstin)) {
    const result = checkGstin(party.gstin);
    if ('reason' in result) errors[`${path}.gstin`] = `${label[0].toUpperCase()}${label.slice(1)} GSTIN: ${result.reason}`;
    else if (!blank(party.state) && party.state !== result.state) {
      errors[`${path}.state`] = `The GSTIN belongs to ${STATES[result.state]}. The state must match it.`;
    }
  }
}

/**
 * @param {unknown} value
 * @param {{path: string, label: string, scale: number, min?: number, max?: number, required?: boolean, minExclusive?: number}} rule
 * @param {Record<string, string>} errors
 */
function checkNumber(value, { path, label, scale, min, max, required, minExclusive }, errors) {
  if (blank(value)) {
    if (required) errors[path] = `Enter ${label}.`;
    return;
  }
  const parsed = parseScaled(value, scale);
  const unit = 10 ** scale;
  if (Number.isNaN(parsed)) errors[path] = `${label[0].toUpperCase()}${label.slice(1)} must be a number.`;
  else if (minExclusive !== undefined && parsed <= minExclusive * unit) errors[path] = `${label[0].toUpperCase()}${label.slice(1)} must be more than ${minExclusive}.`;
  else if (min !== undefined && parsed < min * unit) errors[path] = `${label[0].toUpperCase()}${label.slice(1)} cannot be less than ${min}.`;
  else if (max !== undefined && parsed > max * unit) errors[path] = `${label[0].toUpperCase()}${label.slice(1)} cannot be more than ${max}.`;
}

/**
 * @param {object} invoice
 * @param {{otherNumbers?: string[]}} [context] numbers used by other invoices
 * @returns {Record<string, string>}
 */
export function validateInvoice(invoice, context = {}) {
  /** @type {Record<string, string>} */
  const errors = {};

  if (blank(invoice.number)) errors.number = 'Enter an invoice number.';
  else if (context.otherNumbers?.includes(String(invoice.number).trim())) errors.number = 'Another invoice already uses this number.';

  if (!isValidDate(invoice.issueDate)) errors.issueDate = 'Enter the invoice date.';
  if (!blank(invoice.dueDate)) {
    if (!isValidDate(invoice.dueDate)) errors.dueDate = 'Enter a valid due date.';
    else if (isValidDate(invoice.issueDate) && invoice.dueDate < invoice.issueDate) errors.dueDate = 'The due date cannot be before the invoice date.';
  }

  checkParty(invoice.seller, 'seller', 'business', errors);
  checkParty(invoice.client, 'client', 'client', errors);

  const items = invoice.items ?? [];
  if (items.length === 0) errors.items = 'Add at least one item.';
  items.forEach((item, i) => {
    if (blank(item.description)) errors[`items.${i}.description`] = 'Describe the item.';
    checkNumber(item.qty, { path: `items.${i}.qty`, label: 'a quantity', scale: 3, minExclusive: 0, required: true }, errors);
    checkNumber(item.unitPrice, { path: `items.${i}.unitPrice`, label: 'a rate', scale: 2, min: 0, required: true }, errors);
    checkNumber(item.discountPct, { path: `items.${i}.discountPct`, label: 'discount', scale: 2, min: 0, max: 100 }, errors);
    checkNumber(item.taxRate, { path: `items.${i}.taxRate`, label: 'tax rate', scale: 2, min: 0, max: 100 }, errors);
  });

  const discount = invoice.discount ?? {};
  checkNumber(discount.value, {
    path: 'discount.value', label: 'discount', scale: 2, min: 0, max: discount.type === 'amount' ? undefined : 100,
  }, errors);
  checkNumber(invoice.shipping, { path: 'shipping', label: 'shipping', scale: 2, min: 0 }, errors);
  checkNumber(invoice.amountPaid, { path: 'amountPaid', label: 'amount paid', scale: 2, min: 0 }, errors);

  return errors;
}

/** Validation for a saved client or the business profile (name, email, GSTIN). */
export function validateParty(party, label = 'client') {
  /** @type {Record<string, string>} */
  const errors = {};
  checkParty(party, 'party', label, errors);
  return Object.fromEntries(Object.entries(errors).map(([path, message]) => [path.replace('party.', ''), message]));
}
