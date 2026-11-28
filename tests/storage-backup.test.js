import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { csvCell, exportBackup, importBackup, invoicesToCsv, toCsv } from '../src/data/backup.js';
import { sampleData } from '../src/data/sample.js';
import { createRepository, emptyState, memoryStorage, migrate, SCHEMA_VERSION, STORAGE_KEY } from '../src/data/storage.js';
import { createClient, createInvoice, createItem, DEFAULT_SETTINGS, statusOf, totalsOf } from '../src/domain/model.js';
import { validateInvoice } from '../src/domain/validate.js';

const TODAY = '2026-11-28';
const invoice = (overrides = {}) => ({
  ...createInvoice(DEFAULT_SETTINGS, [], TODAY),
  client: { id: '', name: 'Globex Ltd', email: '', phone: '', address: '', gstin: '', state: '' },
  items: [createItem({ description: 'Work', qty: '1', unitPrice: '1000', taxRate: '18' })],
  ...overrides,
});

describe('migrate', () => {
  it('returns an empty state for missing or damaged data', () => {
    for (const raw of [null, undefined, 'text', 42, []]) assert.deepEqual(migrate(raw), emptyState());
  });
  it('fills in settings added after the data was saved', () => {
    const state = migrate({ schemaVersion: 1, settings: { currency: 'USD', business: { name: 'Acme' } } });
    assert.equal(state.settings.currency, 'USD');
    assert.equal(state.settings.business.name, 'Acme');
    assert.equal(state.settings.numberPrefix, 'INV');
    assert.equal(state.settings.business.gstin, '');
  });
  it('drops records that are not usable', () => {
    const state = migrate({ invoices: [invoice(), { id: 5 }, null, { id: 'x' }], clients: [createClient(), 'bad'] });
    assert.equal(state.invoices.length, 1);
    assert.equal(state.clients.length, 1);
  });
  it('refuses data from a newer version instead of guessing', () => {
    assert.throws(() => migrate({ schemaVersion: SCHEMA_VERSION + 1 }), /newer version/);
  });
});

describe('repository', () => {
  it('starts empty and persists every change', () => {
    const storage = memoryStorage();
    const repo = createRepository(storage);
    assert.deepEqual(repo.state, emptyState());
    const inv = invoice();
    assert.deepEqual(repo.saveInvoice(inv), { ok: true });
    assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).invoices.length, 1);
    assert.equal(createRepository(storage).getInvoice(inv.id).client.name, 'Globex Ltd');
  });
  it('updates a record in place instead of adding a copy', () => {
    const repo = createRepository(memoryStorage());
    const inv = invoice();
    repo.saveInvoice(inv);
    repo.saveInvoice({ ...inv, notes: 'Thank you' });
    assert.equal(repo.state.invoices.length, 1);
    assert.equal(repo.getInvoice(inv.id).notes, 'Thank you');
  });
  it('deletes invoices and clients', () => {
    const repo = createRepository(memoryStorage());
    const inv = invoice();
    const client = createClient({ name: 'Globex' });
    repo.saveInvoice(inv);
    repo.saveClient(client);
    repo.deleteInvoice(inv.id);
    repo.deleteClient(client.id);
    assert.equal(repo.state.invoices.length, 0);
    assert.equal(repo.state.clients.length, 0);
  });
  it('saves settings and clears everything', () => {
    const repo = createRepository(memoryStorage());
    repo.saveSettings({ ...repo.state.settings, currency: 'EUR' });
    assert.equal(repo.state.settings.currency, 'EUR');
    repo.clear();
    assert.deepEqual(repo.state, emptyState());
  });
  it('notifies subscribers and stops after unsubscribe', () => {
    const repo = createRepository(memoryStorage());
    let calls = 0;
    const unsubscribe = repo.subscribe(() => { calls += 1; });
    repo.saveClient(createClient({ name: 'A' }));
    unsubscribe();
    repo.saveClient(createClient({ name: 'B' }));
    assert.equal(calls, 1);
  });
  it('keeps the previous state when storage is full', () => {
    const storage = memoryStorage();
    const repo = createRepository(storage);
    repo.saveClient(createClient({ name: 'Kept' }));
    storage.setItem = () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); };
    const result = repo.saveClient(createClient({ name: 'Lost' }));
    assert.equal(result.ok, false);
    assert.equal(repo.state.clients.length, 1);
  });
  it('survives corrupt stored data, reports it and keeps a copy', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '{not json');
    const repo = createRepository(storage);
    assert.deepEqual(repo.state, emptyState());
    assert.ok(repo.loadError instanceof Error);
    assert.equal(repo.unreadableData, '{not json');
  });
  it('never overwrites data it could not read until the user starts again', () => {
    const storage = memoryStorage();
    const newer = JSON.stringify({ schemaVersion: 99, invoices: [] });
    storage.setItem(STORAGE_KEY, newer);
    const repo = createRepository(storage);
    assert.match(repo.loadError.message, /newer version/);
    assert.equal(repo.saveClient(createClient({ name: 'A' })).ok, false);
    assert.equal(storage.getItem(STORAGE_KEY), newer);
    assert.equal(repo.clear().ok, true);
    assert.equal(repo.loadError, null);
    assert.equal(repo.saveClient(createClient({ name: 'A' })).ok, true);
  });
});

