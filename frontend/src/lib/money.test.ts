import { describe, expect, it } from 'vitest';
import { formatDuration, formatMoney } from './money';

describe('formatMoney', () => {
  it('shows minor units as a decimal amount', () => {
    expect(formatMoney({ amount: 16675, currency: 'USD' })).toBe('USD 166.75');
    expect(formatMoney({ amount: 12345600, currency: 'PKR' })).toBe('PKR 123,456.00');
    expect(formatMoney({ amount: 5000, currency: 'JPY' })).toBe('JPY 5,000');
  });
  it('formats durations', () => {
    expect(formatDuration(185)).toBe('3h 05m');
    expect(formatDuration(45)).toBe('45m');
  });
});
