import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const DEFAULT_STAFF_PIN = '1234';

const PIN_PATTERN = /^\d{4}$/;
const PIN_HASH_PREFIX = 'v1';

export function isValidFourDigitPin(pin: unknown): pin is string {
  return typeof pin === 'string' && PIN_PATTERN.test(pin);
}

export function hashStaffPin(pin: string): string {
  if (!isValidFourDigitPin(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(pin, salt, 32).toString('hex');
  return `${PIN_HASH_PREFIX}:${salt}:${derived}`;
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyStaffPin(
  candidatePin: unknown,
  storedHash?: string | null
): boolean {
  if (!isValidFourDigitPin(candidatePin)) {
    return false;
  }

  if (!storedHash || storedHash.trim().length === 0) {
    return safeCompareStrings(candidatePin, DEFAULT_STAFF_PIN);
  }

  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== PIN_HASH_PREFIX) {
    return safeCompareStrings(candidatePin, storedHash);
  }

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }

  const derived = scryptSync(candidatePin, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(derived, expected);
}

export function hasCustomStaffPin(storedHash?: string | null): boolean {
  if (!storedHash || storedHash.trim().length === 0) {
    return false;
  }
  return !verifyStaffPin(DEFAULT_STAFF_PIN, storedHash);
}
