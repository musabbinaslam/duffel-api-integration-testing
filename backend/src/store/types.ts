// The records the backend keeps. Money fields are integer minor units in `money.currency` unless named *Pkr.

/** ticketed: paid and ticket numbers issued. confirmed: paid, tickets not issued yet. on_hold: seats held, not paid. */
export type BookingStatus = 'ticketed' | 'confirmed' | 'on_hold' | 'cancelled';
export type PaymentMethod = 'card' | 'jazzcash' | 'easypaisa' | 'bank';
export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first';

export interface Place {
  code: string;
  name: string;
  city: string;
  country?: string;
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
  segments: Segment[];
  places: Place[];
}

export interface Condition {
  allowed: boolean;
  fee: number | null; // minor units
  currency: string | null;
}
export interface Conditions {
  change: Condition | null;
  refund: Condition | null;
}

export interface BookingPassenger {
  duffelId: string;
  type: 'adult' | 'child';
  title: string;
  firstName: string;
  lastName: string;
  gender: 'm' | 'f';
  bornOn: string;
}

export interface BookingEvent {
  at: string;
  text: string;
}

export interface Booking {
  ref: string;
  type: 'flight';
  status: BookingStatus;
  channel: 'web' | 'agent';
  agentId: string | null;
  createdAt: string;
  updatedAt: string;
  customer: { title: string; firstName: string; lastName: string; email: string; phone: string };
  lastNameKey: string;
  passengers: BookingPassenger[];
  trip: {
    kind: 'one_way' | 'return' | 'multi_city';
    cabin: string;
    origin: string;
    destination: string;
    departureDate: string;
  };
  airline: { code: string; name: string; logoUrl: string | null };
  legs: Leg[];
  conditions: Conditions;
  duffel: {
    orderId: string;
    offerId: string;
    bookingReference: string;
    liveMode: boolean;
    ticketNumbers: string[];
    paymentRequiredBy: string | null;
  };
  money: {
    currency: string;
    supplier: number; // what the airline charges for the fare
    markup: number; // what the agency adds on the fare
    extras: number; // seats and bags, at cost
    changes: number; // paid for date changes since booking
    total: number; // what the customer pays: supplier + markup + extras + changes
    pkrRate: number; // PKR per 1 unit of `currency`, frozen at booking time
  };
  payment: { method: PaymentMethod; status: 'paid' | 'pending'; paidAt: string | null };
  extras: { seats: string[]; bags: number };
  cancellation: null | {
    quoteId: string;
    currency: string;
    quoteExpiresAt: string | null;
    airlineRefund: number;
    customerRefund: number;
    confirmedAt: string | null;
  };
  pendingChange: null | { requestId: string; offerIds: string[]; expiresAt: string | null };
  events: BookingEvent[];
}

export interface PricingSettings {
  flightMarkupPct: number;
  airlineRules: { code: string; pct: number; enabled: boolean }[];
  /** PKR per 1 unit of each currency, used for wallets and reports. */
  fxToPkr: Record<string, number>;
}
export interface PaymentSettings {
  methods: Record<PaymentMethod, boolean>;
}

export const DEFAULT_PRICING: PricingSettings = {
  flightMarkupPct: 5,
  airlineRules: [],
  fxToPkr: { USD: 280, GBP: 355, EUR: 305, PKR: 1 },
};
export const DEFAULT_PAYMENTS: PaymentSettings = {
  methods: { card: true, jazzcash: true, easypaisa: true, bank: true },
};

export interface IdempotencyRecord {
  key: string;
  fingerprint: string;
  state: 'in_progress' | 'done';
  bookingRef: string | null;
  duffelOrderId: string | null;
  createdAt: string;
}

export interface ListOptions {
  status?: BookingStatus;
  limit: number;
  /** createdAt of the last item of the previous page */
  before?: string;
}

export interface Store {
  readonly kind: 'memory' | 'file' | 'firestore';
  ping(): Promise<void>;
  bookings: {
    /** Returns false if the reference is already taken. */
    create(b: Booking): Promise<boolean>;
    get(ref: string): Promise<Booking | null>;
    findByPnr(pnr: string): Promise<Booking | null>;
    /** Read-modify-write in one transaction. */
    update(ref: string, fn: (b: Booking) => Booking): Promise<Booking>;
    list(opts: ListOptions): Promise<Booking[]>;
  };
  settings: {
    get<T extends object>(id: string, fallback: T): Promise<T>;
    put<T extends object>(id: string, value: T): Promise<void>;
  };
  idempotency: {
    /** Claims the key. Returns null if this call claimed it, or the existing record if someone already did. */
    claim(key: string, fingerprint: string): Promise<IdempotencyRecord | null>;
    update(key: string, patch: Partial<IdempotencyRecord>): Promise<void>;
    release(key: string): Promise<void>;
  };
}
