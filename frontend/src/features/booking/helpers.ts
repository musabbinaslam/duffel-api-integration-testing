import type { Money, Offer, PassengerInput } from '../../types/api';

/** A chosen seat, keyed in state by `${passengerId}:${segmentId}`: one seat per passenger on each flight. */
export interface SeatChoice {
  serviceId: string;
  designator: string;
  price: Money;
}
export type SeatChoices = Record<string, SeatChoice>;
/** Bag service id -> quantity. */
export type BagChoices = Record<string, number>;

export const seatSlot = (passengerId: string, segmentId: string) => `${passengerId}:${segmentId}`;

/** "Adult 1", "Adult 2", "Child, 8" in the order of the offer. */
export function passengerLabels(offer: Pick<Offer, 'passengers'>): Record<string, string> {
  let adults = 0;
  const out: Record<string, string> = {};
  for (const p of offer.passengers)
    out[p.id] = p.type === 'adult' ? `Adult ${++adults}` : `Child${p.age != null ? `, ${p.age}` : ''}`;
  return out;
}

/** The passenger's name once typed, otherwise their label. */
export const displayName = (p: PassengerInput | undefined, fallback: string) =>
  p && (p.firstName.trim() || p.lastName.trim()) ? `${p.firstName.trim()} ${p.lastName.trim()}`.trim() : fallback;

/** Segment id -> "LHE → DXB · ZZ 123", for seat tabs and bag rows. */
export function segmentLabels(offer: Pick<Offer, 'legs'>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of offer.legs)
    for (const s of l.segments ?? []) out[s.id] = `${s.from} → ${s.to}${s.flightNumber ? ` · ${s.flightNumber}` : ''}`;
  return out;
}

/** Sum for the running estimate only. The total the customer agrees to comes from the server (POST /bookings/quote). */
export function sumMoney(currency: string, items: Money[]): Money {
  return { amount: items.reduce((n, m) => n + (m.currency === currency ? m.amount : 0), 0), currency };
}

export function chosenServices(seats: SeatChoices, bags: BagChoices) {
  return [
    ...Object.entries(bags)
      .filter(([, q]) => q > 0)
      .map(([id, quantity]) => ({ id, quantity })),
    ...Object.values(seats).map((s) => ({ id: s.serviceId, quantity: 1 })),
  ];
}

export const blankPassenger = (id: string): PassengerInput => ({
  id,
  title: 'mr',
  firstName: '',
  lastName: '',
  gender: 'm',
  bornOn: '',
});

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A new key for one booking attempt. Retries of that attempt reuse it, so the server can never book twice. */
export const newIdempotencyKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `web-${crypto.randomUUID()}`
    : `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export const PAYMENT_LABELS = {
  card: 'Debit or credit card',
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  bank: 'Bank transfer',
} as const;

/** Where the booking page leaves the new booking for the e-ticket page, for this browser tab only. */
export const ticketStorageKey = (ref: string) => `parwaz:booking:${ref}`;
