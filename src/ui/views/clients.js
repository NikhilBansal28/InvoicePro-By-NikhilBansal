/** Saved clients: a list, and one form used for both adding and editing. */
import { checkGstin, STATES } from '../../domain/gstin.js';
import { formatMoney } from '../../domain/money.js';
import { createClient, statusOf, totalsOf } from '../../domain/model.js';
import { validateParty } from '../../domain/validate.js';
import { button, field, h, input, select, setPath, showFieldErrors, textarea } from '../dom.js';

const STATE_OPTIONS = [['', 'Select a state'], ...Object.entries(STATES).map(([code, name]) => [code, `${name} (${code})`])];

export function clientsView(ctx) {
  const { clients, invoices, settings } = ctx.repo.state;
  const today = ctx.today();
  const el = h('div', { class: 'page' });
  const formHost = h('div');

  /** Total still owed by a client, across issued invoices in the default currency. */
  function owed(client) {
    return invoices
      .filter((inv) => inv.client.id === client.id && inv.currency === settings.currency && statusOf(inv, today) !== 'draft')
      .reduce((sum, inv) => sum + Math.max(0, totalsOf(inv).balanceDue), 0);
  }

  function edit(existing) {
    const draft = existing ? { ...existing } : createClient();
    const form = h('form', {
      class: 'card', noValidate: true,
      oninput: (e) => {
        const path = e.target.dataset?.path;
        if (!path) return;
        setPath(draft, path, e.target.value);
        if (path === 'gstin') {
          const result = checkGstin(draft.gstin);
          if (result.valid) {
            draft.gstin = result.gstin;
            draft.state = result.state;
            form.querySelector('[data-path="state"]').value = result.state;
          }
        }
      },
      onsubmit: (e) => {
        e.preventDefault();
        const errors = validateParty(draft);
        showFieldErrors(form, errors);
        const first = Object.keys(errors)[0];
        if (first) { form.querySelector(`[data-path="${first}"]`)?.focus(); return; }
        if (ctx.saved(ctx.repo.saveClient(draft))) {
          ctx.toast(existing ? 'Client updated.' : 'Client added.');
          ctx.refresh();
        }
      },
    },
    h('h2', null, existing ? `Edit ${existing.name}` : 'New client'),
    h('div', { class: 'grid grid--2' },
      field('Client name', input('name', draft.name, { autocomplete: 'organization' })),
      field('Email', input('email', draft.email, { type: 'email' })),
      field('Phone', input('phone', draft.phone, { inputMode: 'tel' })),
      field('GSTIN', input('gstin', draft.gstin, { maxLength: 15, class: 'upper' }), { hint: 'Optional.' }),
      field('Address', textarea('address', draft.address, { rows: 2 }), { cls: 'field--wide' }),
      field('State', select('state', draft.state, STATE_OPTIONS))),
    h('div', { class: 'row-end' },
      button('Cancel', () => formHost.replaceChildren()),
      h('button', { type: 'submit', class: 'btn btn--primary' }, existing ? 'Save changes' : 'Add client')));
    formHost.replaceChildren(form);
    form.querySelector('input')?.focus();
  }

  async function remove(client) {
    if (!(await ctx.confirm(`Remove ${client.name} from saved clients? Invoices already written for them are kept.`, { action: 'Remove' }))) return;
    if (ctx.saved(ctx.repo.deleteClient(client.id))) { ctx.toast('Client removed.'); ctx.refresh(); }
  }

  el.append(
    h('div', { class: 'page__head' },
      h('div', null, h('h1', null, 'Clients'), h('p', { class: 'muted' }, 'Saved clients fill an invoice in one click.')),
      h('div', { class: 'page__actions' }, button('New client', () => edit(null), { kind: 'primary' }))),
    formHost,
    clients.length === 0
      ? h('div', { class: 'empty' }, h('h2', null, 'No saved clients'), h('p', null, 'Add one here, or use "Save to clients" while writing an invoice.'))
      : h('section', { class: 'card' }, h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', null, h('tr', null,
          ...['Client', 'Contact', 'GSTIN', 'State'].map((t) => h('th', { scope: 'col' }, t)),
          h('th', { scope: 'col', class: 'c-r' }, 'Owed'), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Actions')))),
        h('tbody', null, [...clients].sort((a, b) => a.name.localeCompare(b.name)).map((client) => h('tr', null,
          h('td', null, h('strong', null, client.name)),
          h('td', null, [client.email, client.phone].filter(Boolean).join(' · ') || h('span', { class: 'muted' }, '—')),
          h('td', null, client.gstin || h('span', { class: 'muted' }, '—')),
          h('td', null, STATES[client.state] ?? h('span', { class: 'muted' }, '—')),
          h('td', { class: 'c-r' }, formatMoney(owed(client), settings.currency)),
          h('td', { class: 'c-r nowrap' },
            button('Edit', () => edit(client), { kind: 'quiet', 'aria-label': `Edit ${client.name}` }),
            button('Remove', () => remove(client), { kind: 'danger-quiet', 'aria-label': `Remove ${client.name}` })))))))));
  return { el };
}
