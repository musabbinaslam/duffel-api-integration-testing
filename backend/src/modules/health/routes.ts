import { Router } from 'express';
import type { AppContext } from '../../context.js';
import { duffelMode } from '../../config/env.js';

/**
 * GET /api/health: is the backend up, can it reach Duffel with its token, can it reach its database.
 * Returns 200 even when a dependency is down, so the page can show which part is broken.
 */
export function healthRoutes(ctx: AppContext) {
  const r = Router();
  r.get('/health', async (_req, res) => {
    const [duffel, store] = await Promise.all([
      ctx.duffel
        .getList('/air/airlines?limit=1')
        .then(() => ({ reachable: true, error: null as string | null }))
        .catch((e: Error & { status?: number }) => ({
          reachable: false,
          error: e.status === 401 ? 'Token rejected: it is wrong, expired or revoked' : e.message,
        })),
      ctx.store
        .ping()
        .then(() => ({ ok: true, error: null as string | null }))
        .catch((e: Error) => ({ ok: false, error: e.message })),
    ]);
    res.json({
      ok: duffel.reachable && store.ok,
      duffel: { mode: duffelMode(ctx.env.DUFFEL_ACCESS_TOKEN), ...duffel },
      store: { kind: ctx.store.kind, ...store },
      time: new Date().toISOString(),
    });
  });
  return r;
}
