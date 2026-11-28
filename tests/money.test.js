import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { allocate, formatMoney, parseScaled, percentOf, roundDiv, toDecimalString, toMinor } from '../src/domain/money.js';

describe('roundDiv', () => {
  it('rounds halves away from zero', () => {
    assert.equal(roundDiv(5, 2), 3);
    assert.equal(roundDiv(-5, 2), -3);
    assert.equal(roundDiv(5, -2), -3);
    assert.equal(roundDiv(-5, -2), 3);
  });
  it('rounds below a half down and above a half up', () => {
    assert.equal(roundDiv(149, 100), 1);
    assert.equal(roundDiv(151, 100), 2);
  });
  it('never returns negative zero', () => {
    assert.ok(Object.is(roundDiv(-1, 100), 0));
    assert.ok(Object.is(roundDiv(0, -5), 0));
  });
  it('refuses to divide by zero', () => {
    assert.throws(() => roundDiv(1, 0), RangeError);
  });
});

describe('toMinor', () => {
  it('parses whole and decimal amounts', () => {
    assert.equal(toMinor('1234'), 123400);
    assert.equal(toMinor('1234.5'), 123450);
    assert.equal(toMinor('0.07'), 7);
    assert.equal(toMinor('.5'), 50);
    assert.equal(toMinor('12.'), 1200);
  });
  it('accepts thousands separators, including Indian grouping', () => {
    assert.equal(toMinor('1,234.50'), 123450);
    assert.equal(toMinor('1,23,456.78'), 12345678);
  });
  it('accepts numbers and surrounding spaces', () => {
    assert.equal(toMinor(19.99), 1999);
    assert.equal(toMinor('  42.10 '), 4210);
  });
  it('rounds a third decimal half up, where float maths rounds down', () => {
    // 1.005 * 100 is 100.49999999999999 in floating point.
    assert.equal(Math.round(1.005 * 100), 100);
    assert.equal(toMinor('1.005'), 101);
    assert.equal(toMinor('1.004'), 100);
  });
  it('keeps the sign and has no negative zero', () => {
    assert.equal(toMinor('-12.34'), -1234);
    assert.ok(Object.is(toMinor('-0.00'), 0));
  });
  it('returns NaN for anything that is not a decimal', () => {
    for (const bad of ['', ' ', 'abc', '1.2.3', '12a', '--1', '.', null, undefined, {}, NaN, Infinity]) {
      assert.ok(Number.isNaN(toMinor(bad)), `expected NaN for ${String(bad)}`);
    }
  });
  it('handles numbers that print in exponent form', () => {
    assert.equal(toMinor(1e-7), 0);
    assert.equal(parseScaled(0.0000005, 3), 0);
  });
  it('returns NaN beyond the safe integer range', () => {
    assert.ok(Number.isNaN(toMinor('99999999999999999999')));
  });
});

describe('parseScaled', () => {
  it('keeps three decimals for quantities', () => {
    assert.equal(parseScaled('2.5', 3), 2500);
    assert.equal(parseScaled('0.125', 3), 125);
    assert.equal(parseScaled('1.2345', 3), 1235);
  });
});

describe('toDecimalString', () => {
  it('prints two decimals', () => {
    assert.equal(toDecimalString(123450), '1234.50');
    assert.equal(toDecimalString(5), '0.05');
    assert.equal(toDecimalString(0), '0.00');
    assert.equal(toDecimalString(-1205), '-12.05');
  });
  it('round-trips with toMinor', () => {
    for (const minor of [0, 1, 99, 100, 123456789, -5]) assert.equal(toMinor(toDecimalString(minor)), minor);
  });
});

describe('percentOf', () => {
  it('takes a rate in basis points', () => {
    assert.equal(percentOf(100000, 1800), 18000);
    assert.equal(percentOf(99998, 1800), 18000); // 179.9964 rounds to 180.00
    assert.equal(percentOf(1010, 500), 51); // 0.505 rounds half up
    assert.equal(percentOf(12345, 0), 0);
  });
});

describe('allocate', () => {
  it('splits evenly when it can', () => {
    assert.deepEqual(allocate(100, [1, 1]), [50, 50]);
  });
  it('gives the odd unit to the earlier part', () => {
    assert.deepEqual(allocate(51, [1, 1]), [26, 25]);
    assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  });
  it('splits in proportion to the weights', () => {
    assert.deepEqual(allocate(1000, [7000, 3000]), [700, 300]);
    assert.deepEqual(allocate(10, [1, 0, 3]), [3, 0, 7]);
  });
  it('always adds up to the total', () => {
    for (const total of [1, 7, 99, 1001, 123457]) {
      for (const weights of [[1, 1], [3, 5, 7], [1, 999], [250, 250, 250, 251]]) {
        assert.equal(allocate(total, weights).reduce((a, b) => a + b, 0), total);
      }
    }
  });
  it('handles negative totals, empty weights and all-zero weights', () => {
    assert.deepEqual(allocate(-51, [1, 1]), [-26, -25]);
    assert.deepEqual(allocate(100, []), []);
    assert.deepEqual(allocate(100, [0, 0]), [100, 0]);
    assert.deepEqual(allocate(0, [1, 2]), [0, 0]);
  });
});

describe('formatMoney', () => {
  it('uses Indian digit grouping for rupees', () => {
    assert.equal(formatMoney(12345678, 'INR'), '₹1,23,456.78');
  });
  it('formats other currencies in their own style', () => {
    assert.equal(formatMoney(123456, 'USD'), '$1,234.56');
    assert.equal(formatMoney(-150, 'USD'), '-$1.50');
    assert.equal(formatMoney(5000, 'GBP'), '£50.00');
  });
});
