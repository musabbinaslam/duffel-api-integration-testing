import { AppError } from './errors.js';
import type { Logger } from './logger.js';

export interface DuffelErrorItem {
  code?: string;
  title?: string;
  message?: string;
  type?: string;
  source?: { field?: string; pointer?: string };
}

/** Raw failure from Duffel, before it is turned into an AppError for the API. */
export class DuffelError extends Error {
  constructor(
    public readonly status: number,
    public readonly errors: DuffelErrorItem[],
    public readonly requestId?: string,
  ) {
    const first = errors[0];
    super(first?.message ?? first?.title ?? `Duffel request failed (${status})`);
  }
  get code(): string {
    return this.errors[0]?.code ?? 'unknown';
  }
}

export interface DuffelClientOptions {
  token: string;
  baseUrl: string;
  logger?: Logger;
  timeoutMs?: number;
}

export type DuffelClient = ReturnType<typeof createDuffelClient>;

export function createDuffelClient({ token, baseUrl, logger, timeoutMs = 60_000 }: DuffelClientOptions) {
  async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(baseUrl + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Duffel-Version': 'v2',
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify({ data: body }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      logger?.error({ err: e, path }, 'Duffel unreachable');
      throw new DuffelError(0, [{ code: 'network_error', message: (e as Error).message }]);
    }
    const text = await res.text();
    let json: { data?: unknown; errors?: DuffelErrorItem[]; meta?: { request_id?: string } } | null = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    logger?.debug({ method, path, status: res.status, ms: Date.now() - started }, 'duffel');
    if (!res.ok) throw new DuffelError(res.status, json?.errors ?? [], json?.meta?.request_id);
    return json as T;
  }
  return {
    get: <T>(path: string) => request<{ data: T }>('GET', path).then((r) => r.data),
    getList: <T>(path: string) => request<{ data: T[] }>('GET', path).then((r) => r.data),
    post: <T>(path: string, body?: unknown) => request<{ data: T }>('POST', path, body).then((r) => r.data),
  };
}

const OFFER_GONE = new Set([
  'offer_no_longer_available',
  'offer_expired',
  'offer_request_already_booked',
  'already_booked',
]);
const DETAILS_REJECTED = new Set([
  'validation_error',
  'invalid_phone_number',
  'born_on_does_not_match',
  'invalid_passenger_name',
  'passenger_name_too_long',
  'invalid_identity_document',
  'unsupported_passenger_type',
]);

/** Turn a Duffel failure into the error the API returns. Logs the raw detail; never sends the token or internals out. */
export function toAppError(e: unknown, logger?: Logger, context?: string): unknown {
  if (!(e instanceof DuffelError)) return e;
  const log = { status: e.status, code: e.code, duffelRequestId: e.requestId, errors: e.errors, context };
  if (e.status === 401 || e.status === 403) {
    logger?.error(log, 'Duffel rejected the access token: it is wrong, expired or revoked');
    return new AppError(
      503,
      'SUPPLIER_UNAVAILABLE',
      'Flight booking is not available right now. Please try again later.',
    );
  }
  if (e.status === 0 || e.status === 429) {
    logger?.warn(log, 'Duffel busy or unreachable');
    return new AppError(503, 'SUPPLIER_BUSY', 'The flight system is busy. Please try again in a moment.');
  }
  if (OFFER_GONE.has(e.code) || (e.status === 404 && context === 'offer')) {
    logger?.info(log, 'Offer gone');
    return new AppError(409, 'OFFER_UNAVAILABLE', 'This fare is no longer available. Please search again.');
  }
  if (e.code === 'price_changed') {
    return new AppError(409, 'PRICE_CHANGED', 'The airline changed the price. Please check the new price.');
  }
  if (DETAILS_REJECTED.has(e.code) || (e.status === 422 && e.errors[0]?.type === 'validation_error')) {
    logger?.info(log, 'Duffel rejected the request details');
    return new AppError(422, 'DETAILS_REJECTED', e.message, {
      field: e.errors[0]?.source?.field,
      pointer: e.errors[0]?.source?.pointer,
      duffelCode: e.code,
    });
  }
  if (e.status === 404) return new AppError(404, 'NOT_FOUND', e.message);
  if (
    e.status >= 500 ||
    e.code === 'internal_error' ||
    e.code === 'airline_error' ||
    e.errors[0]?.type === 'airline_error'
  ) {
    logger?.warn(log, 'Airline or Duffel error');
    return new AppError(502, 'AIRLINE_ERROR', 'The airline did not confirm this request. Nothing has been charged.', {
      duffelCode: e.code,
      duffelMessage: e.message,
    });
  }
  logger?.warn(log, 'Unhandled Duffel error');
  return new AppError(502, 'SUPPLIER_ERROR', e.message);
}
