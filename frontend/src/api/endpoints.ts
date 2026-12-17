import type { Health, Offer, Place, PublicSettings, SearchRequest, SearchResponse } from '../types/api';
import { api } from './client';

export const getHealth = () => api<Health>('/health');
export const getPublicSettings = () => api<PublicSettings>('/settings/public');
export const suggestPlaces = (q: string) =>
  api<{ data: Place[] }>(`/places?q=${encodeURIComponent(q)}`).then((r) => r.data);
export const searchFlights = (req: SearchRequest) =>
  api<SearchResponse>('/flights/search', { method: 'POST', json: req });
export const getOffer = (id: string) => api<{ offer: Offer }>(`/flights/offers/${id}`).then((r) => r.offer);
