// End-to-end tests: the real app in a real browser, one fresh browser profile per test.
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const APP = '/invoice.html';

/** Pin the clock, and fail the test on any console error or uncaught exception. */
test.beforeEach(async ({ page }) => {
  // A fixed date keeps invoice numbers and due dates the same whenever the tests run.
  await page.clock.setFixedTime(new Date('2026-11-28T10:00:00'));
  page.on('pageerror', (error) => { throw error; });
  page.on('console', (message) => {
    if (message.type() === 'error') throw new Error(`Console error: ${message.text()}`);
  });
});

async function loadSample(page) {
  await page.goto(APP);
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.locator('.table tbody tr')).toHaveCount(6);
}

async function startInvoice(page) {
  await page.goto(APP);
  await page.getByRole('button', { name: 'New invoice' }).first().click();
  await page.getByLabel('Client name').fill('Globex Ltd');
  await page.getByLabel('Description, item 1').fill('Consulting');
  await page.getByLabel('Qty, item 1').fill('2');
  await page.getByLabel('Rate, item 1').fill('499.99');
}

test('a new visitor sees an empty state with a way to start', async ({ page }) => {
  await page.goto(APP);
  await expect(page.getByRole('heading', { name: 'No invoices yet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load sample data' })).toBeVisible();
});

test('totals and the printed invoice update as the user types', async ({ page }) => {
  await startInvoice(page);
  await expect(page.locator('.sums .is-total td')).toHaveText('₹1,180.00');
  const paper = page.locator('.paper');
  await expect(paper).toContainText('Globex Ltd');
  await expect(paper).toContainText('CGST');
  await expect(paper).toContainText('Rupees One Thousand One Hundred Eighty Only');

  await page.getByRole('button', { name: '+ Add item' }).click();
  await page.getByLabel('Description, item 2').fill('Hosting');
  await page.getByLabel('Rate, item 2').fill('1000');
  await page.getByLabel('Tax %, item 2').fill('5');
  await expect(page.locator('.sums .is-total td')).toHaveText('₹2,230.00');
});

test('an incomplete invoice cannot be issued and says exactly why', async ({ page }) => {
  await startInvoice(page);
  await page.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page.locator('.problems')).toContainText('Enter the business name.');
  await expect(page.locator('.editor__title .badge')).toHaveText('Draft');
});

test('a complete invoice is issued and becomes unpaid', async ({ page }) => {
  await page.goto(`${APP}#/settings`);
  await page.getByLabel('Business name').fill('Acme Studio');
  await expect(page.locator('.save-state')).toHaveText('All changes saved');
  await startInvoice(page);
  await page.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page.locator('.editor__title .badge')).toHaveText('Unpaid');
  await expect(page.locator('.paper')).toContainText('Acme Studio');
  await expect(page.locator('.paper')).not.toContainText('Draft');
});

test('work is saved without a save button and survives a reload', async ({ page }) => {
  await startInvoice(page);
  await expect(page.locator('.save-state')).toHaveText('All changes saved');
  await page.reload();
  await expect(page.getByLabel('Client name')).toHaveValue('Globex Ltd');
  await expect(page.getByLabel('Rate, item 1')).toHaveValue('499.99');
});

test('an untouched new invoice is discarded and its number is reused', async ({ page }) => {
  await page.goto(APP);
  await page.getByRole('button', { name: 'New invoice' }).first().click();
  const first = await page.getByLabel('Invoice number').inputValue();
  await page.getByRole('link', { name: 'Back to invoices' }).click();
  await expect(page.getByRole('heading', { name: 'No invoices yet' })).toBeVisible();
  await page.getByRole('button', { name: 'New invoice' }).first().click();
  await expect(page.getByLabel('Invoice number')).toHaveValue(first);
});

test('the invoice list filters by status and searches by client', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('button', { name: /^Overdue/ }).click();
  await expect(page.locator('.table tbody tr')).toHaveCount(1);
  await expect(page.locator('.table tbody tr')).toContainText('Kaveri Textiles');
  await page.getByRole('button', { name: /^All/ }).click();
  await page.getByLabel('Search invoices').fill('lotus');
  await expect(page.locator('.table tbody tr')).toHaveCount(2);
  await page.getByLabel('Search invoices').fill('no such client');
  await expect(page.locator('.table tbody')).toContainText('No invoices match.');
});

test('a client in another state is charged IGST instead of CGST and SGST', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('link', { name: 'INV/2026-27/0002' }).click();
  const paper = page.locator('.paper');
  await expect(paper).toContainText('IGST');
  await expect(paper).not.toContainText('CGST');
  await page.getByLabel('State (place of supply)').selectOption('09');
  await expect(paper).toContainText('CGST');
  await expect(paper).toContainText('SGST');
});

