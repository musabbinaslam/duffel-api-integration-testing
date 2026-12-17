import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

const digest = (s: string) => createHash('sha256').update(s).digest();

/**
 * Temporary admin protection until staff sign-in (Phase 3): the x-admin-key header must equal ADMIN_API_KEY.
 * Compared in constant time so the key cannot be guessed from response timings.
 */
export const requireAdminKey =
  (key: string): RequestHandler =>
  (req, _res, next) => {
    const given = req.get('x-admin-key') ?? '';
    if (!given || !timingSafeEqual(digest(given), digest(key)))
      return next(new AppError(401, 'UNAUTHORIZED', 'Admin key missing or wrong'));
    next();
  };
