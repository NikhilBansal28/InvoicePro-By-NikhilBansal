/**
 * Sample data for trying the app. Every business here is made up; the GSTINs
 * are generated with a correct check character so they pass validation.
 */
import { addDays } from '../domain/dates.js';
import { gstinCheckChar } from '../domain/gstin.js';
import { toDecimalString } from '../domain/money.js';
import { createClient, createInvoice, createItem, DEFAULT_SETTINGS, totalsOf } from '../domain/model.js';
import { SCHEMA_VERSION } from './storage.js';

const gstin = (body) => body + gstinCheckChar(body);

/** @param {string} today ISO date; all sample dates are relative to it */
export function sampleData(today) {
  const settings = {
    ...DEFAULT_SETTINGS,
    business: {
      ...DEFAULT_SETTINGS.business,
      name: 'Northlight Design Studio',
      email: 'accounts@northlight.example',
      phone: '+91 98100 00000',
      address: '14 Sector 62\nNoida, Uttar Pradesh 201309',
      gstin: gstin('09AAKFN4821L1Z'),
      state: '09',
      bank: 'Bank: Example Bank, Noida\nAccount: 0000 1234 5678\nIFSC: EXMP0001234',
    },
  };

  const clients = [
    createClient({
      name: 'Lotus Retail LLP', email: 'finance@lotusretail.example', phone: '+91 120 400 0000',
      address: '3rd Floor, Trade Tower\nLucknow, Uttar Pradesh 226010', gstin: gstin('09AAFFL7340Q1Z'), state: '09',
    }),
    createClient({
      name: 'Kaveri Textiles Pvt Ltd', email: 'payables@kaveritextiles.example', phone: '+91 80 4000 0000',
      address: '27 Mill Road\nBengaluru, Karnataka 560001', gstin: gstin('29AACCK5512M1Z'), state: '29',
    }),
    createClient({
      name: 'Sagar Exports', email: 'ops@sagarexports.example', phone: '+91 22 6000 0000',
      address: 'Unit 8, Dockside Estate\nMumbai, Maharashtra 400001', gstin: gstin('27AAHFS9087R1Z'), state: '27',
    }),
  ];

  const item = (description, hsn, qty, unitPrice, taxRate = '18', discountPct = '') => createItem({
    description, hsn, qty, unitPrice, taxRate, discountPct,
  });

  const plan = [
    { client: 0, daysAgo: 70, paid: 'full', status: 'final', items: [item('Brand identity design', '998391', '1', '45000'), item('Stationery set', '998391', '1', '8500')] },
    { client: 1, daysAgo: 40, paid: '', status: 'final', items: [item('E-commerce storefront design', '998314', '1', '120000', '18', '10'), item('Product photography (per item)', '998387', '24', '650')] },
    { client: 2, daysAgo: 22, paid: 'full', status: 'final', items: [item('Packaging artwork', '998391', '6', '7200'), item('Printed samples', '4911', '50', '85', '12')] },
    { client: 0, daysAgo: 10, paid: '20000', status: 'final', items: [item('Monthly retainer, design support', '998391', '1', '38000'), item('Stock imagery licence', '997331', '12', '499.50')] },
    { client: 1, daysAgo: 3, paid: '', status: 'final', items: [item('Trade show booth graphics', '998361', '1', '64000'), item('Large-format printing', '4911', '18.5', '1150', '12')] },
    { client: 2, daysAgo: 0, paid: '', status: 'draft', items: [item('Website maintenance, quarter 4', '998314', '3', '9500')] },
  ];

  const invoices = [];
  for (const entry of plan) {
    const invoice = createInvoice(settings, invoices.map((inv) => inv.number), addDays(today, -entry.daysAgo));
    const { id, name, email, phone, address, gstin: clientGstin, state } = clients[entry.client];
    Object.assign(invoice, {
      status: entry.status,
      client: { id, name, email, phone, address, gstin: clientGstin, state },
      items: entry.items,
      notes: 'Thank you for your business.',
    });
    invoice.amountPaid = entry.paid === 'full' ? toDecimalString(totalsOf(invoice).total) : entry.paid;
    invoices.push(invoice);
  }

  return { schemaVersion: SCHEMA_VERSION, settings, clients, invoices };
}
