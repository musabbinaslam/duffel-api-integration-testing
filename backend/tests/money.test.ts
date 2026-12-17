import { describe, expect, it } from 'vitest';
import { add, convert, parseMoney, percentOf, toDecimalString } from '../src/lib/money.js';

describe('money', () => {
  it('parses Duffel amounts exactly', () => {
    expect(parseMoney('166.75', 'USD')).toEqual({ amount: 16675, currency: 'USD' });
    expect(parseMoney('0.1', 'USD').amount).toBe(10);
    expect(parseMoney('12', 'JPY').amount).toBe(12);
    expect(parseMoney('1.234', 'KWD').amount).toBe(1234);
    expect(() => parseMoney('1.234', 'USD')).toThrow();
    expect(() => parseMoney('abc', 'USD')).toThrow();
  });
  it('formats back to the decimal string Duffel expects', () => {
    expect(toDecimalString({ amount: 16675, currency: 'USD' })).toBe('166.75');
    expect(toDecimalString({ amount: 5, currency: 'USD' })).toBe('0.05');
    expect(toDecimalString({ amount: 900, currency: 'JPY' })).toBe('900');
  });
  it('adds only the same currency', () => {
    expect(add({ amount: 1, currency: 'USD' }, { amount: 2, currency: 'USD' }).amount).toBe(3);
    expect(() => add({ amount: 1, currency: 'USD' }, { amount: 2, currency: 'PKR' })).toThrow(/mismatch/);
  });
  it('rounds markup up to the next cent', () => {
    expect(percentOf({ amount: 10001, currency: 'USD' }, 5).amount).toBe(501);
    expect(percentOf({ amount: 20000, currency: 'USD' }, 5).amount).toBe(1000);
    expect(percentOf({ amount: 20000, currency: 'USD' }, 2.5).amount).toBe(500);
  });
  it('converts with a rate', () => {
    expect(convert({ amount: 10000, currency: 'USD' }, 'PKR', 280)).toEqual({ amount: 2800000, currency: 'PKR' });
  });
});
