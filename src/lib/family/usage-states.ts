/** none: no login yet. never: has one, never came in. noPush: comes in, but no phone of theirs gets the free notifications. */
export const USAGE_STATES = ['none', 'never', 'noPush', 'using'] as const;
export type UsageState = (typeof USAGE_STATES)[number];
