import { Router } from 'express';
import type { AppContext } from '../../context.js';
import { parse } from '../../middleware/validate.js';
import { publicOffer } from '../pricing/pricing.js';
import { offerIdSchema, placesQuerySchema, searchSchema } from './schema.js';
import { getOffer, getPricing, getSeatMaps, search, suggestPlaces } from './service.js';

export function flightsRoutes(ctx: AppContext, searchLimit?: import('express').RequestHandler) {
  const r = Router();

  r.get('/places', async (req, res) => {
    const { q } = parse(placesQuerySchema, req.query);
    res.json({ data: await suggestPlaces(ctx, q) });
  });

  r.post('/flights/search', ...(searchLimit ? [searchLimit] : []), async (req, res) => {
    const input = parse(searchSchema, req.body);
    const [result, pricing] = await Promise.all([search(ctx, input), getPricing(ctx)]);
    res.json({
      offerRequestId: result.offerRequestId,
      liveMode: result.liveMode,
      offers: result.offers.map((o) => publicOffer(o, pricing)),
    });
  });

  r.get('/flights/offers/:offerId', async (req, res) => {
    const id = parse(offerIdSchema, req.params.offerId);
    const [offer, pricing] = await Promise.all([getOffer(ctx, id), getPricing(ctx)]);
    res.json({ offer: publicOffer(offer, pricing) });
  });

  r.get('/flights/offers/:offerId/seats', async (req, res) => {
    const id = parse(offerIdSchema, req.params.offerId);
    const maps = await getSeatMaps(ctx, id);
    // Seats are sold at cost: the price shown is what the airline charges.
    res.json({
      seatMaps: maps.map((m) => ({
        ...m,
        cabins: m.cabins.map((c) => ({
          ...c,
          rows: c.rows.map((row) =>
            row.map((sec) =>
              sec.map(({ options, ...el }) => ({
                ...el,
                options: options.map((o) => ({ serviceId: o.serviceId, passengerId: o.passengerId, price: o.cost })),
              })),
            ),
          ),
        })),
      })),
    });
  });

  return r;
}
