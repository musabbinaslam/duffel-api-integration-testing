// Money is always an integer number of minor units (cents, paisa) plus an ISO currency code. Never floats.
export interface Money {
  amount: number;
  currency: string;
}

const EXPONENT: Record<string, number> = { JPY: 0, KRW: 0, VND: 0, KWD: 3, BHD: 3, OMR: 3, JOD: 3, TND: 3 };
export const exponentOf = (currency: string): number => EXPONENT[currency.toUpperCase()] ?? 2;

/** Parse a decimal string like Duffel's "166.75" exactly, without floating point. */
export function parseMoney(value: string | number, currency: string): Money {
  const s = String(value).trim();
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`Not a money amount: ${s}`);
  const exp = exponentOf(currency);
  const frac = (m[3] ?? '').padEnd(exp, '0');
  if (frac.length > exp && /[1-9]/.test(frac.slice(exp))) throw new Error(`Too many decimals for ${currency}: ${s}`);
  const amount = Number(m[2]) * 10 ** exp + Number(frac.slice(0, exp) || '0');
  return { amount: m[1] ? -amount : amount, currency: currency.toUpperCase() };
}

/** Format minor units as the decimal string Duffel expects, e.g. 16675 USD -> "166.75". */
export function toDecimalString(m: Money): string {
  const exp = exponentOf(m.currency);
  const neg = m.amount < 0;
  const abs = Math.abs(m.amount);
  if (exp === 0) return `${neg ? '-' : ''}${abs}`;
  const units = Math.floor(abs / 10 ** exp);
  const frac = String(abs % 10 ** exp).padStart(exp, '0');
  return `${neg ? '-' : ''}${units}.${frac}`;
}

export function add(a: Money, b: Money): Money {
  if (a.currency !== b.currency) throw new Error(`Currency mismatch: ${a.currency} + ${b.currency}`);
  return { amount: a.amount + b.amount, currency: a.currency };
}
export const zero = (currency: string): Money => ({ amount: 0, currency });

/** Add a percentage (up to 2 decimals, e.g. 5.25) rounded UP to the minor unit, so the agency never loses a cent. */
export function percentOf(m: Money, pct: number): Money {
  const bps = Math.round(pct * 100);
  return { amount: Math.ceil((m.amount * bps) / 10000), currency: m.currency };
}

/** Convert with a rate expressed as "units of `to` per 1 unit of `from`". */
export function convert(m: Money, to: string, rate: number): Money {
  const factor = 10 ** (exponentOf(to) - exponentOf(m.currency));
  return { amount: Math.round(m.amount * rate * factor), currency: to.toUpperCase() };
}
