import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createInvoice, createItem, DEFAULT_SETTINGS, duplicateInvoice, hasContent, statusOf, taxModeOf, totalsOf,
} from '../src/domain/model.js';
import { validateInvoice, validateParty } from '../src/domain/validate.js';

const settings = { ...DEFAULT_SETTINGS, business: { ...DEFAULT_SETTINGS.business, name: 'Acme Studio', state: '09' } };
const TODAY = '2026-11-28';

function validInvoice(overrides = {}) {
  const invoice = createInvoice(settings, [], TODAY);
  invoice.client = { ...invoice.client, name: 'Globex Ltd', state: '09' };
  invoice.items = [createItem({ description: 'Design work', qty: '2', unitPrice: '500', taxRate: '18' })];
  return { ...invoice, ...overrides };
}

describe('createInvoice', () => {
  it('starts a draft with the next number, today and the due date from the payment terms', () => {
    const invoice = createInvoice(settings, ['INV/2026-27/0004'], TODAY);
    assert.equal(invoice.status, 'draft');
    assert.equal(invoice.number, 'INV/2026-27/0005');
    assert.equal(invoice.issueDate, TODAY);
    assert.equal(invoice.dueDate, '2026-12-13');
    assert.equal(invoice.items.length, 1);
  });
  it('snapshots the business profile instead of sharing it', () => {
    const invoice = createInvoice(settings, [], TODAY);
    invoice.seller.name = 'Changed';
    assert.equal(settings.business.name, 'Acme Studio');
  });
  it('gives every record its own id', () => {
    const a = createInvoice(settings, [], TODAY);
    const b = createInvoice(settings, [], TODAY);
    assert.notEqual(a.id, b.id);
    assert.notEqual(a.items[0].id, b.items[0].id);
  });
  it('defaults new items to no tax when tax is switched off', () => {
    const invoice = createInvoice({ ...settings, taxSystem: 'none' }, [], TODAY);
    assert.equal(invoice.items[0].taxRate, '0');
  });
});

describe('duplicateInvoice', () => {
  it('copies the content as a new unpaid draft with its own number', () => {
    const original = validInvoice({ status: 'final', amountPaid: '1180' });
    const copy = duplicateInvoice(original, settings, [original.number], '2026-12-01');
    assert.equal(copy.status, 'draft');
    assert.equal(copy.number, 'INV/2026-27/0002');
    assert.equal(copy.issueDate, '2026-12-01');
    assert.equal(copy.amountPaid, '');
    assert.equal(copy.client.name, 'Globex Ltd');
    assert.equal(copy.items[0].description, 'Design work');
    assert.notEqual(copy.id, original.id);
    assert.notEqual(copy.items[0].id, original.items[0].id);
  });
  it('does not share nested objects with the original', () => {
    const original = validInvoice();
    const copy = duplicateInvoice(original, settings, [], TODAY);
    copy.client.name = 'Someone else';
    assert.equal(original.client.name, 'Globex Ltd');
  });
});

describe('totalsOf and taxModeOf', () => {
  it('charges CGST + SGST when seller and client are in the same state', () => {
    const invoice = validInvoice();
    assert.equal(taxModeOf(invoice), 'split');
    const totals = totalsOf(invoice);
    assert.equal(totals.cgst, 9000);
    assert.equal(totals.sgst, 9000);
    assert.equal(totals.total, 118000);
  });
  it('charges IGST when the client is in another state', () => {
    const invoice = validInvoice();
    invoice.client.state = '27';
    const totals = totalsOf(invoice);
    assert.equal(totals.igst, 18000);
    assert.equal(totals.cgst, 0);
  });
});

describe('statusOf', () => {
  it('keeps a draft a draft whatever its dates and payments', () => {
    assert.equal(statusOf(validInvoice({ dueDate: '2020-01-01', amountPaid: '5000' }), TODAY), 'draft');
  });
  it('is unpaid until money arrives, then partial, then paid', () => {
    assert.equal(statusOf(validInvoice({ status: 'final' }), TODAY), 'unpaid');
    assert.equal(statusOf(validInvoice({ status: 'final', amountPaid: '500' }), TODAY), 'partial');
    assert.equal(statusOf(validInvoice({ status: 'final', amountPaid: '1180' }), TODAY), 'paid');
    assert.equal(statusOf(validInvoice({ status: 'final', amountPaid: '2000' }), TODAY), 'paid');
  });
  it('is overdue the day after the due date, not on it', () => {
    assert.equal(statusOf(validInvoice({ status: 'final', dueDate: TODAY }), TODAY), 'unpaid');
    assert.equal(statusOf(validInvoice({ status: 'final', dueDate: '2026-11-27' }), TODAY), 'overdue');
    assert.equal(statusOf(validInvoice({ status: 'final', dueDate: '2026-11-27', amountPaid: '100' }), TODAY), 'overdue');
  });
  it('does not call a paid invoice overdue', () => {
    assert.equal(statusOf(validInvoice({ status: 'final', dueDate: '2026-01-01', amountPaid: '1180' }), TODAY), 'paid');
  });
  it('does not call an empty invoice paid', () => {
    assert.equal(statusOf(validInvoice({ status: 'final', items: [] }), TODAY), 'unpaid');
  });
});

