import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { AppContext } from './context.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { rateLimits } from './middleware/rate-limit.js';
import { adminRoutes } from './modules/admin/routes.js';
import { bookingsRoutes } from './modules/bookings/routes.js';
import { flightsRoutes } from './modules/flights/routes.js';
import { healthRoutes } from './modules/health/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';

export function createApp(ctx: AppContext, opts: { rateLimit?: boolean } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind nginx in production: use the real client IP for rate limits
  app.use(helmet());
  app.use(cors({ origin: ctx.env.FRONTEND_ORIGIN.split(',').map((s) => s.trim()), credentials: true }));
  app.use(express.json({ limit: '200kb' }));
  if (ctx.env.NODE_ENV !== 'test')
    app.use(pinoHttp({ logger: ctx.logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));

  const limits = rateLimits(opts.rateLimit ?? ctx.env.NODE_ENV !== 'test');
  const api = express.Router();
  if (limits.general) api.use(limits.general);
  api.use(healthRoutes(ctx));
  api.use(settingsRoutes(ctx));
  api.use(flightsRoutes(ctx, limits.search));
  api.use(bookingsRoutes(ctx, limits.booking));
  api.use('/admin', adminRoutes(ctx));
  api.use(notFoundHandler);

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler(ctx.logger));
  return app;
}
