import { describe, expect, it } from 'vitest';
import { FirestoreStore } from '../src/store/firestore.js';
import type { Booking } from '../src/store/types.js';

// Runs only against the Firestore emulator: npm run test:firestore -w backend
const store = new FirestoreStore('demo-parwaz');

const booking = (ref: string, createdAt: string, status: Booking['status']) =>
  ({ ref, createdAt, status, duffel: { bookingReference: `PNR${ref}` }, events: [] }) as unknown as Booking;

describe('Firestore store (emulator)', () => {
  it('creates once, reads, updates in a transaction and finds by PNR', async () => {
    const ref = `T${Date.now()}`;
    expect(await store.bookings.create(booking(ref, new Date().toISOString(), 'on_hold'))).toBe(true);
    expect(await store.bookings.create(booking(ref, new Date().toISOString(), 'on_hold'))).toBe(false);
    const updated = await store.bookings.update(ref, (b) => ({ ...b, status: 'ticketed' }));
    expect(updated.status).toBe('ticketed');
    expect((await store.bookings.findByPnr(`PNR${ref}`))?.ref).toBe(ref);
  });

  it('claims an idempotency key only once', async () => {
    const key = `k-${Date.now()}`;
    expect(await store.idempotency.claim(key, 'fp')).toBeNull();
    expect((await store.idempotency.claim(key, 'fp'))?.state).toBe('in_progress');
    await store.idempotency.release(key);
    expect(await store.idempotency.claim(key, 'fp')).toBeNull();
  });

  it('merges settings with defaults', async () => {
    await store.settings.put('pricing', { flightMarkupPct: 3 });
    expect(await store.settings.get('pricing', { flightMarkupPct: 5, x: 1 })).toEqual({ flightMarkupPct: 3, x: 1 });
  });
});
