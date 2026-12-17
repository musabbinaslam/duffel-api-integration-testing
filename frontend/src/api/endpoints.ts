import type {
  Booking,
  CreateBookingRequest,
  Health,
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
