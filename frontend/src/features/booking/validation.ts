// Checks run in the browser before anything is sent, so the customer sees mistakes next to the field. The server checks
// everything again; these mirror its rules (backend/src/modules/bookings/schema.ts) and Duffel's.

import type { Offer, PassengerInput } from '../../types/api';

export type FieldErrors = Partial<Record<string, string>>;

const NAME = /^[A-Za-z][A-Za-z' -]*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164 = /^\+[1-9]\d{7,14}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Whole years between a date of birth and a day, both YYYY-MM-DD. */
export function ageOn(bornOn: string, day: string): number {
  const [by, bm, bd] = bornOn.split('-').map(Number) as [number, number, number];
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/**
 * The day Duffel measures a passenger's age on: the departure of the last flight in the trip. A child searched as
 * "8" must still be 8 on that day, or the airline refuses the booking (born_on_does_not_match).
 */
export const ageDay = (offer: Pick<Offer, 'legs'>): string => offer.legs[offer.legs.length - 1]?.date ?? '';

function checkName(v: string): string | undefined {
  const t = v.trim();
  if (!t) return 'Required';
  if (t.length > 40) return 'At most 40 letters';
  if (!NAME.test(t)) return 'Use English letters as on the passport';
  return undefined;
}

export function validatePassenger(
  p: PassengerInput,
  searched: { type: 'adult' | 'child'; age: number | null },
  opts: { ageDay: string; today: string; passportRequired: boolean },
): FieldErrors {
  const e: FieldErrors = {};
  const first = checkName(p.firstName);
  const last = checkName(p.lastName);
  if (first) e.firstName = first;
  if (last) e.lastName = last;

  if (!ISO_DATE.test(p.bornOn)) e.bornOn = 'Enter the date of birth';
  else if (p.bornOn > opts.today) e.bornOn = 'Date of birth cannot be in the future';
  else if (opts.ageDay) {
    const age = ageOn(p.bornOn, opts.ageDay);
    if (searched.type === 'adult' && age < 18) e.bornOn = 'An adult must be 18 or older on the day of travel';
    else if (searched.type === 'child' && searched.age != null && age !== searched.age)
      e.bornOn = `You searched for a child aged ${searched.age}. This date of birth makes them ${age} on the day of travel. Search again with the right age.`;
  }

  if (opts.passportRequired) {
    const pp = p.passport;
    if (!pp?.number || !/^[A-Z0-9]{5,20}$/i.test(pp.number.trim())) e.passportNumber = '5 to 20 letters and digits';
    if (!pp?.country || !/^[A-Z]{2}$/.test(pp.country)) e.passportCountry = 'Choose the issuing country';
    if (!pp?.expiresOn || !ISO_DATE.test(pp.expiresOn)) e.passportExpiresOn = 'Enter the expiry date';
    else if (opts.ageDay && pp.expiresOn < opts.ageDay) e.passportExpiresOn = 'The passport expires before the trip';
  }
  return e;
}

/**
 * Turn what people type into E.164, which Duffel requires. A Pakistani mobile written the local way
 * ("0300 1234567") becomes +923001234567; "00" in front becomes "+".
 */
export function normalisePhone(input: string): string {
  let s = input.trim().replace(/[\s\-().]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (/^03\d{9}$/.test(s)) s = `+92${s.slice(1)}`;
  return s;
}

export function validateContact(c: { email: string; phone: string }): FieldErrors {
  const e: FieldErrors = {};
  if (!EMAIL.test(c.email.trim())) e.email = 'Enter a valid email address';
  if (!c.phone.trim()) e.phone = 'Enter a mobile number';
  else if (!E164.test(normalisePhone(c.phone))) e.phone = 'Use international format, e.g. +923001234567';
  return e;
}

export const hasErrors = (e: FieldErrors) => Object.values(e).some(Boolean);
