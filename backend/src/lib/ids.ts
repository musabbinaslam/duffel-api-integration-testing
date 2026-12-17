import { randomInt } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, easy to read over the phone

/** Portal booking reference, e.g. PW7KQ3. */
export function newBookingRef(prefix = 'PW', length = 4): string {
  let s = prefix;
  for (let i = 0; i < length; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}