describe('hasContent', () => {
  it('is false for an untouched draft and true once something is typed', () => {
    const invoice = createInvoice(settings, [], TODAY);
    assert.equal(hasContent(invoice), false);
    assert.equal(hasContent({ ...invoice, client: { ...invoice.client, name: 'A' } }), true);
    assert.equal(hasContent({ ...invoice, items: [createItem({ unitPrice: '10' })] }), true);
  });
});

describe('validateInvoice', () => {
  it('passes a complete invoice', () => {
    assert.deepEqual(validateInvoice(validInvoice()), {});
  });
  it('requires a number, a date, both names and an item', () => {
    const errors = validateInvoice(validInvoice({
      number: ' ', issueDate: '', seller: { name: '' }, client: { name: '' }, items: [],
    }));
    assert.deepEqual(Object.keys(errors).sort(), ['client.name', 'issueDate', 'items', 'number', 'seller.name']);
  });
  it('rejects a number already used by another invoice', () => {
    const errors = validateInvoice(validInvoice(), { otherNumbers: ['INV/2026-27/0001'] });
    assert.match(errors.number, /already uses/);
  });
  it('rejects a due date before the invoice date and allows the same day', () => {
    assert.ok(validateInvoice(validInvoice({ dueDate: '2026-11-27' })).dueDate);
    assert.equal(validateInvoice(validInvoice({ dueDate: TODAY })).dueDate, undefined);
    assert.equal(validateInvoice(validInvoice({ dueDate: '' })).dueDate, undefined);
    assert.ok(validateInvoice(validInvoice({ dueDate: '2026-02-30' })).dueDate);
  });
  it('reports item problems by row', () => {
    const errors = validateInvoice(validInvoice({
      items: [
        createItem({ description: 'OK', qty: '1', unitPrice: '10' }),
        createItem({ description: '', qty: '0', unitPrice: 'abc', discountPct: '120', taxRate: '-1' }),
      ],
    }));
    assert.deepEqual(Object.keys(errors).sort(), [
      'items.1.description', 'items.1.discountPct', 'items.1.qty', 'items.1.taxRate', 'items.1.unitPrice',
    ]);
    assert.match(errors['items.1.qty'], /more than 0/);
    assert.match(errors['items.1.unitPrice'], /must be a number/);
  });
  it('requires quantity and rate but lets a free item through', () => {
    const errors = validateInvoice(validInvoice({ items: [createItem({ description: 'Sample', qty: '', unitPrice: '' })] }));
    assert.ok(errors['items.0.qty']);
    assert.ok(errors['items.0.unitPrice']);
    assert.deepEqual(validateInvoice(validInvoice({ items: [createItem({ description: 'Free sample', qty: '1', unitPrice: '0' })] })), {});
  });
  it('limits a percentage discount to 100 but not a fixed amount', () => {
    assert.ok(validateInvoice(validInvoice({ discount: { type: 'percent', value: '101' } }))['discount.value']);
    assert.equal(validateInvoice(validInvoice({ discount: { type: 'amount', value: '101' } }))['discount.value'], undefined);
  });
  it('rejects negative shipping and payment', () => {
    const errors = validateInvoice(validInvoice({ shipping: '-1', amountPaid: '-5' }));
    assert.ok(errors.shipping);
    assert.ok(errors.amountPaid);
  });
  it('checks an email only when one is given', () => {
    const invoice = validInvoice();
    invoice.client.email = 'not-an-email';
    assert.ok(validateInvoice(invoice)['client.email']);
    invoice.client.email = 'accounts@globex.example';
    assert.deepEqual(validateInvoice(invoice), {});
  });
  it('checks a GSTIN only when one is given, and that the state agrees with it', () => {
    const invoice = validInvoice();
    invoice.client.gstin = '27AAPFU0939F1ZW';
    assert.match(validateInvoice(invoice)['client.gstin'], /check character/);
    invoice.client.gstin = '27AAPFU0939F1ZV';
    assert.match(validateInvoice(invoice)['client.state'], /Maharashtra/);
    invoice.client.state = '27';
    assert.deepEqual(validateInvoice(invoice), {});
  });
});

describe('validateParty', () => {
  it('returns errors keyed by field name', () => {
    assert.deepEqual(Object.keys(validateParty({ name: '', email: 'x', gstin: '123' })).sort(), ['email', 'gstin', 'name']);
    assert.deepEqual(validateParty({ name: 'Globex' }), {});
  });
});
