/** The printed invoice: one function from invoice data to a DOM tree. Used for the live preview, print and PDF. */
import { formatDate } from '../domain/dates.js';
import { STATES } from '../domain/gstin.js';
import { formatMoney, toMinor } from '../domain/money.js';
import { amountInWords } from '../domain/words.js';
import { h } from './dom.js';

const percent = (basisPoints) => `${basisPoints / 100}%`;
const unitPrice = (item) => Math.max(0, toMinor(item.unitPrice) || 0);

/** Names of the taxes for an invoice, by tax system and mode. */
export function taxLabels(invoice, taxMode) {
  if (invoice.taxSystem !== 'gst') return { single: 'Tax' };
  return taxMode === 'split' ? { first: 'CGST', second: 'SGST' } : { single: 'IGST' };
}

function party(title, p) {
  return h('div', { class: 'paper__party' },
    h('p', { class: 'paper__label' }, title),
    h('p', { class: 'paper__name' }, p.name || '—'),
    p.address && h('p', { class: 'paper__lines' }, p.address),
    (p.phone || p.email) && h('p', null, [p.phone, p.email].filter(Boolean).join('  ·  ')),
    p.gstin && h('p', null, h('span', { class: 'paper__key' }, 'GSTIN '), p.gstin),
    p.state && STATES[p.state] && h('p', null, h('span', { class: 'paper__key' }, 'State '), `${STATES[p.state]} (${p.state})`));
}

const row = (label, value, cls = '') => h('tr', { class: cls }, h('th', { scope: 'row' }, label), h('td', null, value));

/**
 * @param {object} invoice
 * @param {ReturnType<typeof import('../domain/calc.js').computeInvoice>} totals
 * @returns {HTMLElement}
 */
