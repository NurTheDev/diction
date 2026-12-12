/* URL-backed SMS sections: old report links still open the message audit, while
 * a fresh visit starts at the smallest useful task. No client-only tab state. */
export type SmsPageSection = "send" | "history" | "templates" | "settings";
export type SmsHistoryView = "messages" | "batches";

export function smsPageTabs(
  query: { tab?: string; view?: string; batch?: string; status?: string; template?: string; q?: string },
  canWrite: boolean,
  canConfigure: boolean,
): { allowedTabs: SmsPageSection[]; tab: SmsPageSection; historyView: SmsHistoryView } {
  const allowedTabs: SmsPageSection[] = canWrite
    ? ["send", "history", ...(canConfigure ? ["templates", "settings"] as const : [])]
    : ["history"];
  const linkedHistory = !!(query.batch || query.status || query.template || query.q);
  const tab = linkedHistory ? "history"
    : allowedTabs.includes(query.tab as SmsPageSection)
      ? query.tab as SmsPageSection : allowedTabs[0];
  const historyView = linkedHistory ? "messages"
    : query.view === "batches" ? "batches" : "messages";
  return { allowedTabs, tab, historyView };
}

export function smsHistoryPage(value?: string): number {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? Math.min(page, 10000) : 1;
}
