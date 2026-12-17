import { ApiError } from '../../api/client';
import type { Money } from '../../types/api';

/** What the booking page does after POST /bookings fails. Keyed on the server's stable error codes (docs/api.md). */
export type BookingFailure =
  | { kind: 'price_changed'; total: Money | null }
  | { kind: 'offer_gone' }
  | { kind: 'airline_error' }
  | { kind: 'details_rejected'; message: string }
  | { kind: 'extras_gone' }
  | { kind: 'hold_not_available'; message: string }
  /** The booking may or may not have gone through: retry with the same Idempotency-Key, which can never book twice. */
  | { kind: 'retry'; message: string }
  /** The airline booked it but we could not save it. Never retry: the customer must contact the agency. */
  | { kind: 'not_saved'; message: string }
  | { kind: 'other'; message: string; code: string };

const isMoney = (v: unknown): v is Money =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Money).amount === 'number' &&
  typeof (v as Money).currency === 'string';

export function classifyBookingError(e: unknown): BookingFailure {
  if (!(e instanceof ApiError)) return { kind: 'retry', message: 'Something went wrong. Please try again.' };
  switch (e.code) {
    case 'PRICE_CHANGED': {
      const t = (e.details as { total?: unknown } | undefined)?.total;
      return { kind: 'price_changed', total: isMoney(t) ? t : null };
    }
    case 'OFFER_UNAVAILABLE':
      return { kind: 'offer_gone' };
    case 'AIRLINE_ERROR':
      return { kind: 'airline_error' };
    case 'DETAILS_REJECTED':
      return { kind: 'details_rejected', message: e.message };
    case 'SERVICE_UNAVAILABLE':
      return { kind: 'extras_gone' };
    case 'HOLD_NOT_AVAILABLE':
      return { kind: 'hold_not_available', message: e.message };
    case 'BOOKING_NOT_SAVED':
      return { kind: 'not_saved', message: e.message };
    case 'NETWORK':
    case 'REQUEST_IN_PROGRESS':
    case 'RATE_LIMITED':
    case 'SUPPLIER_BUSY':
    case 'SUPPLIER_UNAVAILABLE':
      return {
        kind: 'retry',
        message:
          e.code === 'REQUEST_IN_PROGRESS'
            ? 'Your booking is still being processed. Wait a few seconds, then try again: you will not be charged twice.'
            : `${e.message} You can safely try again: the same booking is never made twice.`,
      };
    default:
      return e.status >= 500
        ? { kind: 'retry', message: `${e.message} You can safely try again: the same booking is never made twice.` }
        : { kind: 'other', message: e.message, code: e.code };
  }
}
