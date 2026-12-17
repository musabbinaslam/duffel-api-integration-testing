import { Router } from 'express';
import type { AppContext } from '../../context.js';
import { duffelMode } from '../../config/env.js';
import { DEFAULT_PAYMENTS, type PaymentSettings } from '../../store/types.js';

/** Settings the public site needs: which payment methods to show, and whether this is test mode. */
export function settingsRoutes(ctx: AppContext) {
  const r = Router();
  r.get('/settings/public', async (_req, res) => {
    const payments = await ctx.store.settings.get<PaymentSettings>('payments', DEFAULT_PAYMENTS);
    res.json({ paymentMethods: payments.methods, duffelMode: duffelMode(ctx.env.DUFFEL_ACCESS_TOKEN) });
  });
  return r;
}
