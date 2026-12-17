import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { MemoryStore } from './memory.js';

/** Local development store: the memory store, saved to one JSON file after every change. Not for production. */
export class FileStore extends MemoryStore {
  override readonly kind = 'file' as const;
  private queue: Promise<void> = Promise.resolve();

  private constructor(private readonly file: string) {
    super();
  }

  static async open(file: string): Promise<FileStore> {
    const s = new FileStore(file);
    try {
      const raw = JSON.parse(await readFile(file, 'utf8'));
      s.data = { bookings: raw.bookings ?? {}, settings: raw.settings ?? {}, idempotency: raw.idempotency ?? {} };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
        throw new Error(`Cannot read ${file}: ${(e as Error).message}`);
    }
    return s;
  }

  protected override changed(): Promise<void> {
    const snapshot = JSON.stringify(this.data, null, 2);
    // Writes one at a time, each to a temp file then renamed, so a crash never leaves half a file.
    this.queue = this.queue.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, snapshot);
      await rename(tmp, this.file);
    });
    return this.queue;
  }
}
