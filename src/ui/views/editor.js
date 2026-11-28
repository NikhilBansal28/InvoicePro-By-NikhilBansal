/**
 * Invoice editor: a form on the left, the printed invoice on the right.
 * Every keystroke updates a draft object, recomputes the totals, redraws the
 * preview and schedules a save, so there is no Save button to forget.
 */
import { checkGstin, STATES } from '../../domain/gstin.js';
import { CURRENCIES, formatMoney, toDecimalString } from '../../domain/money.js';
import { createClient, createItem, duplicateInvoice, hasContent, statusOf, totalsOf } from '../../domain/model.js';
import { validateInvoice } from '../../domain/validate.js';
import { renderDocument, taxLabels } from '../document.js';
import { badge, button, debounce, decimalInput, field, h, input, select, setPath, showFieldErrors, textarea } from '../dom.js';
import { fileSafe, savePdf } from '../files.js';

const STATE_OPTIONS = [['', 'Select a state'], ...Object.entries(STATES).map(([code, name]) => [code, `${name} (${code})`])];

export function editorView(ctx, id) {
  const stored = ctx.repo.getInvoice(id);
  if (!stored) {
    return { el: h('div', { class: 'empty' }, h('h1', null, 'Invoice not found'), h('p', null, 'It may have been deleted.'), h('a', { class: 'btn btn--primary', href: '#/invoices' }, 'Back to invoices')) };
  }

  const draft = structuredClone(stored);
  let totals = totalsOf(draft);
  let errors = {};
  let checking = draft.status !== 'draft'; // issued invoices are always held to the rules
  let removed = false;

  const el = h('div', { class: 'editor' });
  const bar = h('div', { class: 'editor__bar no-print' });
  const form = h('form', { class: 'editor__form no-print', noValidate: true, onsubmit: (e) => e.preventDefault() });
  const preview = h('div', { class: 'editor__preview' });
  const saveState = h('span', { class: 'muted save-state', role: 'status' }, 'All changes saved');
  const sumsBody = h('tbody');
  const problems = h('div', { class: 'problems', role: 'alert', hidden: true });

  const money = (minor) => formatMoney(minor, draft.currency);
  const otherNumbers = () => ctx.repo.state.invoices.filter((inv) => inv.id !== draft.id).map((inv) => inv.number);

  const save = debounce(() => {
    if (removed) return;
    saveState.textContent = ctx.saved(ctx.repo.saveInvoice(draft)) ? 'All changes saved' : 'Not saved';
  }, 350);

  // ---------- drawing ----------

  function drawBar() {
    const status = statusOf(draft, ctx.today(), totals);
    bar.replaceChildren(
      h('div', { class: 'editor__title' },
        h('a', { href: '#/invoices', class: 'back', 'aria-label': 'Back to invoices' }, '← Invoices'),
        h('h1', null, draft.number || 'Invoice'), badge(status), saveState),
      h('div', { class: 'editor__actions' },
        draft.status === 'draft'
          ? button('Issue invoice', issue, { kind: 'primary' })
          : status !== 'paid' && button('Mark as paid', markPaid, { kind: 'primary' }),
        draft.status !== 'draft' && button('Back to draft', () => { draft.status = 'draft'; checking = false; errors = {}; changed(true); }),
        button('Print', () => guarded(() => window.print())),
        button('Download PDF', () => guarded(downloadPdf)),
        button('Duplicate', duplicate),
        button('Delete', remove, { kind: 'danger-quiet' })));
  }

  function itemRow(item, i) {
    const amount = h('output', { class: 'item__amount', 'data-line': i }, money(totals.lines[i]?.gross ?? 0));
    const cell = (label, control, cls) => {
      control.setAttribute('aria-label', `${label}, item ${i + 1}`);
      return h('div', { class: `item__cell ${cls}` }, h('span', { class: 'item__label', 'aria-hidden': 'true' }, label), control);
    };
    return h('div', { class: 'item', role: 'group', 'aria-label': `Item ${i + 1}` },
      cell('Description', input(`items.${i}.description`, item.description, { placeholder: 'What you are charging for' }), 'item__desc'),
      cell('HSN/SAC', input(`items.${i}.hsn`, item.hsn, { inputMode: 'numeric' }), 'item__hsn'),
      cell('Qty', decimalInput(`items.${i}.qty`, item.qty), 'item__qty'),
      cell('Rate', decimalInput(`items.${i}.unitPrice`, item.unitPrice, { placeholder: '0.00' }), 'item__rate'),
      cell('Disc %', decimalInput(`items.${i}.discountPct`, item.discountPct, { placeholder: '0' }), 'item__disc'),
      draft.taxSystem !== 'none' && cell('Tax %', decimalInput(`items.${i}.taxRate`, item.taxRate, { list: 'tax-rates' }), 'item__tax'),
      h('div', { class: 'item__cell item__total' }, h('span', { class: 'item__label', 'aria-hidden': 'true' }, 'Amount'), amount),
      h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': `Remove item ${i + 1}`, title: 'Remove item', disabled: draft.items.length === 1,
        onclick: () => { draft.items.splice(i, 1); drawForm(); changed(); },
      }, '×'));
  }

  function drawForm() {
    const clients = ctx.repo.state.clients;
    const picker = clients.length > 0 && h('select', {
      'aria-label': 'Fill from a saved client', class: 'picker',
      onchange: (e) => {
        const client = clients.find((c) => c.id === e.target.value);
        if (!client) return;
        const { id: clientId, name, email, phone, address, gstin, state } = client;
        draft.client = { id: clientId, name, email, phone, address, gstin, state };
        drawForm();
        changed();
      },
    }, h('option', { value: '' }, 'Choose a saved client'), clients.map((c) => h('option', { value: c.id, selected: c.id === draft.client.id }, c.name)));

    form.replaceChildren(
      problems,
      h('fieldset', { class: 'card' }, h('legend', null, 'Invoice'),
        h('div', { class: 'grid grid--3' },
          field('Invoice number', input('number', draft.number)),
          field('Invoice date', input('issueDate', draft.issueDate, { type: 'date' })),
          field('Due date', input('dueDate', draft.dueDate, { type: 'date' })))),

      h('fieldset', { class: 'card' }, h('legend', null, 'Bill to'),
        picker,
        h('div', { class: 'grid grid--2' },
          field('Client name', input('client.name', draft.client.name, { autocomplete: 'organization' })),
          field('Email', input('client.email', draft.client.email, { type: 'email', inputMode: 'email' })),
          field('Phone', input('client.phone', draft.client.phone, { inputMode: 'tel' })),
          draft.taxSystem === 'gst' && field('GSTIN', input('client.gstin', draft.client.gstin, { maxLength: 15, class: 'upper' }), { hint: 'Optional. Checked as you type.' }),
          field('Address', textarea('client.address', draft.client.address, { rows: 2 }), { cls: 'field--wide' }),
          draft.taxSystem === 'gst' && field('State (place of supply)', select('client.state', draft.client.state, STATE_OPTIONS), { hint: 'Decides CGST + SGST or IGST.' })),
        h('div', { class: 'row-end' }, button('Save to clients', saveClient))),

      h('fieldset', { class: 'card' }, h('legend', null, 'Items'),
        h('datalist', { id: 'tax-rates' }, ['0', '5', '12', '18', '28'].map((rate) => h('option', { value: rate }))),
        h('div', { class: `items ${draft.taxSystem === 'none' ? 'items--notax' : ''}` }, draft.items.map(itemRow)),
        h('div', { class: 'row-start' }, button('+ Add item', () => {
          const last = draft.items[draft.items.length - 1];
          draft.items.push(createItem({ taxRate: last?.taxRate ?? '18' }));
          drawForm();
          changed();
          form.querySelector(`[data-path="items.${draft.items.length - 1}.description"]`)?.focus();
        }))),

      h('fieldset', { class: 'card' }, h('legend', null, 'Totals'),
        h('div', { class: 'totals' },
          h('div', { class: 'grid grid--2' },
            field('Invoice discount', h('div', { class: 'joined' },
              decimalInput('discount.value', draft.discount.value, { placeholder: '0', 'aria-label': 'Invoice discount value' }),
              select('discount.type', draft.discount.type, [['percent', '%'], ['amount', draft.currency]], { 'aria-label': 'Discount type' }))),
            field('Shipping', decimalInput('shipping', draft.shipping, { placeholder: '0.00' })),
            field('Amount paid', decimalInput('amountPaid', draft.amountPaid, { placeholder: '0.00' })),
            field('Currency', select('currency', draft.currency, Object.entries(CURRENCIES).map(([code, c]) => [code, c.label]))),
            h('label', { class: 'check' }, h('input', { type: 'checkbox', 'data-path': 'pricesIncludeTax', checked: draft.pricesIncludeTax, disabled: draft.taxSystem === 'none' }), 'Rates include tax'),
            h('label', { class: 'check' }, h('input', { type: 'checkbox', 'data-path': 'roundOff', checked: draft.roundOff }), 'Round the total to a whole amount')),
          h('table', { class: 'sums', 'aria-live': 'polite' }, sumsBody))),

      h('fieldset', { class: 'card' }, h('legend', null, 'Notes and terms'),
        h('div', { class: 'grid grid--2' },
          field('Notes', textarea('notes', draft.notes, { placeholder: 'Shown on the invoice' })),
          field('Terms', textarea('terms', draft.terms)))));
    drawTotals();
    showProblems();
  }

  function drawTotals() {
    const labels = taxLabels(draft, totals.taxMode);
    const line = (label, value, cls = '') => h('tr', { class: cls }, h('th', { scope: 'row' }, label), h('td', null, value));
    sumsBody.replaceChildren(...[
      line('Subtotal', money(totals.subtotal)),
      totals.discountTotal > 0 && line('Discount', `− ${money(totals.discountTotal)}`),
      totals.taxMode !== 'none' && line('Taxable value', money(totals.taxableTotal)),
      labels.first && totals.taxMode === 'split' && line(labels.first, money(totals.cgst)),
      labels.second && totals.taxMode === 'split' && line(labels.second, money(totals.sgst)),
      labels.single && totals.taxMode === 'single' && line(labels.single, money(totals.igst)),
      totals.shipping > 0 && line('Shipping', money(totals.shipping)),
      totals.roundOff !== 0 && line('Round off', `${totals.roundOff < 0 ? '− ' : ''}${money(Math.abs(totals.roundOff))}`),
      line('Total', money(totals.total), 'is-total'),
      totals.amountPaid > 0 && line('Balance due', money(totals.balanceDue), 'is-due'),
    ].filter(Boolean));
    for (const output of form.querySelectorAll('[data-line]')) {
      output.textContent = money(totals.lines[Number(/** @type {HTMLElement} */ (output).dataset.line)]?.gross ?? 0);
    }
  }

  function showProblems() {
    showFieldErrors(form, errors);
    const list = Object.entries(errors);
    problems.hidden = list.length === 0;
    problems.replaceChildren(
      h('p', null, `Fix ${list.length === 1 ? 'this' : `these ${list.length} things`} before the invoice can be issued:`),
      h('ul', null, list.map(([path, message]) => {
        const row = /^items\.(\d+)\./.exec(path);
        return h('li', null, h('a', { href: '#', onclick: (e) => { e.preventDefault(); form.querySelector(`[data-path="${path}"]`)?.focus(); } },
          row ? `Item ${Number(row[1]) + 1}: ${message}` : message));
      })));
  }

  // ---------- behaviour ----------

  /** Recompute and redraw after the draft changes. `full` also rebuilds the form. */
  function changed(full = false) {
    totals = totalsOf(draft);
    errors = checking ? validateInvoice(draft, { otherNumbers: otherNumbers() }) : {};
    if (full) drawForm(); else { drawTotals(); showProblems(); }
    drawBar();
    preview.replaceChildren(renderDocument(draft, totals));
    saveState.textContent = 'Saving…';
    save();
  }

  function onInput(event) {
    const control = /** @type {HTMLInputElement} */ (event.target);
    const path = control.dataset?.path;
    if (!path) return;
    setPath(draft, path, control.type === 'checkbox' ? control.checked : control.value);
    if (path === 'client.gstin') {
      // A valid GSTIN carries its state, so fill the place of supply for the user.
      const result = checkGstin(control.value);
      if (result.valid) {
        draft.client.gstin = result.gstin;
        draft.client.state = result.state;
        const stateSelect = /** @type {HTMLSelectElement | null} */ (form.querySelector('[data-path="client.state"]'));
        if (stateSelect) stateSelect.value = result.state;
      }
    }
    if (path === 'currency') {
      const amountOption = form.querySelector('[data-path="discount.type"] option[value="amount"]');
      if (amountOption) amountOption.textContent = draft.currency;
    }
    changed();
  }

  function validateNow() {
    checking = true;
    errors = validateInvoice(draft, { otherNumbers: otherNumbers() });
    showProblems();
    const first = Object.keys(errors)[0];
    if (first) {
      problems.scrollIntoView({ block: 'center', behavior: 'smooth' });
      form.querySelector(`[data-path="${first}"]`)?.focus({ preventScroll: true });
    }
    return !first;
  }

  /** Run an action that needs a complete invoice (print, PDF). Drafts may still be previewed on screen. */
  function guarded(action) {
    if (validateNow()) action();
    else ctx.toast('Finish the highlighted fields first.', 'error');
  }

  function issue() {
    if (!validateNow()) { ctx.toast('Finish the highlighted fields first.', 'error'); return; }
    draft.status = 'final';
    changed();
    ctx.toast(`Invoice ${draft.number} issued.`);
  }

  function markPaid() {
    draft.amountPaid = toDecimalString(totals.total);
    changed(true);
    ctx.toast(`Invoice ${draft.number} marked as paid.`);
  }

  async function downloadPdf() {
    ctx.toast('Preparing the PDF…');
    try {
      await savePdf(renderDocument(draft, totals), `${fileSafe(draft.number)}.pdf`);
    } catch (error) {
      ctx.toast(error.message, 'error');
    }
  }

  function saveClient() {
    if (!draft.client.name.trim()) { ctx.toast('Enter the client name first.', 'error'); return; }
    const known = ctx.repo.state.clients.find((c) => c.id === draft.client.id)
      ?? ctx.repo.state.clients.find((c) => c.name.trim().toLowerCase() === draft.client.name.trim().toLowerCase());
    const client = createClient({ ...draft.client, id: known?.id ?? createClient().id });
    if (!ctx.saved(ctx.repo.saveClient(client))) return;
    draft.client.id = client.id;
    changed(true);
    ctx.toast(known ? `${client.name} updated in clients.` : `${client.name} saved to clients.`);
  }

  function duplicate() {
    save.flush();
    const copy = duplicateInvoice(draft, ctx.repo.state.settings, ctx.repo.state.invoices.map((inv) => inv.number), ctx.today());
    if (ctx.saved(ctx.repo.saveInvoice(copy))) {
      ctx.toast(`Copied to ${copy.number}.`);
      ctx.navigate(`/invoices/${copy.id}`);
    }
  }

  async function remove() {
    if (!(await ctx.confirm(`Delete invoice ${draft.number}? This cannot be undone.`))) return;
    removed = true;
    if (ctx.saved(ctx.repo.deleteInvoice(draft.id))) {
      ctx.toast('Invoice deleted.');
      ctx.navigate('/invoices');
    }
  }

  form.addEventListener('input', onInput);

  errors = checking ? validateInvoice(draft, { otherNumbers: otherNumbers() }) : {};
  drawForm();
  drawBar();
  preview.replaceChildren(renderDocument(draft, totals));
  el.append(bar, h('div', { class: 'editor__cols' }, form, h('div', { class: 'editor__side' },
    h('p', { class: 'editor__hint no-print' }, 'Preview · updates as you type'), preview)));

  return {
    el,
    leave() {
      if (removed) return;
      save.flush();
      // A new invoice that was opened and left untouched is not worth keeping.
      if (draft.status === 'draft' && !hasContent(draft)) ctx.repo.deleteInvoice(draft.id);
    },
  };
}
