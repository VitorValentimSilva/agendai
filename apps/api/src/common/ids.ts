import { randomBytes, randomInt } from 'node:crypto';

// * No ambiguous characters (0/O, 1/I/L)
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Short, readable code for the customer, e.g. "K7Q-4MZ". */
export function generateAppointmentCode(): string {
  let raw = '';
  for (let i = 0; i < 6; i++) raw += ALPHABET[randomInt(ALPHABET.length)];
  return `${raw.slice(0, 3)}-${raw.slice(3)}`;
}

/** Secret token (192 bits) used in the "manage appointment" link. */
export function generateManageToken(): string {
  return randomBytes(24).toString('base64url');
}
