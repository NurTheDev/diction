/** A notice nobody touched for this many days is probably over: the site asks the owner to remove it. */
export const OLD_NOTICE_DAYS = 60;
const DAY = 86_400_000;
/** Published notices last saved, or last marked "still needed", more than OLD_NOTICE_DAYS ago. */
export const oldNoticeFilter = (now = new Date()) => ({ kind: 'notice' as const, published: true, updatedAt: { $lt: new Date(now.getTime() - OLD_NOTICE_DAYS * DAY) } });
/** The age in days of a notice the owner should look at, or 0. */
export function oldNoticeAge(notice: { kind: string; published: boolean; updatedAt: Date }, now = new Date()): number {
  const days = Math.floor((now.getTime() - notice.updatedAt.getTime()) / DAY);
  return notice.kind === 'notice' && notice.published && notice.updatedAt < oldNoticeFilter(now).updatedAt.$lt ? days : 0;
}
