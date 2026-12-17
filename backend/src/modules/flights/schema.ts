import { z } from 'zod';

const iata = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter airport or city code'));
const date = z.iso.date('Use a date like 2027-03-14');

export const searchSchema = z
  .object({
    slices: z
      .array(z.object({ from: iata, to: iata, date }))
      .min(1)
      .max(6),
    adults: z.number().int().min(1).max(9),
    childAges: z.array(z.number().int().min(2).max(17)).max(8).default([]),
    cabin: z.enum(['economy', 'premium_economy', 'business', 'first']).default('economy'),
    maxConnections: z.number().int().min(0).max(2).optional(),
  })
  .refine((s) => s.adults + s.childAges.length <= 9, { message: 'At most 9 travellers', path: ['adults'] })
  .refine((s) => s.slices.every((sl) => sl.from !== sl.to), { message: 'From and to must differ', path: ['slices'] })
  .refine((s) => s.slices.every((sl, i) => i === 0 || sl.date >= s.slices[i - 1]!.date), {
    message: 'Each flight must be on or after the one before',
    path: ['slices'],
  });
export type SearchInput = z.infer<typeof searchSchema>;

export const offerIdSchema = z.string().regex(/^off_[A-Za-z0-9]+$/, 'Not an offer id');
export const placesQuerySchema = z.object({ q: z.string().trim().min(2).max(50) });
