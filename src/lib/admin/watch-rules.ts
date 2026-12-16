/**
 * Roadmap #41: which office actions are unusual enough to tell the super admins about. Pure, so the
 * thresholds are tested without a database. Watching only observes after the fact: it never blocks,
 * changes or recalculates anything.
 */
export const BIG_MONEY_TAKA = 5000;
export const BIG_SMS_RECIPIENTS = 200;
/** Office hours in Asia/Dhaka: a delete or archive outside 07:00–21:00 is worth a look. */
export const OFFICE_OPENS = 7;
export const OFFICE_CLOSES = 21;

export type WatchEvent =
  | { kind: 'payment'; mode: 'void' | 'edit'; amount: number; newAmount?: number }
  | { kind: 'delete' | 'archive'; count: number; at: Date }
  | { kind: 'sms'; recipients: number }
  | { kind: 'cash'; difference: number };

export type WatchReason = 'bigVoid' | 'bigEdit' | 'lateDelete' | 'lateArchive' | 'bigSms' | 'cashShort' | 'cashOver';

export function dhakaHour(at: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', hourCycle: 'h23' }).format(at));
}

export function afterHours(at: Date): boolean {
  const hour = dhakaHour(at);
  return hour < OFFICE_OPENS || hour >= OFFICE_CLOSES;
}

/** The reason to raise an alert, or null when the action is ordinary. */
export function watchReason(event: WatchEvent): WatchReason | null {
  if (event.kind === 'payment') {
    if (event.mode === 'void') return event.amount >= BIG_MONEY_TAKA ? 'bigVoid' : null;
    return Math.abs(event.amount - (event.newAmount ?? event.amount)) >= BIG_MONEY_TAKA ? 'bigEdit' : null;
  }
  if (event.kind === 'sms') return event.recipients >= BIG_SMS_RECIPIENTS ? 'bigSms' : null;
  // Roadmap #11: any end-of-day drawer that does not match the receipts, by even one taka.
  if (event.kind === 'cash') return event.difference < 0 ? 'cashShort' : event.difference > 0 ? 'cashOver' : null;
  if (event.count < 1 || !afterHours(event.at)) return null;
  return event.kind === 'delete' ? 'lateDelete' : 'lateArchive';
}
