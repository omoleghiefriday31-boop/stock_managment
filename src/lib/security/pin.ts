import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const DEFAULT_STAFF_PIN = '1234';

const ASSIGNED_PINS_BY_ID: Record<string, string> = {
  'staff-admin-1': '2288', // FRIDAY
  'staff-mgr-1': '2211',   // Favour
  'staff-off-1': '2266',   // LOVE
  'staff-mgmt-1': '2244',  // Mr Paul
};

const ASSIGNED_PINS_BY_EMAIL: Record<string, string> = {
  'omoleghiefriday31@gmail.com': '2288',
  'ifeoluwamichael448@gmail.com': '2211',
  'loveolaoye2@gmail.com': '2266',
  'mr.paul@xtremecardz.internal': '2244',
};

const ASSIGNED_PINS_BY_NAME: Record<string, string> = {
  friday: '2288',
  favour: '2211',
  love: '2266',
  'mr paul': '2244',
};

export function resolveDefaultStaffPin(staff?: {
  id?: string | null;
  email?: string | null;
  fullName?: string | null;
}): string {
  if (!staff) return DEFAULT_STAFF_PIN;
  if (staff.id && ASSIGNED_PINS_BY_ID[staff.id]) {
    return ASSIGNED_PINS_BY_ID[staff.id];
  }
  const email = staff.email?.trim().toLowerCase();
  if (email && ASSIGNED_PINS_BY_EMAIL[email]) {
    return ASSIGNED_PINS_BY_EMAIL[email];
  }
  const name = staff.fullName?.trim().toLowerCase();
  if (name && ASSIGNED_PINS_BY_NAME[name]) {
    return ASSIGNED_PINS_BY_NAME[name];
  }
  return DEFAULT_STAFF_PIN;
}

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
  storedHash?: string | null,
  fallbackPin: string = DEFAULT_STAFF_PIN
): boolean {
  if (!isValidFourDigitPin(candidatePin)) {
    return false;
  }

  if (!storedHash || storedHash.trim().length === 0) {
    return safeCompareStrings(candidatePin, fallbackPin);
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

export function hasCustomStaffPin(
  storedHash?: string | null,
  fallbackPin: string = DEFAULT_STAFF_PIN
): boolean {
  if (!storedHash || storedHash.trim().length === 0) {
    return false;
  }
  return !verifyStaffPin(fallbackPin, storedHash, fallbackPin);
}
