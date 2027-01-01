/** What every copy of the database leaves out, shared by the weekly cloud copy and the one a person downloads. */
/** Counters, sign-in traces and the backup jobs' own notes: nothing anybody would want back. */
export const SKIP = new Set(['ratelimits', 'pageviews', 'loginevents', 'pushledgers', 'jobruns', 'cloudruns', 'cloudlinks']);
/** Files with a copy of their own (`file`): their bytes are not sent again every week. */
export const FILE_COLLECTIONS = ['learningmaterials', 'publicsheets', 'mediafiles'] as const;
/** A copy that leaves on somebody's laptop carries no way to sign in: no password hash, no second-step secret. */
export function stripSecrets<T extends Record<string, unknown>>(collection: string, row: T): T {
  if (collection === 'users') for (const key of ['passwordHash', 'resetTokenHash', 'resetExpiresAt', 'twoFactor']) delete row[key];
  if (collection === 'cloudfiles') delete row.key;
  if (collection === 'routinesheets') delete row.tokenHash;
  if (collection === 'teacherpaysettings') delete row.devices;
  return row;
}
