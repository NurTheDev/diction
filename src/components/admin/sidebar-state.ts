/**
 * Pure state helpers for the admin sidebar: one group open at a time so all five section
 * headers fit inside one screen height, and rail flyouts clamped inside the viewport.
 */

/** Opening `key` folds every other group; clicking an already-open group folds it too. */
export function nextGroupState(
  keys: readonly string[],
  current: Record<string, boolean>,
  key: string,
): Record<string, boolean> {
  const opening = current[key] !== false;
  return Object.fromEntries(keys.map((k) => [k, opening ? k !== key : true]));
}

/** Only the group holding the current route stays open after navigation. */
export function activeGroupState(
  keys: readonly string[],
  activeKey: string | undefined,
): Record<string, boolean> {
  return Object.fromEntries(keys.map((k) => [k, k !== activeKey]));
}

/** Vertical position for a rail flyout so its bottom never leaves the viewport. */
export function flyoutTop(triggerTop: number, viewportHeight: number): number {
  const maxH = Math.min(viewportHeight * 0.76, 560);
  return Math.max(
    8,
    Math.min(triggerTop, viewportHeight - Math.min(maxH, 320) - 8),
  );
}
