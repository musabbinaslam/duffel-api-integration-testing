import type { Env } from '../config/env.js';
import { FileStore } from './file.js';
import { MemoryStore } from './memory.js';
import type { Store } from './types.js';

export async function openStore(env: Env): Promise<Store> {
  if (env.DATA_STORE === 'memory') return new MemoryStore();
  if (env.DATA_STORE === 'file') return FileStore.open(env.DATA_FILE);
  const { FirestoreStore } = await import('./firestore.js'); // only load firebase-admin when it is used
  return new FirestoreStore(env.FIREBASE_PROJECT_ID!);
}
export type { Store } from './types.js';
