// Writes the default pricing and payment settings to the configured store, without overwriting existing ones.
// Usage: npm run seed -w backend   (add --force to overwrite)
import { loadEnv } from '../src/config/env.js';
import { openStore } from '../src/store/index.js';
import { DEFAULT_PAYMENTS, DEFAULT_PRICING } from '../src/store/types.js';

try {
  process.loadEnvFile('.env');
} catch {
  /* no .env: use the real environment */
}
const env = loadEnv();
const store = await openStore(env);
const force = process.argv.includes('--force');

for (const [id, value] of [
  ['pricing', DEFAULT_PRICING],
  ['payments', DEFAULT_PAYMENTS],
] as const) {
  const current = await store.settings.get<Record<string, unknown>>(id, {});
  if (Object.keys(current).length && !force) {
    console.warn(`settings/${id}: already set, left as is (use --force to overwrite)`);
    continue;
  }
  await store.settings.put(id, value);
  console.warn(`settings/${id}: written to ${store.kind} store`);
}
