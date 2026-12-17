import type { AppContext } from '../../context.js';
import { toAppError } from '../../lib/duffel.js';
import { DEFAULT_PRICING, type PricingSettings } from '../../store/types.js';
import type { DOffer, DOfferRequest, DPlace, DSeatMap } from './duffel-types.js';
import { mapOffer, mapPlace, mapSeatMaps, type Offer, type SeatMap } from './mappers.js';
import type { SearchInput } from './schema.js';

export const getPricing = (ctx: AppContext) => ctx.store.settings.get<PricingSettings>('pricing', DEFAULT_PRICING);

/** Duffel call with its errors turned into API errors. */
export async function duffelCall<T>(ctx: AppContext, fn: () => Promise<T>, context?: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw toAppError(e, ctx.logger, context);
  }
}

export async function suggestPlaces(ctx: AppContext, q: string) {
  const list = await duffelCall(ctx, () =>
    ctx.duffel.getList<DPlace>(`/places/suggestions?query=${encodeURIComponent(q)}`),
  );
  return list
    .filter((p) => p.iata_code)
    .slice(0, 10)
    .map((p) => ({ ...mapPlace(p), type: p.type ?? 'airport' }));
}

export async function search(ctx: AppContext, input: SearchInput) {
  const body = {
    slices: input.slices.map((s) => ({ origin: s.from, destination: s.to, departure_date: s.date })),
    passengers: [
      ...Array.from({ length: input.adults }, () => ({ type: 'adult' })),
      ...input.childAges.map((age) => ({ age })),
    ],
    cabin_class: input.cabin,
    ...(input.maxConnections != null ? { max_connections: input.maxConnections } : {}),
  };
  const res = await duffelCall(ctx, () =>
    ctx.duffel.post<DOfferRequest>('/air/offer_requests?return_offers=true&supplier_timeout=20000', body),
  );
  const offers: Offer[] = [];
  for (const o of res.offers ?? []) {
    try {
      offers.push(mapOffer(o));
    } catch (e) {
      ctx.logger.warn({ err: e, offerId: o.id }, 'Skipped an offer that could not be read');
    }
  }
  offers.sort((a, b) => a.supplierTotal.amount - b.supplierTotal.amount);
  return { offerRequestId: res.id, liveMode: res.live_mode, offers };
}

export const getOffer = async (ctx: AppContext, offerId: string): Promise<Offer> =>
  mapOffer(
    await duffelCall(
      ctx,
      () => ctx.duffel.get<DOffer>(`/air/offers/${offerId}?return_available_services=true`),
      'offer',
    ),
  );

/** Seat maps for an offer. Many airlines have none: that is an empty list, not an error. */
export async function getSeatMaps(ctx: AppContext, offerId: string): Promise<SeatMap[]> {
  try {
    return mapSeatMaps(await ctx.duffel.getList<DSeatMap>(`/air/seat_maps?offer_id=${offerId}`));
  } catch (e) {
    const err = toAppError(e, ctx.logger, 'offer');
    if (err && typeof err === 'object' && 'code' in err && ['NOT_FOUND', 'DETAILS_REJECTED'].includes(String(err.code)))
      return [];
    throw err;
  }
}
