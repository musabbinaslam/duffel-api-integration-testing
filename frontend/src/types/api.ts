// Shapes the backend returns. Kept by hand in step with backend/src (public views only).
// Money is always integer minor units: { amount: 16675, currency: 'USD' } is USD 166.75.

export interface Money {
  amount: number;
  currency: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export interface Health {
  ok: boolean;
  duffel: { mode: 'test' | 'live'; reachable: boolean; error: string | null };
  store: { kind: 'memory' | 'file' | 'firestore'; ok: boolean; error: string | null };
  time: string;
}

export interface Place {
  code: string;
  name: string;
  city: string;
  country?: string;
  type?: string;
}

export interface Leg {
  sliceId: string;
  date: string;
  from: string;
  to: string;
  departTime: string;
  arriveTime: string;
  dayOffset: number;
  durationMins: number;
  stops: number;
  via: string[];
  flightNumber: string;
  operatedBy: string;
  fareBrand: string;
  cabin: string;
  baggage: { checked: number; carryOn: number };
  places: Place[];
}

export interface Condition {
  allowed: boolean;
  fee: number | null;
  currency: string | null;
}

export interface Offer {
  id: string;
  liveMode: boolean;
  expiresAt: string;
  airline: { code: string; name: string; logoUrl: string | null; conditionsUrl: string | null };
  legs: Leg[];
  stops: number;
  checkedBags: number;
  price: Money;
  passengers: { id: string; type: 'adult' | 'child'; age: number | null }[];
  conditions: { change: Condition | null; refund: Condition | null };
  holdAllowed: boolean;
  passportRequired: boolean;
}

export interface SearchRequest {
  slices: { from: string; to: string; date: string }[];
  adults: number;
  childAges: number[];
  cabin: 'economy' | 'premium_economy' | 'business' | 'first';
}

export interface SearchResponse {
  offerRequestId: string;
  liveMode: boolean;
  offers: Offer[];
}

export interface PublicSettings {
  paymentMethods: Record<'card' | 'jazzcash' | 'easypaisa' | 'bank', boolean>;
  duffelMode: 'test' | 'live';
}
