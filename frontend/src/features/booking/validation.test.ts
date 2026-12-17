import { describe, expect, it } from 'vitest';
import type { PassengerInput } from '../../types/api';
import { ageOn, normalisePhone, validateContact, validatePassenger } from './validation';

const pax = (over: Partial<PassengerInput> = {}): PassengerInput => ({
  id: 'pas_1',
  title: 'mr',
  firstName: 'Ali',
  lastName: 'Khan',
  gender: 'm',
  bornOn: '1990-05-20',
  ...over,
});
const opts = { ageDay: '2030-01-10', today: '2029-12-01', passportRequired: false };

describe('ageOn', () => {
  it('counts whole years, turning a year older on the birthday', () => {
    expect(ageOn('2020-01-10', '2030-01-09')).toBe(9);
    expect(ageOn('2020-01-10', '2030-01-10')).toBe(10);
  });
});

describe('validatePassenger', () => {
  it('accepts a correct adult', () => {
    expect(validatePassenger(pax(), { type: 'adult', age: null }, opts)).toEqual({});
  });

  it('needs English letters in names', () => {
    const e = validatePassenger(pax({ firstName: 'علی', lastName: ' ' }), { type: 'adult', age: null }, opts);
    expect(e.firstName).toMatch(/English letters/);
    expect(e.lastName).toBe('Required');
  });

  it('checks a child is the age given at search on the day of travel', () => {
    const child = { type: 'child' as const, age: 8 };
    expect(validatePassenger(pax({ bornOn: '2021-06-01' }), child, opts)).toEqual({});
    expect(validatePassenger(pax({ bornOn: '2020-06-01' }), child, opts).bornOn).toMatch(/aged 8.*makes them 9/);
  });

  it('refuses an adult under 18 and a birth date in the future', () => {
    expect(validatePassenger(pax({ bornOn: '2015-01-01' }), { type: 'adult', age: null }, opts).bornOn).toMatch(/18/);
    expect(validatePassenger(pax({ bornOn: '2029-12-02' }), { type: 'adult', age: null }, opts).bornOn).toMatch(
      /future/,
    );
  });

  it('asks for a passport valid for the trip when the airline needs one', () => {
    const o = { ...opts, passportRequired: true };
    const missing = validatePassenger(pax(), { type: 'adult', age: null }, o);
    expect(Object.keys(missing).sort()).toEqual(['passportCountry', 'passportExpiresOn', 'passportNumber']);
    const expired = validatePassenger(
      pax({ passport: { number: 'AB1234567', country: 'PK', expiresOn: '2029-12-31' } }),
      { type: 'adult', age: null },
      o,
    );
    expect(expired).toEqual({ passportExpiresOn: 'The passport expires before the trip' });
  });
});

describe('contact', () => {
  it('turns a local Pakistani mobile into E.164', () => {
    expect(normalisePhone('0300 123-4567')).toBe('+923001234567');
    expect(normalisePhone('0092 300 1234567')).toBe('+923001234567');
    expect(normalisePhone('+44 20 7946 0958')).toBe('+442079460958');
  });

  it('checks email and phone', () => {
    expect(validateContact({ email: 'ali@example.com', phone: '03001234567' })).toEqual({});
    expect(validateContact({ email: 'ali@', phone: '12345' })).toEqual({
      email: 'Enter a valid email address',
      phone: 'Use international format, e.g. +923001234567',
    });
  });
});
