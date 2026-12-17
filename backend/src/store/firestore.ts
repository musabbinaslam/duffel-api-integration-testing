import { type App, applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { notFound } from '../lib/errors.js';
import type { Booking, IdempotencyRecord, ListOptions, Store } from './types.js';

/**
 * Firestore store for staging and production. Credentials come from GOOGLE_APPLICATION_CREDENTIALS
 * (the service-account JSON) or, against the emulator, from FIRESTORE_EMULATOR_HOST.
 */
export class FirestoreStore implements Store {
  readonly kind = 'firestore' as const;
  private readonly db: Firestore;

  constructor(projectId: string) {
    const existing = getApps()[0];
    const app: App =
      existing ??
      initializeApp(
        process.env.FIRESTORE_EMULATOR_HOST ? { projectId } : { projectId, credential: applicationDefault() },
      );
    this.db = getFirestore(app);
  }

  async ping() {
    await this.db.collection('settings').limit(1).get();
  }

  private col = (name: 'bookings' | 'settings' | 'idempotency') => this.db.collection(name);

  bookings = {
    create: async (b: Booking) => {
      try {
        await this.col('bookings').doc(b.ref).create(b);
        return true;
      } catch (e) {
        if ((e as { code?: number }).code === 6) return false; // ALREADY_EXISTS
        throw e;
      }
    },
    get: async (ref: string) => {
      const d = await this.col('bookings').doc(ref).get();
      return d.exists ? (d.data() as Booking) : null;
    },
    findByPnr: async (pnr: string) => {
      const q = await this.col('bookings').where('duffel.bookingReference', '==', pnr).limit(1).get();
      return q.empty ? null : (q.docs[0]!.data() as Booking);
    },
    update: (ref: string, fn: (b: Booking) => Booking) =>
      this.db.runTransaction(async (tx) => {
        const doc = this.col('bookings').doc(ref);
        const snap = await tx.get(doc);
        if (!snap.exists) throw notFound('Booking not found');
        const next = fn(snap.data() as Booking);
        tx.set(doc, next);
        return next;
      }),
    list: async ({ status, limit, before }: ListOptions) => {
      let q = this.col('bookings').orderBy('createdAt', 'desc');
      if (status) q = this.col('bookings').where('status', '==', status).orderBy('createdAt', 'desc');
      if (before) q = q.startAfter(before);
      const res = await q.limit(limit).get();
      return res.docs.map((d) => d.data() as Booking);
    },
  };

  settings = {
    get: async <T extends object>(id: string, fallback: T): Promise<T> => {
      const d = await this.col('settings').doc(id).get();
      return { ...fallback, ...((d.data() as Partial<T>) ?? {}) };
    },
    put: async <T extends object>(id: string, value: T) => {
      await this.col('settings').doc(id).set(value);
    },
  };

  idempotency = {
    claim: async (key: string, fingerprint: string) => {
      const rec: IdempotencyRecord = {
        key,
        fingerprint,
        state: 'in_progress',
        bookingRef: null,
        duffelOrderId: null,
        createdAt: new Date().toISOString(),
      };
      try {
        await this.col('idempotency').doc(key).create(rec);
        return null;
      } catch (e) {
        if ((e as { code?: number }).code !== 6) throw e;
        const d = await this.col('idempotency').doc(key).get();
        return d.data() as IdempotencyRecord;
      }
    },
    update: async (key: string, patch: Partial<IdempotencyRecord>) => {
      await this.col('idempotency').doc(key).set(patch, { merge: true });
    },
    release: async (key: string) => {
      await this.col('idempotency').doc(key).delete();
    },
  };
}