test('a mistyped GSTIN is caught and a valid one fills in the state', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('link', { name: 'INV/2026-27/0002' }).click();
  const gstin = page.getByLabel('GSTIN');
  const valid = await gstin.inputValue();
  await gstin.fill(`${valid.slice(0, 14)}${valid[14] === 'A' ? 'B' : 'A'}`);
  await expect(page.locator('.problems')).toContainText('check character');
  await gstin.fill('27AAPFU0939F1ZV');
  await expect(page.getByLabel('State (place of supply)')).toHaveValue('27');
  await expect(page.locator('.problems')).toBeHidden();
});

test('marking an invoice as paid clears its balance', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('link', { name: 'INV/2026-27/0005' }).click();
  await page.getByRole('button', { name: 'Mark as paid' }).click();
  await expect(page.locator('.editor__title .badge')).toHaveText('Paid');
  await expect(page.locator('.sums .is-due td')).toHaveText('₹0.00');
});

test('duplicating an invoice makes a new draft with the next number', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('link', { name: 'INV/2026-27/0001' }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('INV/2026-27/0007');
  await expect(page.locator('.editor__title .badge')).toHaveText('Draft');
  await expect(page.getByLabel('Client name')).toHaveValue('Lotus Retail LLP');
});

test('deleting an invoice asks first', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('link', { name: 'INV/2026-27/0006' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('INV/2026-27/0006');
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.table tbody tr')).toHaveCount(5);
});

test('the CSV export has one row per invoice with its totals', async ({ page }) => {
  await loadSample(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  const lines = (await readFile(await download.path(), 'utf8')).replace('﻿', '').split('\r\n');
  expect(lines).toHaveLength(7);
  expect(lines[0]).toContain('Invoice number,Invoice date');
  expect(lines.find((line) => line.startsWith('INV/2026-27/0002'))).toContain(',overdue,INR,123600.00,0.00,0.00,22248.00,145848.00,0.00,145848.00');
});

test('a backup can be downloaded, erased and restored', async ({ page }) => {
  await loadSample(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Backup' }).click()]);
  const file = await download.path();
  await page.goto(`${APP}#/settings`);
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Erase' }).click();
  await page.goto(`${APP}#/invoices`);
  await expect(page.getByRole('heading', { name: 'No invoices yet' })).toBeVisible();
  await page.goto(`${APP}#/settings`);
  await page.getByLabel('Choose a backup file').setInputFiles(file);
  await page.locator('dialog').getByRole('button', { name: 'Replace' }).click();
  await page.goto(`${APP}#/invoices`);
  await expect(page.locator('.table tbody tr')).toHaveCount(6);
});

test('a saved client can be added and fills a new invoice', async ({ page }) => {
  await page.goto(`${APP}#/clients`);
  await page.getByRole('button', { name: 'New client' }).click();
  await page.getByRole('button', { name: 'Add client' }).click();
  await expect(page.getByText('Enter the client name.')).toBeVisible();
  await page.getByLabel('Client name').fill('Initech');
  await page.getByLabel('GSTIN').fill('29AAGCB7383J1Z4');
  await expect(page.getByLabel('State')).toHaveValue('29');
  await page.getByRole('button', { name: 'Add client' }).click();
  await expect(page.locator('.table tbody tr')).toContainText('Initech');

  await page.goto(APP);
  await page.getByRole('button', { name: 'New invoice' }).first().click();
  await page.getByLabel('Fill from a saved client').selectOption({ label: 'Initech' });
  await expect(page.getByLabel('Client name')).toHaveValue('Initech');
  await expect(page.getByLabel('State (place of supply)')).toHaveValue('29');
});

test('an invoice downloads as a PDF named after its number', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('link', { name: 'INV/2026-27/0003' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 45_000 }),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('INV-2026-27-0003.pdf');
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
});

test('every page fits a phone screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  // A wide typeface stands in for systems whose default font is wider than the one this was designed on.
  const widen = () => page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await loadSample(page);
  await widen();
  expect(await overflow(), 'invoice list').toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: 'INV/2026-27/0004' }).click();
  await expect(page.locator('.paper')).toBeVisible();
  expect(await overflow(), 'editor').toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: 'Clients', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible();
  expect(await overflow(), 'clients').toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  expect(await overflow(), 'settings').toBeLessThanOrEqual(0);
});

test('the landing page leads into the app', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('GST invoices, exact to the paisa.');
  await page.getByRole('link', { name: 'Create an invoice' }).click();
  await expect(page.getByRole('heading', { name: 'No invoices yet' })).toBeVisible();
});
