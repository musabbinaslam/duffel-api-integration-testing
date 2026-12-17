import type { Env } from './config/env.js';
import type { DuffelClient } from './lib/duffel.js';
import type { Logger } from './lib/logger.js';
import type { Store } from './store/types.js';

/** Everything a route needs. Built once in server.ts; tests build their own with a fake Duffel and a memory store. */
export interface AppContext {
  env: Env;
  store: Store;
  duffel: DuffelClient;
  logger: Logger;
}
