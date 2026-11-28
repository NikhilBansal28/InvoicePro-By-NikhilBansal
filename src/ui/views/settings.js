/** Settings: the business profile, defaults for new invoices, and the user's data. */
import { exportBackup, importBackup } from '../../data/backup.js';
import { sampleData } from '../../data/sample.js';
import { checkGstin, STATES } from '../../domain/gstin.js';
import { CURRENCIES } from '../../domain/money.js';
import { nextInvoiceNumber } from '../../domain/numbering.js';
import { validateParty } from '../../domain/validate.js';
import { button, debounce, decimalInput, field, h, input, select, setPath, showFieldErrors, textarea } from '../dom.js';
import { download, readImage } from '../files.js';

const STATE_OPTIONS = [['', 'Select a state'], ...Object.entries(STATES).map(([code, name]) => [code, `${name} (${code})`])];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function settingsView(ctx) {
  const draft = structuredClone(ctx.repo.state.settings);
  const el = h('div', { class: 'page page--narrow' });
  const saveState = h('span', { class: 'muted save-state', role: 'status' }, 'All changes saved');
  const example = h('output', { class: 'example' });

  const save = debounce(() => {
    saveState.textContent = ctx.saved(ctx.repo.saveSettings(structuredClone(draft))) ? 'All changes saved' : 'Not saved';
  }, 350);

  function refreshExample() {
    example.textContent = nextInvoiceNumber(ctx.repo.state.invoices.map((inv) => inv.number), {
      prefix: draft.numberPrefix, pad: Number(draft.numberPad) || 4, yearStartMonth: Number(draft.yearStartMonth) || 4,
    }, ctx.today());
  }

  function changed() {
    showFieldErrors(form, Object.fromEntries(Object.entries(validateParty(draft.business, 'business'))
      // The name is only required once an invoice is issued, so do not nag about it here.
      .filter(([key]) => key !== 'name').map(([key, message]) => [`business.${key}`, message])));
    refreshExample();
    saveState.textContent = 'Saving…';
    save();
  }

  function imageField(label, key, hint) {
    const thumb = h('div', { class: 'thumb' });
    const draw = () => thumb.replaceChildren(draft.business[key]
      ? h('img', { src: draft.business[key], alt: `${label} preview` })
      : h('span', { class: 'muted' }, 'None'));
    const file = h('input', {
      type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr-only', 'aria-label': `Upload ${label.toLowerCase()}`,
      onchange: async (e) => {
        const [picked] = e.target.files;
        e.target.value = '';
        if (!picked) return;
        try {
          draft.business[key] = await readImage(picked);
          draw();
          changed();
        } catch (error) {
          ctx.toast(error.message, 'error');
        }
      },
    });
    draw();
    return h('div', { class: 'field' }, h('span', { class: 'field__label' }, label), h('div', { class: 'upload' }, thumb,
      h('div', null, file, button('Upload', () => file.click()),
        button('Remove', () => { draft.business[key] = ''; draw(); changed(); }, { kind: 'quiet' }),
        h('p', { class: 'field__hint' }, hint))));
  }

  const form = h('form', {
    noValidate: true,
    onsubmit: (e) => e.preventDefault(),
    oninput: (e) => {
      const path = e.target.dataset?.path;
      if (!path) return;
      setPath(draft, path, e.target.value);
      if (path === 'business.gstin') {
        const result = checkGstin(draft.business.gstin);
        if (result.valid) {
          draft.business.gstin = result.gstin;
          draft.business.state = result.state;
          form.querySelector('[data-path="business.state"]').value = result.state;
        }
      }
      changed();
    },
  },
  h('fieldset', { class: 'card' }, h('legend', null, 'Your business'),
    h('p', { class: 'muted' }, 'Printed at the top of every new invoice. Invoices already written keep the details they were issued with.'),
    h('div', { class: 'grid grid--2' },
      field('Business name', input('business.name', draft.business.name, { autocomplete: 'organization' })),
      field('Email', input('business.email', draft.business.email, { type: 'email' })),
      field('Phone', input('business.phone', draft.business.phone, { inputMode: 'tel' })),
      field('GSTIN', input('business.gstin', draft.business.gstin, { maxLength: 15, class: 'upper' }), { hint: 'With a GSTIN, invoices are titled "Tax Invoice".' }),
      field('Address', textarea('business.address', draft.business.address, { rows: 2 }), { cls: 'field--wide' }),
      field('State', select('business.state', draft.business.state, STATE_OPTIONS)),
      field('Payment details', textarea('business.bank', draft.business.bank, { rows: 3, placeholder: 'Bank, account number, IFSC or UPI ID' }), { cls: 'field--wide' }),
      imageField('Logo', 'logo', 'PNG or JPEG. Scaled down before it is stored.'),
      imageField('Signature', 'signature', 'Shown above "Authorised signatory".'))),

  h('fieldset', { class: 'card' }, h('legend', null, 'New invoice defaults'),
    h('div', { class: 'grid grid--3' },
      field('Currency', select('currency', draft.currency, Object.entries(CURRENCIES).map(([code, c]) => [code, c.label]))),
      field('Tax', select('taxSystem', draft.taxSystem, [['gst', 'GST (India): CGST, SGST, IGST'], ['simple', 'One tax rate (VAT or sales tax)'], ['none', 'No tax']])),
      field('Default tax rate %', decimalInput('defaultTaxRate', draft.defaultTaxRate)),
      field('Payment terms (days)', input('paymentTermsDays', draft.paymentTermsDays, { inputMode: 'numeric' }), { hint: 'Sets the due date.' }),
      field('Number prefix', input('numberPrefix', draft.numberPrefix, { maxLength: 10 })),
      field('Year starts in', select('yearStartMonth', String(draft.yearStartMonth), MONTHS.map((m, i) => [String(i + 1), m])), { hint: 'April for the Indian financial year.' })),
    h('p', { class: 'muted' }, 'Next invoice number: ', example),
    h('div', { class: 'grid grid--2' },
      field('Default notes', textarea('notes', draft.notes)),
      field('Default terms', textarea('terms', draft.terms)))));

  async function restore(e) {
    const [picked] = e.target.files;
    e.target.value = '';
    if (!picked) return;
    try {
      const next = importBackup(await picked.text());
      const ok = await ctx.confirm(`Replace everything with this backup (${next.invoices.length} invoices, ${next.clients.length} clients)? Your current data will be overwritten.`, { action: 'Replace' });
      if (ok && ctx.saved(ctx.repo.replaceAll(next))) { ctx.toast('Backup restored.'); ctx.refresh(); }
    } catch (error) {
      ctx.toast(error.message, 'error');
    }
  }
  const restoreInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', 'aria-label': 'Choose a backup file', onchange: restore });

  const data = h('section', { class: 'card' }, h('h2', null, 'Your data'),
    h('p', { class: 'muted' }, `Everything is stored in this browser only: ${ctx.repo.state.invoices.length} invoices and ${ctx.repo.state.clients.length} clients. Nothing is sent to a server, so keep a backup.`),
    h('div', { class: 'row-start' },
      button('Download backup', () => { save.flush(); download(`invoicepro-backup-${ctx.today()}.json`, exportBackup(ctx.repo.state), 'application/json'); }, { kind: 'primary' }),
      restoreInput, button('Restore from backup', () => restoreInput.click()),
      button('Load sample data', async () => {
        if (await ctx.confirm('Replace everything with sample data? Your current data will be overwritten.', { action: 'Replace' })
          && ctx.saved(ctx.repo.replaceAll(sampleData(ctx.today())))) { ctx.toast('Sample data loaded.'); ctx.refresh(); }
      }),
      button('Erase everything', async () => {
        if (await ctx.confirm('Erase all invoices, clients and settings from this browser? This cannot be undone.', { action: 'Erase' })
          && ctx.saved(ctx.repo.clear())) { ctx.toast('All data erased.'); ctx.refresh(); }
      }, { kind: 'danger-quiet' })));

  refreshExample();
  el.append(h('div', { class: 'page__head' }, h('div', null, h('h1', null, 'Settings'), saveState)), form, data);
  return { el, leave: () => save.flush() };
}
