import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // The Firestore test needs the emulator; run it with `npm run test:firestore`.
    exclude: process.env.FIRESTORE_EMULATOR_HOST ? [] : ['tests/firestore-store.test.ts'],
    testTimeout: 20000,
  },
});
