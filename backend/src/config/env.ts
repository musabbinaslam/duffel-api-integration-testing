import { z } from 'zod';

// Read and check every setting once, at start-up. The server refuses to start with a clear message instead of failing later.
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    FRONTEND_ORIGIN: z.string().default('http://localhost:5173'),
    DUFFEL_ACCESS_TOKEN: z
      .string({ error: 'DUFFEL_ACCESS_TOKEN is missing. Put your Duffel token in backend/.env' })
      .regex(/^duffel_(test|live)_\S+$/, 'DUFFEL_ACCESS_TOKEN must start with duffel_test_ or duffel_live_'),
    DUFFEL_API_URL: z.url().default('https://api.duffel.com'),
    ALLOW_LIVE_DUFFEL: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    DATA_STORE: z.enum(['file', 'firestore', 'memory']).default('file'),
    DATA_FILE: z.string().default('./data/dev-db.json'),
    FIREBASE_PROJECT_ID: z.string().optional(),
    ADMIN_API_KEY: z.string().min(24, 'ADMIN_API_KEY must be at least 24 characters'),
  })
  .superRefine((e, ctx) => {
    if (e.DUFFEL_ACCESS_TOKEN.startsWith('duffel_live_') && !e.ALLOW_LIVE_DUFFEL)
      ctx.addIssue({
        code: 'custom',
        path: ['DUFFEL_ACCESS_TOKEN'],
        message: 'This is a live Duffel token: it books real tickets. Set ALLOW_LIVE_DUFFEL=true to use it.',
      });
    if (e.DATA_STORE === 'firestore' && !e.FIREBASE_PROJECT_ID)
      ctx.addIssue({ code: 'custom', path: ['FIREBASE_PROJECT_ID'], message: 'Needed when DATA_STORE=firestore' });
    if (e.NODE_ENV === 'production' && e.ADMIN_API_KEY.startsWith('change-me'))
      ctx.addIssue({ code: 'custom', path: ['ADMIN_API_KEY'], message: 'Set a real ADMIN_API_KEY in production' });
  });

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`);
    throw new Error(`Backend settings are not valid (backend/.env):\n${lines.join('\n')}`);
  }
  return parsed.data;
}

export const duffelMode = (token: string): 'test' | 'live' => (token.startsWith('duffel_live_') ? 'live' : 'test');