export function renderDocument(invoice, totals) {
  const money = (minor) => formatMoney(minor, invoice.currency);
  const labels = taxLabels(invoice, totals.taxMode);
  const taxed = totals.taxMode !== 'none';
  const isTaxInvoice = invoice.taxSystem === 'gst' && Boolean(invoice.seller.gstin);
  const anyDiscount = totals.lines.some((line, i) => String(invoice.items[i].discountPct ?? '').trim() !== '' && line.discount > 0);

  const head = h('header', { class: 'paper__head' },
    h('div', { class: 'paper__seller' },
      invoice.seller.logo && h('img', { class: 'paper__logo', src: invoice.seller.logo, alt: '' }),
      h('div', null,
        h('p', { class: 'paper__business' }, invoice.seller.name || 'Your business name'),
        invoice.seller.address && h('p', { class: 'paper__lines' }, invoice.seller.address),
        (invoice.seller.phone || invoice.seller.email) && h('p', null, [invoice.seller.phone, invoice.seller.email].filter(Boolean).join('  ·  ')),
        invoice.seller.gstin && h('p', null, h('span', { class: 'paper__key' }, 'GSTIN '), invoice.seller.gstin))),
    h('div', { class: 'paper__meta' },
      h('p', { class: 'paper__title' }, isTaxInvoice ? 'Tax Invoice' : 'Invoice',
        invoice.status === 'draft' && h('span', { class: 'paper__draft' }, 'Draft')),
      h('table', null, h('tbody', null,
        row('Invoice no.', invoice.number || '—'),
        row('Date', formatDate(invoice.issueDate) || '—'),
        invoice.dueDate && row('Due date', formatDate(invoice.dueDate)),
        invoice.taxSystem === 'gst' && invoice.client.state && STATES[invoice.client.state]
          && row('Place of supply', STATES[invoice.client.state])))));

  const items = h('table', { class: 'paper__items' },
    h('thead', null, h('tr', null,
      h('th', { scope: 'col', class: 'c-n' }, '#'),
      h('th', { scope: 'col' }, 'Description'),
      h('th', { scope: 'col', class: 'c-r' }, 'Qty'),
      h('th', { scope: 'col', class: 'c-r' }, 'Rate'),
      anyDiscount && h('th', { scope: 'col', class: 'c-r' }, 'Disc.'),
      taxed && h('th', { scope: 'col', class: 'c-r' }, labels.single ?? 'GST'),
      h('th', { scope: 'col', class: 'c-r' }, 'Amount'))),
    h('tbody', null, invoice.items.map((item, i) => h('tr', null,
      h('td', { class: 'c-n' }, i + 1),
      h('td', null, item.description || '—', item.hsn && h('span', { class: 'paper__hsn' }, `HSN/SAC ${item.hsn}`)),
      h('td', { class: 'c-r' }, item.qty || '0'),
      h('td', { class: 'c-r' }, money(unitPrice(item))),
      anyDiscount && h('td', { class: 'c-r' }, String(item.discountPct ?? '').trim() ? `${item.discountPct}%` : ''),
      taxed && h('td', { class: 'c-r' }, percent(totals.lines[i].rate)),
      h('td', { class: 'c-r' }, money(totals.lines[i].gross))))));

  const sums = h('table', { class: 'paper__sums' }, h('tbody', null,
    row('Subtotal', money(totals.subtotal)),
    totals.discountTotal > 0 && row('Discount', `− ${money(totals.discountTotal)}`),
    taxed && (totals.discountTotal > 0 || invoice.pricesIncludeTax) && row('Taxable value', money(totals.taxableTotal)),
    taxed && labels.first && row(labels.first, money(totals.cgst)),
    taxed && labels.second && row(labels.second, money(totals.sgst)),
    taxed && labels.single && row(labels.single, money(totals.igst)),
    totals.shipping > 0 && row('Shipping', money(totals.shipping)),
    totals.roundOff !== 0 && row('Round off', `${totals.roundOff < 0 ? '− ' : ''}${money(Math.abs(totals.roundOff))}`),
    row('Total', money(totals.total), 'is-total'),
    totals.amountPaid > 0 && row('Paid', `− ${money(totals.amountPaid)}`),
    totals.amountPaid > 0 && row('Balance due', money(totals.balanceDue), 'is-due')));

  const summary = taxed && totals.taxSummary.length > 0 && h('table', { class: 'paper__tax' },
    h('thead', null, h('tr', null,
      h('th', { scope: 'col' }, 'Rate'),
      h('th', { scope: 'col', class: 'c-r' }, 'Taxable value'),
      labels.first && h('th', { scope: 'col', class: 'c-r' }, labels.first),
      labels.second && h('th', { scope: 'col', class: 'c-r' }, labels.second),
      labels.single && h('th', { scope: 'col', class: 'c-r' }, labels.single))),
    h('tbody', null, totals.taxSummary.map((line) => h('tr', null,
      h('td', null, percent(line.rate)),
      h('td', { class: 'c-r' }, money(line.taxable)),
      labels.first && h('td', { class: 'c-r' }, money(line.cgst)),
      labels.second && h('td', { class: 'c-r' }, money(line.sgst)),
      labels.single && h('td', { class: 'c-r' }, money(line.igst))))));

  return h('article', { class: 'paper', 'aria-label': `Invoice ${invoice.number}` },
    head,
    h('section', { class: 'paper__parties' }, party('Bill to', invoice.client)),
    items,
    h('section', { class: 'paper__bottom' },
      h('div', { class: 'paper__notes' },
        h('p', { class: 'paper__label' }, 'Amount in words'),
        h('p', { class: 'paper__words' }, amountInWords(totals.total, invoice.currency)),
        invoice.pricesIncludeTax && taxed && h('p', { class: 'paper__small' }, 'Rates shown include tax.'),
        summary,
        invoice.seller.bank && h('div', null, h('p', { class: 'paper__label' }, 'Payment details'), h('p', { class: 'paper__lines' }, invoice.seller.bank)),
        invoice.notes && h('div', null, h('p', { class: 'paper__label' }, 'Notes'), h('p', { class: 'paper__lines' }, invoice.notes))),
      sums),
    h('footer', { class: 'paper__foot' },
      h('div', null, invoice.terms && h('p', { class: 'paper__label' }, 'Terms'), invoice.terms && h('p', { class: 'paper__lines paper__small' }, invoice.terms)),
      h('div', { class: 'paper__sign' },
        invoice.seller.signature && h('img', { src: invoice.seller.signature, alt: 'Signature' }),
        h('p', null, `For ${invoice.seller.name || 'your business'}`),
        h('p', { class: 'paper__small' }, 'Authorised signatory'))));
}
