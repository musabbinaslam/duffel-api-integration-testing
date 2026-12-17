import { add, type Money, percentOf } from '../../lib/money.js';
import type { PricingSettings } from '../../store/types.js';
import type { Offer, OfferService } from '../flights/mappers.js';

/** The markup percentage for an airline: its own rule if one is enabled, otherwise the default. */
export function markupPct(settings: PricingSettings, airlineCode: string): number {
  const rule = settings.airlineRules.find((r) => r.enabled && r.code.toUpperCase() === airlineCode.toUpperCase());
  return rule ? rule.pct : settings.flightMarkupPct;
}

export interface FarePrice {
  supplier: Money;
  markup: Money;
  customer: Money;
}
export function priceFare(offer: Offer, settings: PricingSettings): FarePrice {
  const markup = percentOf(offer.supplierTotal, markupPct(settings, offer.airline.code));
  return { supplier: offer.supplierTotal, markup, customer: add(offer.supplierTotal, markup) };
}

const publicService = (s: OfferService) => ({
  id: s.id,
  type: s.type,
  price: s.cost, // extras are sold at cost
  maxQuantity: s.maxQuantity,
  passengerIds: s.passengerIds,
  segmentIds: s.segmentIds,
  meta: s.meta,
});

/** What the browser gets for an offer: the customer price only, never cost or markup. */
export function publicOffer(offer: Offer, settings: PricingSettings) {
  const { customer } = priceFare(offer, settings);
  const { supplierTotal: _cost, services, ...rest } = offer;
  return { ...rest, price: customer, services: services.map(publicService) };
}
export type PublicOffer = ReturnType<typeof publicOffer>;
