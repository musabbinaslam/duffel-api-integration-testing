import { z } from 'zod';

const pct = z.number().min(0).max(50).multipleOf(0.01);

export const pricingSettingsSchema = z.object({
  flightMarkupPct: pct,
  airlineRules: z
    .array(
      z.object({
        code: z.string().regex(/^[A-Z0-9]{2}$/, 'Airline code is 2 letters or digits'),
        pct,
        enabled: z.boolean(),
      }),
    )
    .max(200)
    .refine((rules) => new Set(rules.map((r) => r.code)).size === rules.length, 'Each airline can have only one rule'),
  fxToPkr: z.record(z.string().regex(/^[A-Z]{3}$/), z.number().positive().max(100_000)),
});

export const paymentSettingsSchema = z.object({
  methods: z.object({ card: z.boolean(), jazzcash: z.boolean(), easypaisa: z.boolean(), bank: z.boolean() }),
});
