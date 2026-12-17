import { type Money, parseMoney } from '../../lib/money.js';
import type { Condition, Conditions, Leg, Place } from '../../store/types.js';
import type {
  DChangeOffer,
  DCondition,
  DConditions,
  DOffer,
  DOrder,
  DPlace,
  DSeatMap,
  DService,
  DSlice,
} from './duffel-types.js';

const isoMins = (s?: string | null): number => {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(s ?? '');
  return m ? Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
};
const hm = (dt: string) => dt.slice(11, 16);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);

export const mapPlace = (p: DPlace): Place => ({
  code: p.iata_code,
  name: p.name,
  city: p.city_name ?? p.city?.name ?? p.name,
  ...(p.iata_country_code ? { country: p.iata_country_code } : {}),
});

export function mapSlice(sl: DSlice): Leg {
  const segs = sl.segments;
  const first = segs[0];
  const last = segs[segs.length - 1];
  if (!first || !last) throw new Error(`Slice ${sl.id} has no segments`);
  const mc = first.marketing_carrier ?? {};
  const oc = first.operating_carrier ?? {};
  const pax = first.passengers?.[0];
  const baggage = { checked: 0, carryOn: 0 };
  for (const b of pax?.baggages ?? []) {
    if (b.type === 'checked') baggage.checked += b.quantity;
    else baggage.carryOn += b.quantity;
  }
  const durationMins =
    isoMins(sl.duration) ||
    Math.round((Date.parse(`${last.arriving_at}Z`) - Date.parse(`${first.departing_at}Z`)) / 6e4);
  return {
    sliceId: sl.id,
    date: first.departing_at.slice(0, 10),
    from: sl.origin.iata_code,
    to: sl.destination.iata_code,
    departTime: hm(first.departing_at),
    arriveTime: hm(last.arriving_at),
    dayOffset: dayDiff(first.departing_at, last.arriving_at),
    durationMins,
    stops: segs.length - 1,
    via: segs.slice(0, -1).map((s) => s.destination.iata_code),
    flightNumber: `${mc.iata_code ?? ''} ${first.marketing_carrier_flight_number ?? ''}`.trim(),
    operatedBy: oc.name && oc.iata_code !== mc.iata_code ? oc.name : '',
    fareBrand: sl.fare_brand_name ?? '',
    cabin: pax?.cabin_class_marketing_name ?? pax?.cabin_class ?? '',
    baggage,
    segments: segs.map((s) => ({
      id: s.id,
      from: s.origin.iata_code,
      to: s.destination.iata_code,
      departingAt: s.departing_at,
      arrivingAt: s.arriving_at,
      flightNumber: `${s.marketing_carrier?.iata_code ?? ''} ${s.marketing_carrier_flight_number ?? ''}`.trim(),
      durationMins: isoMins(s.duration),
      aircraft: s.aircraft?.name ?? '',
    })),
    places: [mapPlace(sl.origin), mapPlace(sl.destination), ...segs.slice(0, -1).map((s) => mapPlace(s.destination))],
  };
}

const mapCondition = (c?: DCondition | null): Condition | null => {
  if (!c) return null;
  const cur = c.penalty_currency ?? null;
  return {
    allowed: Boolean(c.allowed),
    fee: c.penalty_amount != null && cur ? parseMoney(c.penalty_amount, cur).amount : null,
    currency: cur,
  };
};
export const mapConditions = (c?: DConditions): Conditions => ({
  change: mapCondition(c?.change_before_departure),
  refund: mapCondition(c?.refund_before_departure),
});

export interface OfferService {
  id: string;
  type: string;
  cost: Money;
  maxQuantity: number;
  passengerIds: string[];
  segmentIds: string[];
  meta: Record<string, unknown>;
}
const mapService = (s: DService): OfferService => ({
  id: s.id,
  type: s.type,
  cost: parseMoney(s.total_amount, s.total_currency),
  maxQuantity: s.maximum_quantity ?? 1,
  passengerIds: s.passenger_ids ?? [],
  segmentIds: s.segment_ids ?? [],
  meta: s.metadata ?? {},
});

/** An offer as the backend sees it, with the supplier cost. Never sent to the browser as is: see pricing.publicOffer. */
export interface Offer {
  id: string;
  liveMode: boolean;
  expiresAt: string;
  airline: { code: string; name: string; logoUrl: string | null; conditionsUrl: string | null };
  legs: Leg[];
  stops: number;
  checkedBags: number;
  supplierTotal: Money;
  passengers: { id: string; type: 'adult' | 'child'; age: number | null }[];
  conditions: Conditions;
  holdAllowed: boolean;
  passportRequired: boolean;
  services: OfferService[];
}

