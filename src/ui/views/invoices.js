/** Invoice list: what is owed, what is late, and every invoice with search and status filters. */
import { invoicesToCsv } from '../../data/backup.js';
import { sampleData } from '../../data/sample.js';
import { formatDate } from '../../domain/dates.js';
import { formatMoney } from '../../domain/money.js';
import { createInvoice, statusOf, totalsOf } from '../../domain/model.js';
import { badge, button, h } from '../dom.js';
import { download } from '../files.js';

/** A byte-order mark makes Excel read the CSV as UTF-8, so the rupee sign and names survive. */
const BOM = String.fromCharCode(0xfeff);
const FILTERS = [['all', 'All'], ['draft', 'Draft'], ['unpaid', 'Unpaid'], ['overdue', 'Overdue'], ['paid', 'Paid']];

export function invoicesView(ctx) {
  const today = ctx.today();
  const { settings } = ctx.repo.state;
  const rows = ctx.repo.state.invoices
    .map((invoice) => {
      const totals = totalsOf(invoice);
      return { invoice, totals, status: statusOf(invoice, today, totals) };
    })
    .sort((a, b) => b.invoice.issueDate.localeCompare(a.invoice.issueDate) || b.invoice.number.localeCompare(a.invoice.number));

  let filter = 'all';
  let query = '';

  function newInvoice() {
    const invoice = createInvoice(ctx.repo.state.settings, ctx.repo.state.invoices.map((inv) => inv.number), today);
    if (ctx.saved(ctx.repo.saveInvoice(invoice))) ctx.navigate(`/invoices/${invoice.id}`);
  }

  const el = h('div', { class: 'page' });
  const header = h('div', { class: 'page__head' },
    h('div', null, h('h1', null, 'Invoices'), h('p', { class: 'muted' }, settings.business.name || 'Add your business details in Settings to see them on every invoice.')),
    h('div', { class: 'page__actions' },
      rows.length > 0 && button('Export CSV', () => download(`invoices-${today}.csv`, `${BOM}${invoicesToCsv(rows.map((r) => r.invoice), today)}`, 'text/csv;charset=utf-8')),
      button('New invoice', newInvoice, { kind: 'primary' })));

  if (rows.length === 0) {
    el.append(header, h('div', { class: 'empty' },
      h('h2', null, 'No invoices yet'),
      h('p', null, 'Create your first invoice, or load sample data to see how the app works with real figures.'),
      h('div', { class: 'empty__actions' },
        button('New invoice', newInvoice, { kind: 'primary' }),
        button('Load sample data', () => {
          if (ctx.saved(ctx.repo.replaceAll(sampleData(today)))) {
            ctx.toast('Sample data loaded. You can erase it in Settings.');
            ctx.refresh();
          }
        }))));
    return { el };
  }

  // Money figures are for one currency; invoices in another are counted but not summed.
  const inCurrency = rows.filter((r) => r.invoice.currency === settings.currency && r.status !== 'draft');
  const sum = (list, pick) => list.reduce((total, r) => total + pick(r), 0);
  const money = (minor) => formatMoney(minor, settings.currency);
  const open = inCurrency.filter((r) => r.status !== 'paid');
  const overdue = inCurrency.filter((r) => r.status === 'overdue');
  const stat = (label, value, note, cls = '') => h('div', { class: `stat ${cls}`.trim() },
    h('p', { class: 'stat__label' }, label), h('p', { class: 'stat__value' }, value), h('p', { class: 'stat__note' }, note));

  const stats = h('section', { class: 'stats', 'aria-label': 'Summary' },
    stat('Outstanding', money(sum(open, (r) => r.totals.balanceDue)), `${open.length} unpaid invoice${open.length === 1 ? '' : 's'}`),
    stat('Overdue', money(sum(overdue, (r) => r.totals.balanceDue)), overdue.length ? `${overdue.length} past the due date` : 'Nothing is late', overdue.length ? 'stat--alert' : ''),
    stat('Received', money(sum(inCurrency, (r) => Math.min(r.totals.amountPaid, r.totals.total))), 'Payments recorded'),
    stat('Invoiced', money(sum(inCurrency, (r) => r.totals.total)), `${inCurrency.length} issued, ${rows.length - inCurrency.length} draft or other currency`));

  const body = h('tbody');
  const count = h('p', { class: 'muted', role: 'status' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by status' });

  function draw() {
    chips.replaceChildren(...FILTERS.map(([value, label]) => {
      const n = value === 'all' ? rows.length : rows.filter((r) => matches(r, value)).length;
      return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(filter === value), onclick: () => { filter = value; draw(); } }, `${label} `, h('span', null, n));
    }));
    const q = query.trim().toLowerCase();
    const visible = rows.filter((r) => matches(r, filter)
      && (!q || r.invoice.number.toLowerCase().includes(q) || (r.invoice.client.name ?? '').toLowerCase().includes(q)));
    count.textContent = visible.length === rows.length ? `${rows.length} invoices` : `${visible.length} of ${rows.length} invoices`;
    body.replaceChildren(...visible.map((r) => h('tr', null,
      h('td', null, h('a', { href: `#/invoices/${r.invoice.id}`, class: 'rowlink' }, r.invoice.number || 'No number')),
      h('td', null, r.invoice.client.name || h('span', { class: 'muted' }, 'No client yet')),
      h('td', null, formatDate(r.invoice.issueDate)),
      h('td', null, formatDate(r.invoice.dueDate)),
      h('td', null, badge(r.status)),
      h('td', { class: 'c-r' }, formatMoney(r.totals.total, r.invoice.currency)),
      h('td', { class: 'c-r' }, formatMoney(r.totals.balanceDue, r.invoice.currency)))));
    if (visible.length === 0) body.append(h('tr', null, h('td', { colSpan: 7, class: 'muted center' }, 'No invoices match.')));
  }

  /** "Unpaid" covers part-paid invoices too: both still have money to collect. */
  function matches(r, value) {
    if (value === 'all') return true;
    if (value === 'unpaid') return r.status === 'unpaid' || r.status === 'partial';
    return r.status === value;
  }

  const search = h('input', {
    type: 'search', placeholder: 'Search by number or client', 'aria-label': 'Search invoices', class: 'search',
    oninput: (e) => { query = e.target.value; draw(); },
  });

  draw();
  el.append(header, stats,
    h('section', { class: 'card' },
      h('div', { class: 'toolbar' }, chips, search),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', null, h('tr', null,
          ...['Number', 'Client', 'Date', 'Due', 'Status'].map((t) => h('th', { scope: 'col' }, t)),
          h('th', { scope: 'col', class: 'c-r' }, 'Total'), h('th', { scope: 'col', class: 'c-r' }, 'Balance'))),
        body)),
      count));
  return { el };
}
