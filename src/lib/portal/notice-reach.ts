/** Pure: how many of a notice's audience have seen it. Reads by anyone outside the audience (a teacher, an
    account unlinked since) do not count, so "12 of 30" always means 12 of these 30 families' accounts. */
export function noticeReach(
  notices: { id: string; batch: string }[],
  audienceByBatch: Map<string, Set<string>>,
  reads: { notice: string; user: string }[],
): Map<string, { seen: number; audience: number }> {
  const out = new Map<string, { seen: number; audience: number }>();
  for (const notice of notices) {
    const audience = audienceByBatch.get(notice.batch) || new Set<string>();
    const seen = new Set(reads.filter((r) => r.notice === notice.id && audience.has(r.user)).map((r) => r.user)).size;
    out.set(notice.id, { seen, audience: audience.size });
  }
  return out;
}
