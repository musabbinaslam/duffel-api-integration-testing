import { pino } from 'pino';
import { createApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';
import type { AppContext } from '../../src/context.js';
import { createDuffelClient } from '../../src/lib/duffel.js';
import { MemoryStore } from '../../src/store/memory.js';
import type { FakeDuffel } from './fake-duffel.js';

export const ADMIN_KEY = 'test-admin-key-0123456789abcdef';

export function buildTestApp(fake: FakeDuffel, token = 'duffel_test_fake') {
  const env = loadEnv({
    NODE_ENV: 'test',
    DUFFEL_ACCESS_TOKEN: token,
    DUFFEL_API_URL: fake.url,
    DATA_STORE: 'memory',
    ADMIN_API_KEY: ADMIN_KEY,
  });
  const logger = pino({ level: 'silent' });
  const ctx: AppContext = {
    env,
    logger,
    store: new MemoryStore(),
    duffel: createDuffelClient({
      token: env.DUFFEL_ACCESS_TOKEN,
      baseUrl: env.DUFFEL_API_URL,
      logger,
      timeoutMs: 5000,
    }),
  };
  return { app: createApp(ctx, { rateLimit: false }), ctx };
}
