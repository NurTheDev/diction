import { randomInt } from 'node:crypto';

/**
 * Student portal credentials — pure rules, so password shape, fallback sign-in ids and duplicate-key
 * mapping are provable without a database.
 *
 * No shared default password ever exists: every call draws 12 characters from a CSPRNG over an
 * unambiguous alphabet (no 0/O, 1/l/I) so a parent can read the slip or hear it over the phone without
 * guessing a glyph. Upper, lower and digit classes are each guaranteed; three groups of four keep a
 * 14-character secret typeable while carrying ~69 bits of entropy behind the login rate limit.
 */
const UPPER = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const LOWER = 'abcdefghjkmnpqrstuvwxyz';
const DIGIT = '23456789';
const ALL = `${UPPER}${LOWER}${DIGIT}`;

export type RandomPick = (maxExclusive: number) => number;

export function generateTemporaryPassword(pick: RandomPick = randomInt): string {
  const chars = Array.from({ length: 12 }, () => ALL[pick(ALL.length)]);
  const slots = Array.from({ length: 12 }, (_, index) => index);
  for (let index = 0; index < 3; index += 1) {
    const swap = index + pick(12 - index);
    [slots[index], slots[swap]] = [slots[swap], slots[index]];
  }
  chars[slots[0]] = UPPER[pick(UPPER.length)];
  chars[slots[1]] = LOWER[pick(LOWER.length)];
  chars[slots[2]] = DIGIT[pick(DIGIT.length)];
  return [chars.slice(0, 4).join(''), chars.slice(4, 8).join(''), chars.slice(8, 12).join('')].join('-');
}

export type IdentifierKind = 'email' | 'phone' | 'studentId';

/**
 * Returned to the browser exactly once, in the server-action reply to the enrolment/provision write.
 * Never stored on a model, never written to an audit or activity row, and never re-readable afterwards.
 */
export type IssuedStudentCredentials = {
  kind: IdentifierKind;
  /** Ready-to-type sign-in name (email, phone, or the DC-XXXXXXXX code). */
  value: string;
  studentCode: string;
  temporaryPassword: string;
  /** True when the student's phone already belongs to another login, so it was left off `User.phone`. */
  phoneShared: boolean;
};

/**
 * What the operator hands to the family as the sign-in name: email first, then the student's own
 * phone when it could be stored on the account, and finally the student ID (stored as `loginId`).
 * A student with neither email nor phone still gets working credentials instead of a dead account.
 */
export function preferredIdentifier(input: {
  email?: string;
  studentPhone?: string;
  phoneUsable?: boolean;
  studentId: string;
}): { kind: IdentifierKind; value: string } {
  const email = (input.email || '').trim().toLowerCase();
  if (email) return { kind: 'email', value: email };
  const phone = (input.studentPhone || '').trim();
  if (phone && input.phoneUsable !== false) return { kind: 'phone', value: phone };
  return { kind: 'studentId', value: input.studentId.trim() };
}

/** What to hand to a teacher or a parent: the email when there is one, else the mobile number. */
export function loginSlip(login: { email?: string; phone?: string; loginId?: string }, temporaryPassword: string): IssuedStudentCredentials {
  const kind = login.email ? 'email' : login.phone ? 'phone' : 'studentId';
  return { kind, value: login.email || login.phone || login.loginId || '', studentCode: '', temporaryPassword, phoneShared: false };
}

/** The lowercase `User.loginId` stored for a centre student code (`DC-12345678` -> `dc-12345678`). */
export function studentLoginId(studentId: string): string {
  return studentId.trim().toLowerCase();
}

/**
 * Which form field a Mongo duplicate-key refusal is about, so an email collision names `email`
 * rather than collapsing into a generic "failed" toast after the transaction rolls back.
 */
export function duplicateAccountField(error: unknown): 'email' | 'studentPhone' | 'portalAccount' | null {
  const e = error as { code?: number; keyPattern?: Record<string, unknown>; message?: string } | null;
  if (!e || e.code !== 11000) return null;
  const keys = Object.keys(e.keyPattern || {});
  const haystack = keys.length ? keys.join(' ') : String(e.message || '');
  if (haystack.includes('email')) return 'email';
  if (haystack.includes('phone')) return 'studentPhone';
  return 'portalAccount';
}
