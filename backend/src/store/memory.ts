import { notFound } from '../lib/errors.js';
import type { Booking, IdempotencyRecord, ListOptions, Store } from './types.js';

const clone = <T>(v: T): T => structuredClone(v);

/** Keeps everything in memory. Used by the tests; the file store builds on it. */
export class MemoryStore implements Store {
  readonly kind: 'memory' | 'file' = 'memory';
  protected data = {
    bookings: {} as Record<string, Booking>,
    settings: {} as Record<string, object>,
    idempotency: {} as Record<string, IdempotencyRecord>,
  };

  protected async changed(): Promise<void> {
    /* the file store saves here */
  }

  async ping() {}

  bookings = {
    create: async (b: Booking) => {
      if (this.data.bookings[b.ref]) return false;
      this.data.bookings[b.ref] = clone(b);
      await this.changed();
      return true;
    },
    get: async (ref: string) => clone(this.data.bookings[ref] ?? null),
    findByPnr: async (pnr: string) =>
      clone(Object.values(this.data.bookings).find((b) => b.duffel.bookingReference === pnr) ?? null),
    update: async (ref: string, fn: (b: Booking) => Booking) => {
      const cur = this.data.bookings[ref];
      if (!cur) throw notFound('Booking not found');
      const next = fn(clone(cur));
      this.data.bookings[ref] = clone(next);
      await this.changed();
      return clone(next);
    },
    list: async ({ status, limit, before }: ListOptions) =>
      clone(
        Object.values(this.data.bookings)
          .filter((b) => (!status || b.status === status) && (!before || b.createdAt < before))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, limit),
      ),
  };

  settings = {
    get: async <T extends object>(id: string, fallback: T): Promise<T> =>
      clone({ ...fallback, ...((this.data.settings[id] as Partial<T>) ?? {}) }),
    put: async <T extends object>(id: string, value: T) => {
      this.data.settings[id] = clone(value);
      await this.changed();
    },
  };

  idempotency = {
    claim: async (key: string, fingerprint: string) => {
      const cur = this.data.idempotency[key];
      if (cur) return clone(cur);
      this.data.idempotency[key] = {
        key,
        fingerprint,
        state: 'in_progress',
        bookingRef: null,
        duffelOrderId: null,
        createdAt: new Date().toISOString(),
      };
      await this.changed();
      return null;
    },
    update: async (key: string, patch: Partial<IdempotencyRecord>) => {
      const cur = this.data.idempotency[key];
      if (cur) this.data.idempotency[key] = { ...cur, ...patch };
      await this.changed();
    },
    release: async (key: string) => {
      delete this.data.idempotency[key];
      await this.changed();
    },
  };
}
