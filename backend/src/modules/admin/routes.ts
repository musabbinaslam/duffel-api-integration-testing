import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { notFound } from '../../lib/errors.js';
import { requireAdminKey } from '../../middleware/admin-key.js';
import { parse } from '../../middleware/validate.js';
import { DEFAULT_PAYMENTS, DEFAULT_PRICING } from '../../store/types.js';
import { refSchema } from '../bookings/schema.js';
import { markPaid, syncFromDuffel } from '../bookings/service.js';
import { paymentSettingsSchema, pricingSettingsSchema } from '../pricing/schema.js';

const listSchema = z.object({
  status: z.enum(['ticketed', 'confirmed', 'on_hold', 'cancelled']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  before: z.iso.datetime().optional(),
});

/** Staff routes: full booking data including cost and markup. Protected by x-admin-key until Phase 3 sign-in. */
export function adminRoutes(ctx: AppContext) {
  const r = Router();
  r.use(requireAdminKey(ctx.env.ADMIN_API_KEY));

  const load = async (ref: unknown) => {
    const b = await ctx.store.bookings.get(parse(refSchema, ref));
    if (!b) throw notFound('Booking not found');
    return b;
  };

  r.get('/bookings', async (req, res) => {
    const q = parse(listSchema, req.query);
    const items = await ctx.store.bookings.list({
      limit: q.limit,
      ...(q.status ? { status: q.status } : {}),
      ...(q.before ? { before: q.before } : {}),
    });
    res.json({ bookings: items, nextBefore: items.length === q.limit ? items[items.length - 1]?.createdAt : null });
  });
  r.get('/bookings/:ref', async (req, res) => {
    res.json({ booking: await load(req.params.ref) });
  });
  r.post('/bookings/:ref/mark-paid', async (req, res) => {
    const { acceptNewPrice } = parse(z.object({ acceptNewPrice: z.boolean().default(false) }), req.body ?? {});
    res.json({ booking: await markPaid(ctx, await load(req.params.ref), acceptNewPrice) });
  });
  r.post('/bookings/:ref/sync', async (req, res) => {
    res.json({ booking: await syncFromDuffel(ctx, await load(req.params.ref)) });
  });

  r.get('/settings', async (_req, res) => {
    const [pricing, payments] = await Promise.all([
      ctx.store.settings.get('pricing', DEFAULT_PRICING),
      ctx.store.settings.get('payments', DEFAULT_PAYMENTS),
    ]);
    res.json({ pricing, payments });
  });
  r.put('/settings/pricing', async (req, res) => {
    const value = parse(pricingSettingsSchema, req.body);
    await ctx.store.settings.put('pricing', value);
    ctx.logger.info({ settings: 'pricing' }, 'Settings changed');
    res.json({ pricing: value });
  });
  r.put('/settings/payments', async (req, res) => {
    const value = parse(paymentSettingsSchema, req.body);
    await ctx.store.settings.put('payments', value);
    ctx.logger.info({ settings: 'payments' }, 'Settings changed');
    res.json({ payments: value });
  });
  return r;
}