export function mapOffer(o: DOffer): Offer {
  const legs = o.slices.map(mapSlice);
  return {
    id: o.id,
    liveMode: o.live_mode,
    expiresAt: o.expires_at,
    airline: {
      code: o.owner.iata_code ?? '',
      name: o.owner.name ?? '',
      logoUrl: o.owner.logo_symbol_url ?? null,
      conditionsUrl: o.owner.conditions_of_carriage_url ?? null,
    },
    legs,
    stops: Math.max(0, ...legs.map((l) => l.stops)),
    checkedBags: legs.length ? Math.min(...legs.map((l) => l.baggage.checked)) : 0,
    supplierTotal: parseMoney(o.total_amount, o.total_currency),
    passengers: o.passengers.map((p) => ({
      id: p.id,
      type: p.type === 'adult' || p.age == null ? 'adult' : 'child',
      age: p.age ?? null,
    })),
    conditions: mapConditions(o.conditions),
    holdAllowed: !o.payment_requirements?.requires_instant_payment,
    passportRequired: Boolean(o.passenger_identity_documents_required),
    services: (o.available_services ?? []).map(mapService),
  };
}

export interface SeatOption {
  serviceId: string;
  passengerId: string;
  cost: Money;
}
export interface SeatMap {
  segmentId: string;
  sliceId: string;
  cabins: {
    cabinClass: string;
    deck: number;
    aisles: number;
    rows: { type: string; designator: string | null; disclosures: string[]; options: SeatOption[] }[][][];
  }[];
}
export const mapSeatMaps = (maps: DSeatMap[]): SeatMap[] =>
  maps.map((m) => ({
    segmentId: m.segment_id,
    sliceId: m.slice_id,
    cabins: m.cabins.map((c) => ({
      cabinClass: c.cabin_class,
      deck: c.deck,
      aisles: c.aisles,
      rows: c.rows.map((r) =>
        r.sections.map((sec) =>
          sec.elements.map((e) => ({
            type: e.type,
            designator: e.designator ?? null,
            disclosures: e.disclosures ?? [],
            options: (e.available_services ?? []).map((s) => ({
              serviceId: s.id,
              passengerId: s.passenger_id,
              cost: parseMoney(s.total_amount, s.total_currency),
            })),
          })),
        ),
      ),
    })),
  }));

/** Every seat service in the maps, by service id, with the seat it is for. */
export function seatIndex(maps: SeatMap[]): Map<string, SeatOption & { designator: string; segmentId: string }> {
  const idx = new Map<string, SeatOption & { designator: string; segmentId: string }>();
  for (const m of maps)
    for (const c of m.cabins)
      for (const row of c.rows)
        for (const sec of row)
          for (const el of sec)
            for (const o of el.options)
              idx.set(o.serviceId, { ...o, designator: el.designator ?? '', segmentId: m.segmentId });
  return idx;
}

export function orderStatus(o: DOrder): 'ticketed' | 'confirmed' | 'on_hold' | 'cancelled' {
  if (o.cancelled_at) return 'cancelled';
  if (o.documents?.length) return 'ticketed';
  if (o.payment_status?.awaiting_payment) return 'on_hold';
  return 'confirmed';
}
export const ticketNumbers = (o: DOrder) =>
  (o.documents ?? []).filter((d) => d.type === 'electronic_ticket').map((d) => d.unique_identifier);

export interface ChangeOption {
  id: string;
  changeTotal: Money;
  newTotal: Money;
  penalty: Money | null;
  expiresAt: string | null;
  legs: Leg[];
}
export const mapChangeOffer = (o: DChangeOffer): ChangeOption => ({
  id: o.id,
  changeTotal: parseMoney(o.change_total_amount, o.change_total_currency),
  newTotal: parseMoney(o.new_total_amount, o.new_total_currency),
  penalty:
    o.penalty_total_amount != null && o.penalty_total_currency
      ? parseMoney(o.penalty_total_amount, o.penalty_total_currency)
      : null,
  expiresAt: o.expires_at ?? null,
  legs: (o.slices?.add ?? []).map(mapSlice),
});
