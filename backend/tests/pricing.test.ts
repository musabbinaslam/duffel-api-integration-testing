import { describe, expect, it } from 'vitest';
import type { Offer } from '../src/modules/flights/mappers.js';
import { markupPct, priceFare, publicOffer } from '../src/modules/pricing/pricing.js';
import { DEFAULT_PRICING } from '../src/store/types.js';

const offer = {
  id: 'off_1',
  airline: { code: 'PK', name: 'PIA', logoUrl: null, conditionsUrl: null },
  supplierTotal: { amount: 20000, currency: 'USD' },
  services: [],
} as unknown as Offer;

describe('pricing', () => {
  it('uses the default markup', () => {
    expect(priceFare(offer, DEFAULT_PRICING)).toEqual({
      supplier: { amount: 20000, currency: 'USD' },
      markup: { amount: 1000, currency: 'USD' },
      customer: { amount: 21000, currency: 'USD' },
    });
  });
  it('uses an enabled airline rule, and ignores a disabled one', () => {
    const s = { ...DEFAULT_PRICING, airlineRules: [{ code: 'PK', pct: 2, enabled: true }] };
    expect(markupPct(s, 'PK')).toBe(2);
    expect(markupPct({ ...s, airlineRules: [{ code: 'PK', pct: 2, enabled: false }] }, 'PK')).toBe(5);
  });
  it('never exposes cost or markup to the browser', () => {
    const pub = publicOffer(offer, DEFAULT_PRICING);
    expect(pub.price).toEqual({ amount: 21000, currency: 'USD' });
    expect(JSON.stringify(pub)).not.toMatch(/supplier|markup/i);
  });
});
