import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const base = { DUFFEL_ACCESS_TOKEN: 'duffel_test_abc', ADMIN_API_KEY: 'x'.repeat(24) };

describe('env', () => {
  it('accepts a test token with defaults', () => {
    const env = loadEnv(base);
    expect(env.PORT).toBe(4000);
    expect(env.DATA_STORE).toBe('file');
  });
  it('refuses a missing token with a readable message', () => {
    expect(() => loadEnv({ ADMIN_API_KEY: 'x'.repeat(24) })).toThrow(/DUFFEL_ACCESS_TOKEN/);
  });
  it('refuses a live token unless allowed', () => {
    expect(() => loadEnv({ ...base, DUFFEL_ACCESS_TOKEN: 'duffel_live_abc' })).toThrow(/live Duffel token/);
    expect(
      loadEnv({ ...base, DUFFEL_ACCESS_TOKEN: 'duffel_live_abc', ALLOW_LIVE_DUFFEL: 'true' }).ALLOW_LIVE_DUFFEL,
    ).toBe(true);
  });
  it('needs a project id for Firestore and a real admin key in production', () => {
    expect(() => loadEnv({ ...base, DATA_STORE: 'firestore' })).toThrow(/FIREBASE_PROJECT_ID/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', ADMIN_API_KEY: 'change-me-change-me-change-me' })).toThrow(
      /ADMIN_API_KEY/,
    );
  });
});
