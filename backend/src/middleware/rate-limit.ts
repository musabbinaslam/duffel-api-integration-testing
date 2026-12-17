import { rateLimit } from 'express-rate-limit';

/** Per-IP limits. Searches and bookings hit Duffel, so they get tighter limits than the rest. */
export function rateLimits(enabled: boolean) {
  const make = (limit: number, message: string) =>
    enabled
      ? rateLimit({
          windowMs: 60_000,
          limit,
          standardHeaders: 'draft-8',
          legacyHeaders: false,
          message: { error: { code: 'RATE_LIMITED', message } },
        })
      : undefined;
  return {
    general: make(300, 'Too many requests. Please slow down.'),
    search: make(30, 'Too many searches in a minute. Please wait a moment.'),
    booking: make(10, 'Too many booking attempts in a minute. Please wait a moment.'),
  };
}
