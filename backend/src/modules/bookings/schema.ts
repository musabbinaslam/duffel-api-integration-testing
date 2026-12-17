import { z } from 'zod';

const name = z
  .string()
  .trim()
  .min(1, 'Required')
  .max(40)
  .regex(/^[A-Za-z][A-Za-z' -]*$/, 'Use English letters as on the passport');
const money = z.object({ amount: z.number().int(), currency: z.string().regex(/^[A-Z]{3}$/) });

export const passengerSchema = z.object({
  id: z.string().regex(/^pas_[A-Za-z0-9]+$/, 'Not a passenger id'),
  title: z.enum(['mr', 'ms', 'mrs', 'miss', 'dr']),
  firstName: name,
  lastName: name,
  gender: z.enum(['m', 'f']),
  bornOn: z.iso.date(),
  passport: z
    .object({
      number: z
        .string()
        .trim()
        .min(5)
        .max(20)
        .regex(/^[A-Z0-9]+$/i),
      country: z.string().regex(/^[A-Z]{2}$/),
      expiresOn: z.iso.date(),
    })
    .optional(),
});

export const createBookingSchema = z.object({
  offerId: z.string().regex(/^off_[A-Za-z0-9]+$/, 'Not an offer id'),
  passengers: z.array(passengerSchema).min(1).max(9),
  contact: z.object({
    email: z.email().max(120),
    // E.164, which Duffel requires: + then 8 to 15 digits
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use international format, e.g. +923001234567'),
  }),
  services: z
    .array(
      z.object({
        id: z.string().regex(/^ase_[A-Za-z0-9]+$/, 'Not a service id'),
        quantity: z.number().int().min(1).max(9),
      }),
    )
    .max(40)
    .default([]),
  paymentMethod: z.enum(['card', 'jazzcash', 'easypaisa', 'bank']),
  expectedTotal: money,
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const quoteSchema = createBookingSchema.pick({ offerId: true, services: true, paymentMethod: true });
export type QuoteInput = z.infer<typeof quoteSchema>;

export const idempotencyKeySchema = z
  .string({ error: 'The Idempotency-Key header is required' })
  .regex(/^[A-Za-z0-9_-]{16,100}$/, 'Idempotency-Key must be 16 to 100 letters, digits, - or _');

export const refSchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-Z0-9]{5,8}$/, 'Booking reference looks wrong'));
export const lookupSchema = z.object({ ref: refSchema, lastName: z.string().trim().min(1).max(40) });
export const ownerSchema = z.object({ lastName: z.string().trim().min(1).max(40) });
export const changeQuoteSchema = ownerSchema.extend({
  sliceId: z.string().regex(/^sli_[A-Za-z0-9]+$/),
  date: z.iso.date(),
});
export const changeConfirmSchema = ownerSchema.extend({
  changeOfferId: z.string().regex(/^oco_[A-Za-z0-9]+$/),
  expectedChangeTotal: money,
});
