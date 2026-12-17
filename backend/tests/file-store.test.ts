import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FileStore } from '../src/store/file.js';

let dir = '';
afterEach(() => (dir ? rm(dir, { recursive: true, force: true }) : undefined));

describe('file store', () => {
  it('keeps data across restarts', async () => {
    dir = await mkdtemp(join(tmpdir(), 'parwaz-'));
    const file = join(dir, 'db.json');
    const a = await FileStore.open(file);
    await a.settings.put('pricing', { flightMarkupPct: 7 });
    expect(await a.idempotency.claim('k1', 'f')).toBeNull();
    expect((await a.idempotency.claim('k1', 'f'))?.state).toBe('in_progress');

    const b = await FileStore.open(file);
    expect(await b.settings.get('pricing', { flightMarkupPct: 5, other: 1 })).toEqual({ flightMarkupPct: 7, other: 1 });
    expect((await b.idempotency.claim('k1', 'f'))?.key).toBe('k1');
    expect(JSON.parse(await readFile(file, 'utf8')).settings.pricing.flightMarkupPct).toBe(7);
  });
});
