import type {
  Booking,
  ChangeOption,
  CreateBookingRequest,
  Health,
  Money,
  Offer,
  Place,
  PublicSettings,
  Quote,
  QuoteRequest,
  SearchRequest,
  SearchResponse,
  SeatMap,
} from '../types/api';
import { api } from './client';

export const getHealth = () => api<Health>('/health');
export const getPublicSettings = () => api<PublicSettings>('/settings/public');
export const suggestPlaces = (q: string) =>
  api<{ data: Place[] }>(`/places?q=${encodeURIComponent(q)}`).then((r) => r.data);
export const searchFlights = (req: SearchRequest) =>
  api<SearchResponse>('/flights/search', { method: 'POST', json: req });
export const getOffer = (id: string) => api<{ offer: Offer }>(`/flights/offers/${id}`).then((r) => r.offer);
export const getSeatMaps = (offerId: string) =>
  api<{ seatMaps: SeatMap[] }>(`/flights/offers/${offerId}/seats`).then((r) => r.seatMaps);
export const quoteBooking = (req: QuoteRequest) =>
  api<{ quote: Quote }>('/bookings/quote', { method: 'POST', json: req }).then((r) => r.quote);
/** The key must be new for each booking attempt and the same on a retry of that attempt: the server never books twice. */
export const createBooking = (idempotencyKey: string, req: CreateBookingRequest) =>
  api<{ booking: Booking; replayed: boolean }>('/bookings', {
    method: 'POST',
    json: req,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
export const lookupBooking = (ref: string, lastName: string) =>
  api<{ booking: Booking }>(
    `/bookings/lookup?ref=${encodeURIComponent(ref)}&lastName=${encodeURIComponent(lastName)}`,
  ).then((r) => r.booking);
/** Ask the airline what it would refund. The booking comes back with `cancellation.refund` set. */
export const quoteCancel = (ref: string, lastName: string) =>
  api<{ booking: Booking }>(`/bookings/${encodeURIComponent(ref)}/cancel-quote`, {
    method: 'POST',
    json: { lastName },
  }).then((r) => r.booking);
export const confirmCancel = (ref: string, lastName: string) =>
  api<{ booking: Booking }>(`/bookings/${encodeURIComponent(ref)}/cancel`, {
    method: 'POST',
    json: { lastName },
  }).then((r) => r.booking);
/** New flights for one leg on another date, cheapest first. */
export const quoteChange = (ref: string, lastName: string, sliceId: string, date: string) =>
  api<{ options: ChangeOption[] }>(`/bookings/${encodeURIComponent(ref)}/change-quote`, {
    method: 'POST',
    json: { lastName, sliceId, date },
  }).then((r) => r.options);
export const confirmChange = (ref: string, lastName: string, changeOfferId: string, expectedChangeTotal: Money) =>
  api<{ booking: Booking }>(`/bookings/${encodeURIComponent(ref)}/change`, {
    method: 'POST',
    json: { lastName, changeOfferId, expectedChangeTotal },
  }).then((r) => r.booking);
