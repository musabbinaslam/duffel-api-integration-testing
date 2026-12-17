import { type RequestHandler, Router } from 'express';
import type { AppContext } from '../../context.js';
import { parse } from '../../middleware/validate.js';
import {
  changeConfirmSchema,
  changeQuoteSchema,
  createBookingSchema,
  idempotencyKeySchema,
  lookupSchema,
  quoteSchema,
  ownerSchema,
  refSchema,
} from './schema.js';
import {
  cancelConfirm,
  cancelQuote,
  changeConfirm,
  changeQuote,
  createBooking,
  findForCustomer,
  publicBooking,
  publicQuote,
  quoteBooking,
} from './service.js';

/**
 * Customer booking routes. Until customer accounts exist (Phase 3), the booking reference plus a passenger's
 * last name is the proof of ownership, as on airline "manage booking" pages.
 */
export function bookingsRoutes(ctx: AppContext, bookingLimit?: RequestHandler) {
  const r = Router();
  const limited = bookingLimit ? [bookingLimit] : [];

  r.post('/bookings/quote', async (req, res) => {
    const input = parse(quoteSchema, req.body);
    res.json({ quote: publicQuote(await quoteBooking(ctx, input)) });
  });

  r.post('/bookings', ...limited, async (req, res) => {
    const key = parse(idempotencyKeySchema, req.get('idempotency-key'));
    const input = parse(createBookingSchema, req.body);
    const { booking, replayed } = await createBooking(ctx, key, input);
    res.status(replayed ? 200 : 201).json({ booking: publicBooking(booking), replayed });
  });

  r.get('/bookings/lookup', ...limited, async (req, res) => {
    const { ref, lastName } = parse(lookupSchema, req.query);
    res.json({ booking: publicBooking(await findForCustomer(ctx, ref, lastName)) });
  });

  const owned = async (req: { params: { ref?: string }; body: unknown }) => {
    const ref = parse(refSchema, req.params.ref);
    const { lastName } = parse(ownerSchema, req.body);
    return findForCustomer(ctx, ref, lastName);
  };

  r.post('/bookings/:ref/cancel-quote', ...limited, async (req, res) => {
    const b = await cancelQuote(ctx, await owned(req));
    res.json({ booking: publicBooking(b) });
  });
  r.post('/bookings/:ref/cancel', ...limited, async (req, res) => {
    const b = await cancelConfirm(ctx, await owned(req));
    res.json({ booking: publicBooking(b) });
  });
  r.post('/bookings/:ref/change-quote', ...limited, async (req, res) => {
    const b = await owned(req);
    const { sliceId, date } = parse(changeQuoteSchema, req.body);
    res.json({ options: await changeQuote(ctx, b, sliceId, date) });
  });
  r.post('/bookings/:ref/change', ...limited, async (req, res) => {
    const b = await owned(req);
    const { changeOfferId, expectedChangeTotal } = parse(changeConfirmSchema, req.body);
    res.json({ booking: publicBooking(await changeConfirm(ctx, b, changeOfferId, expectedChangeTotal)) });
  });

  return r;
}
