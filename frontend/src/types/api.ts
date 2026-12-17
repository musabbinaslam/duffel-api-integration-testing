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
  segments?: Segment[];
  places: Place[];
}

export interface Segment {
  id: string;
  from: string;
  to: string;
  departingAt: string;
  arrivingAt: string;
  flightNumber: string;
  durationMins: number;
  aircraft: string;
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
  /** Extras, sent by GET /flights/offers/:id only. Sold at cost. */
  services?: OfferService[];
}

export interface OfferService {
  id: string;
  type: string; // 'baggage' is the one the portal sells for now
  price: Money;
  maxQuantity: number;
  passengerIds: string[];
  segmentIds: string[];
  meta: { type?: string; maximum_weight_kg?: number | null; [k: string]: unknown };
}

export interface SeatElement {
  type: string; // seat, empty, exit_row, lavatory, galley, bassinet, ...
  designator: string | null;
  disclosures: string[];
  options: { serviceId: string; passengerId: string; price: Money }[];
}

export interface SeatMap {
  segmentId: string;
  sliceId: string;
  /** rows[row][section][element] */
  cabins: { cabinClass: string; deck: number; aisles: number; rows: SeatElement[][][] }[];
}

export type PaymentMethod = 'card' | 'jazzcash' | 'easypaisa' | 'bank';
export type Title = 'mr' | 'ms' | 'mrs' | 'miss' | 'dr';

export interface PassengerInput {
  id: string;
  title: Title;
  firstName: string;
  lastName: string;
  gender: 'm' | 'f';
  bornOn: string;
  passport?: { number: string; country: string; expiresOn: string };
}

export interface QuoteRequest {
  offerId: string;
  services: { id: string; quantity: number }[];
  paymentMethod: PaymentMethod;
}

export interface Quote {
  fare: Money;
  seats: Money;
  bags: Money;
  extras: Money;
  total: Money;
  seatNumbers: string[];
  bagCount: number;
}

export interface CreateBookingRequest extends QuoteRequest {
  passengers: PassengerInput[];
  contact: { email: string; phone: string };
  expectedTotal: Money;
}

export type BookingStatus = 'ticketed' | 'confirmed' | 'on_hold' | 'cancelled';

export interface Booking {
  ref: string;
  status: BookingStatus;
  createdAt: string;
  pnr: string;
  ticketNumbers: string[];
  paymentRequiredBy: string | null;
  testMode: boolean;
  airline: { code: string; name: string; logoUrl: string | null };
  trip: {
    kind: 'one_way' | 'return' | 'multi_city';
    cabin: string;
    origin: string;
    destination: string;
    departureDate: string;
  };
  legs: Leg[];
  passengers: {
    type: 'adult' | 'child';
    title: string;
    firstName: string;
    lastName: string;
    gender: 'm' | 'f';
    bornOn: string;
  }[];
  contact: { email: string; phone: string };
  conditions: { change: Condition | null; refund: Condition | null };
  total: Money;
  extras: { seats: string[]; bags: number; price: Money };
  payment: { method: PaymentMethod; status: 'paid' | 'pending'; paidAt: string | null };
  cancellation: { refund: Money; expiresAt: string | null; confirmedAt: string | null } | null;
  events: { at: string; text: string }[];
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
  paymentMethods: Record<PaymentMethod, boolean>;
  duffelMode: 'test' | 'live';
}

/** A new flight the airline offers in place of one leg of a booking. The price is what the airline charges. */
export interface ChangeOption {
  id: string;
  /** Extra to pay for the change, fees included. Zero or less means nothing more to pay. */
  price: Money;
  penalty: Money | null;
  expiresAt: string | null;
  legs: Leg[];
}
