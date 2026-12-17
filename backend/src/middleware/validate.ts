import type { z } from 'zod';
import { AppError } from '../lib/errors.js';

/** Check a request part against a schema. Fails with 400 VALIDATION_FAILED and the list of problems. */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  const first = issues[0];
  throw new AppError(
    400,
    'VALIDATION_FAILED',
    first ? `${first.path ? `${first.path}: ` : ''}${first.message}` : 'Invalid request',
    {
      issues,
    },
  );
}
