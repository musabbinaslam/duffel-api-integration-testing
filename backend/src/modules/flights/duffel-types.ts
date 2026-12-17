// The parts of Duffel's v2 objects this backend reads. Duffel sends more; anything not listed is ignored.

export interface DPlace {
  iata_code: string;
  name: string;
  city_name?: string | null;
  city?: { name?: string } | null;
  iata_country_code?: string;
  type?: string;
}
export interface DCarrier {
  iata_code?: string;
  name?: string;
  logo_symbol_url?: string | null;
  conditions_of_carriage_url?: string | null;
}
export interface DSegment {
  id: string;
  origin: DPlace;
  destination: DPlace;
  departing_at: string;
  arriving_at: string;
  duration?: string | null;
  marketing_carrier?: DCarrier;
  operating_carrier?: DCarrier;
  marketing_carrier_flight_number?: string;
  aircraft?: { name?: string } | null;
  passengers?: {
    passenger_id: string;
    cabin_class?: string;
    cabin_class_marketing_name?: string;
    baggages?: { type: 'checked' | 'carry_on'; quantity: number }[];
  }[];
}
export interface DSlice {
  id: string;
  origin: DPlace;
  destination: DPlace;
  duration?: string | null;
  fare_brand_name?: string | null;
  segments: DSegment[];
}
export interface DCondition {
  allowed: boolean;
  penalty_amount?: string | null;
  penalty_currency?: string | null;
}
export interface DConditions {
  change_before_departure?: DCondition | null;
  refund_before_departure?: DCondition | null;
}
export interface DService {
  id: string;
  type: string;
  total_amount: string;
  total_currency: string;
  maximum_quantity?: number;
  passenger_ids?: string[];
  segment_ids?: string[];
  metadata?: Record<string, unknown> | null;
}
export interface DOffer {
  id: string;
  live_mode: boolean;
  expires_at: string;
  total_amount: string;
  total_currency: string;
  owner: DCarrier;
  slices: DSlice[];
  passengers: { id: string; type?: string | null; age?: number | null }[];
  conditions?: DConditions;
  payment_requirements?: { requires_instant_payment?: boolean; payment_required_by?: string | null };
  passenger_identity_documents_required?: boolean;
  available_services?: DService[] | null;
}
export interface DOfferRequest {
  id: string;
  live_mode: boolean;
  offers?: DOffer[];
  passengers: { id: string; type?: string | null; age?: number | null }[];
}
export interface DOrder {
  id: string;
  live_mode: boolean;
  booking_reference: string;
  total_amount: string;
  total_currency: string;
  created_at: string;
  cancelled_at?: string | null;
  owner: DCarrier;
  slices: DSlice[];
  passengers: {
    id: string;
    type?: string;
    title?: string;
    given_name: string;
    family_name: string;
    born_on?: string;
  }[];
  documents?: { type: string; unique_identifier: string; passenger_ids?: string[] }[];
  services?: { id: string; type: string; quantity: number; total_amount: string; total_currency: string }[];
  conditions?: DConditions;
  payment_status?: { awaiting_payment?: boolean; payment_required_by?: string | null };
}
export interface DSeatElement {
  type: string;
  designator?: string;
  disclosures?: string[];
  available_services?: { id: string; passenger_id: string; total_amount: string; total_currency: string }[];
}
export interface DSeatMap {
  id: string;
  segment_id: string;
  slice_id: string;
  cabins: {
    cabin_class: string;
    deck: number;
    aisles: number;
    rows: { sections: { elements: DSeatElement[] }[] }[];
  }[];
}
export interface DCancellation {
  id: string;
  order_id: string;
  refund_amount?: string | null;
  refund_currency?: string | null;
  refund_to?: string;
  expires_at?: string | null;
  confirmed_at?: string | null;
}
export interface DChangeOffer {
  id: string;
  change_total_amount: string;
  change_total_currency: string;
  new_total_amount: string;
  new_total_currency: string;
  penalty_total_amount?: string | null;
  penalty_total_currency?: string | null;
  expires_at?: string | null;
  slices?: { add?: DSlice[]; remove?: DSlice[] };
}
export interface DChangeRequest {
  id: string;
  order_change_offers?: DChangeOffer[];
}
export interface DOrderChange {
  id: string;
  order_id: string;
  change_total_amount: string;
  change_total_currency: string;
  confirmed_at?: string | null;
}
