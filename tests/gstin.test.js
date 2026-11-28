import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkGstin, gstinCheckChar, normalizeGstin, resolveTaxMode, STATES } from '../src/domain/gstin.js';

describe('gstinCheckChar', () => {
  it('reproduces the check character of published GSTINs', () => {
    assert.equal(gstinCheckChar('27AAPFU0939F1Z'), 'V');
    assert.equal(gstinCheckChar('29AAGCB7383J1Z'), '4');
  });
  it('rejects characters outside 0-9 and A-Z', () => {
    assert.throws(() => gstinCheckChar('27aapfu0939f1z'), RangeError);
  });
});

describe('checkGstin', () => {
  it('accepts a valid number and reports its state', () => {
    assert.deepEqual(checkGstin('27AAPFU0939F1ZV'), { valid: true, gstin: '27AAPFU0939F1ZV', state: '27' });
  });
  it('ignores case and spaces', () => {
    assert.equal(checkGstin(' 27aapfu0939f1zv ').valid, true);
    assert.equal(normalizeGstin('29 aagcb 7383j 1z4'), '29AAGCB7383J1Z4');
  });
  it('catches a single mistyped character', () => {
    const result = checkGstin('27AAPFU0939F1ZW');
    assert.equal(result.valid, false);
    assert.match(result.reason, /check character/);
  });
  it('catches two adjacent characters swapped', () => {
    assert.equal(checkGstin('27AAPFU0993F1ZV').valid, false);
  });
  it('detects every single-character substitution in a valid number', () => {
    const valid = '29AAGCB7383J1Z4';
    const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let tried = 0;
    for (let i = 0; i < valid.length; i += 1) {
      for (const ch of alphabet) {
        if (ch === valid[i]) continue;
        tried += 1;
        const mutated = valid.slice(0, i) + ch + valid.slice(i + 1);
        assert.equal(checkGstin(mutated).valid, false, mutated);
      }
    }
    assert.equal(tried, 15 * 35);
  });
  it('rejects the wrong length, shape and state code', () => {
    assert.match(checkGstin('27AAPFU0939F1Z').reason, /15 characters/);
    assert.match(checkGstin('AAAPFU0939F1ZVV').reason, /format/);
    assert.match(checkGstin('99AAPFU0939F1ZV').reason, /state code/);
    assert.equal(checkGstin('').valid, false);
    assert.equal(checkGstin(null).valid, false);
  });
});

describe('STATES', () => {
  it('lists the GST state codes', () => {
    assert.equal(STATES['07'], 'Delhi');
    assert.equal(STATES['09'], 'Uttar Pradesh');
    assert.equal(STATES['27'], 'Maharashtra');
    assert.equal(Object.keys(STATES).length, 37);
  });
});

describe('resolveTaxMode', () => {
  it('uses CGST + SGST within a state and IGST across states', () => {
    assert.equal(resolveTaxMode('gst', '09', '09'), 'split');
    assert.equal(resolveTaxMode('gst', '09', '27'), 'single');
  });
  it('assumes a local supply until the place of supply is known', () => {
    assert.equal(resolveTaxMode('gst', '09', ''), 'split');
    assert.equal(resolveTaxMode('gst', '', '27'), 'split');
  });
  it('follows the tax system for non-GST invoices', () => {
    assert.equal(resolveTaxMode('simple', '09', '27'), 'single');
    assert.equal(resolveTaxMode('none', '09', '09'), 'none');
  });
});
