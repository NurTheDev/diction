/**
 * Portal-login creation rules, kept pure so the mapping from a database refusal to a sentence the
 * operator can act on is provable without a database.
 *
 * The create form used to treat every E11000 as "this email already belongs to an account". A Mongo
 * duplicate-key code is also what an index BUILD refuses with when a collection already holds two
 * rows of the same value, so a duplicate `User.phone` or a duplicate `Student.user` told the operator
 * their brand-new email was taken. Two things follow:
 *   · an index build is never a field collision, and
 *   · a real email collision names the record it collided with, including a binned one, because the
 *     Recycle Bin hides that record from every list the operator can see.
 */

export type AccountHolder = {
  name: string;
  role: string;
  /** The stored email, so the form can open the record that holds it. */
  email: string;
  binned: boolean;
};

/** A database refusal raised while building an index, not while writing the one record we asked for. */
export function isIndexBuildFailure(error: unknown): boolean {
  return error instanceof Error && /^Index build failed/i.test(error.message);
}

/**
 * The index field a duplicate-key refusal names (`email`, `phone`, `user`, …), or null when the
 * error is not a duplicate-key refusal at all.
 */
export function duplicateKeyField(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  if (isIndexBuildFailure(error)) return null;
  const err = error as {
    code?: number;
    keyPattern?: Record<string, unknown>;
    cause?: { code?: number; keyPattern?: Record<string, unknown> };
  };
  if (err.code !== 11000 && err.cause?.code !== 11000) return null;
  const pattern = err.keyPattern ?? err.cause?.keyPattern;
  const field = pattern && Object.keys(pattern).find((key) => pattern[key]);
  return field || null;
}

/** Name, role, email and recycle state of the account an email collided with; null when nothing was found. */
export function accountHolder(
  doc:
    | {
        name?: unknown;
        role?: unknown;
        email?: unknown;
        deletedAt?: unknown;
      }
    | null
    | undefined,
): AccountHolder | null {
  if (!doc) return null;
  const name = typeof doc.name === "string" ? doc.name.trim() : "";
  const role = typeof doc.role === "string" ? doc.role : "";
  const email = typeof doc.email === "string" ? doc.email.trim() : "";
  if (!name || !role || !email) return null;
  return {
    name: name.slice(0, 120),
    role,
    email: email.slice(0, 254),
    binned: doc.deletedAt instanceof Date,
  };
}

/** The three roles the portal-login screen creates; every other role is a staff account. */
export function isPortalRole(
  role: string,
): role is "student" | "teacher" | "parent" {
  return role === "student" || role === "teacher" || role === "parent";
}

/** Which sentence the form shows for the first wrong field of a new login. */
export function loginFieldError(issues: { path: PropertyKey[] }[]): string {
  const field = String(issues[0]?.path[0] || "");
  return { name: "errName", email: "errEmail", phone: "errPhone" }[field] || "error";
}
