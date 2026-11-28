/**
 * Backup and export. The data lives only in the user's browser, so a JSON
 * backup they can keep, and a CSV they can hand to an accountant, matter.
 */
import { toDecimalString } from '../domain/money.js';
import { statusOf, totalsOf } from '../domain/model.js';
import { migrate, SCHEMA_VERSION } from './storage.js';

const APP = 'InvoicePro';

export function exportBackup(state, now = new Date()) {
  return JSON.stringify({ app: APP, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), data: state }, null, 2);
}

/**
 * Parse a backup file. Throws an Error with a message fit to show the user.
 * @param {string} text
 */
export function importBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || parsed.app !== APP || typeof parsed.data !== 'object') {
    throw new Error('This file is not an InvoicePro backup.');
  }
  return migrate(parsed.data);
}

/**
 * One CSV cell. Values that a spreadsheet would run as a formula (a leading =, +, - or at sign)
 * are prefixed with an apostrophe, since client names are user-supplied text.
 */
export function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const toCsv = (rows) => rows.map((row) => row.map(csvCell).join(',')).join('\r\n');

export function invoicesToCsv(invoices, today) {
  const header = ['Invoice number', 'Invoice date', 'Due date', 'Client', 'Client GSTIN', 'Status', 'Currency',
    'Taxable value', 'CGST', 'SGST', 'IGST', 'Total', 'Paid', 'Balance due'];
  const rows = invoices.map((invoice) => {
    const totals = totalsOf(invoice);
    const text = [invoice.number, invoice.issueDate, invoice.dueDate, invoice.client?.name, invoice.client?.gstin,
      statusOf(invoice, today, totals), invoice.currency].map(csvCell);
    // Amounts are written as plain decimals, not through csvCell, so a negative balance keeps its sign.
    const amounts = [totals.taxableTotal, totals.cgst, totals.sgst, totals.igst, totals.total, totals.amountPaid,
      totals.balanceDue].map(toDecimalString);
    return [...text, ...amounts].join(',');
  });
  return [header.map(csvCell).join(','), ...rows].join('\r\n');
}