describe('backup', () => {
  it('round-trips the whole state', () => {
    const repo = createRepository(memoryStorage());
    repo.saveInvoice(invoice());
    repo.saveClient(createClient({ name: 'Globex' }));
    const restored = importBackup(exportBackup(repo.state, new Date('2026-11-28T10:00:00Z')));
    assert.deepEqual(restored, repo.state);
  });
  it('stamps the export with the app, schema and time', () => {
    const file = JSON.parse(exportBackup(emptyState(), new Date('2026-11-28T10:00:00Z')));
    assert.equal(file.app, 'InvoicePro');
    assert.equal(file.schemaVersion, SCHEMA_VERSION);
    assert.equal(file.exportedAt, '2026-11-28T10:00:00.000Z');
  });
  it('explains what is wrong with a bad file', () => {
    assert.throws(() => importBackup('not json'), /not valid JSON/);
    assert.throws(() => importBackup('{"app":"Other","data":{}}'), /not an InvoicePro backup/);
    assert.throws(() => importBackup('null'), /not an InvoicePro backup/);
    assert.throws(() => importBackup(JSON.stringify({ app: 'InvoicePro', data: { schemaVersion: 99 } })), /newer version/);
  });
});

describe('CSV export', () => {
  it('quotes commas, quotes and line breaks', () => {
    assert.equal(csvCell('plain'), 'plain');
    assert.equal(csvCell('Globex, Ltd'), '"Globex, Ltd"');
    assert.equal(csvCell('The "Best" Co'), '"The ""Best"" Co"');
    assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
    assert.equal(csvCell(null), '');
  });
  it('neutralises cells a spreadsheet would run as a formula', () => {
    assert.equal(csvCell('=HYPERLINK("http://evil","x")'), '"\'=HYPERLINK(""http://evil"",""x"")"');
    assert.equal(csvCell('+1'), "'+1");
    assert.equal(csvCell('-1'), "'-1");
    assert.equal(csvCell('@cmd'), "'@cmd");
  });
  it('joins rows with CRLF', () => {
    assert.equal(toCsv([['a', 'b'], ['1', '2']]), 'a,b\r\n1,2');
  });
  it('writes one row per invoice with its totals and status', () => {
    const csv = invoicesToCsv([invoice({ status: 'final', number: 'INV/2026-27/0001', amountPaid: '2000' })], TODAY);
    const [header, row] = csv.split('\r\n');
    assert.equal(header.split(',').length, 14);
    assert.equal(row, 'INV/2026-27/0001,2026-11-28,2026-12-13,Globex Ltd,,paid,INR,1000.00,90.00,90.00,0.00,1180.00,2000.00,-820.00');
  });
});

describe('sample data', () => {
  const data = sampleData(TODAY);
  it('is valid: every sample invoice passes validation', () => {
    assert.ok(data.invoices.length >= 5);
    for (const inv of data.invoices) assert.deepEqual(validateInvoice(inv), {}, inv.number);
  });
  it('has unique invoice numbers', () => {
    const numbers = data.invoices.map((inv) => inv.number);
    assert.equal(new Set(numbers).size, numbers.length);
  });
  it('covers every status so the dashboard has something to show', () => {
    const statuses = new Set(data.invoices.map((inv) => statusOf(inv, TODAY)));
    for (const status of ['draft', 'unpaid', 'partial', 'paid', 'overdue']) assert.ok(statuses.has(status), status);
  });
  it('includes both a same-state and an inter-state invoice', () => {
    const modes = new Set(data.invoices.map((inv) => totalsOf(inv).taxMode));
    assert.ok(modes.has('split') && modes.has('single'));
  });
  it('survives a migrate round-trip unchanged', () => {
    assert.deepEqual(migrate(structuredClone(data)), data);
  });
});
