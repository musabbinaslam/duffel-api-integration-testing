import type { Money } from '../types/api';

const EXPONENT: Record<string, number> = { JPY: 0, KRW: 0, VND: 0, KWD: 3, BHD: 3, OMR: 3, JOD: 3, TND: 3 };
const exponentOf = (c: string) => EXPONENT[c] ?? 2;

/** 16675 USD -> "USD 166.75". Display only: all sums are done on the server. */
export function formatMoney(m: Money): string {
  const exp = exponentOf(m.currency);
  const value = m.amount / 10 ** exp;
  return `${m.currency} ${value.toLocaleString('en-US', { minimumFractionDigits: exp, maximumFractionDigits: exp })}`;
}

export function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}
