import { duffelMode, loadEnv } from './config/env.js';
import { createApp } from './app.js';
import { createDuffelClient } from './lib/duffel.js';
import { createLogger } from './lib/logger.js';
import { openStore } from './store/index.js';

function readDotEnv() {
  try {
    process.loadEnvFile('.env'); // Node's own .env reader; real environment variables win
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
}

async function main() {
  readDotEnv();
  let env;
  try {
    env = loadEnv();
  } catch (e) {
    console.error(`\n${(e as Error).message}\n\nCopy backend/.env.example to backend/.env and fill it in.\n`);
    process.exit(1);
  }
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
  const store = await openStore(env);
  const duffel = createDuffelClient({ token: env.DUFFEL_ACCESS_TOKEN, baseUrl: env.DUFFEL_API_URL, logger });
  const app = createApp({ env, store, duffel, logger });

  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, duffel: duffelMode(env.DUFFEL_ACCESS_TOKEN), store: store.kind },
      `API ready on http://localhost:${env.PORT}/api`,
    );
  });
  const stop = (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

void main();
