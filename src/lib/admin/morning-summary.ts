import "server-only";
import { readBackupStale } from "@/lib/admin/backup-stale";
import { buildBriefing, LOW_SMS_BALANCE_TAKA, morningSummaryText } from "@/lib/admin/briefing";
import { loadDailyOperations } from "@/lib/admin/daily-operations";
import { dhakaDay, dhakaToday } from "@/lib/admin/today";
import { loadWorkspacePulse } from "@/lib/admin/workspace-pulse";
import { normalizePhone } from "@/lib/center/phone";
import type { SmsProvider } from "@/lib/center/sms-provider";
import { autoRequestId } from "@/lib/center/sms-dialog";
import { buildSmsPlan, executeSmsPlan, smsBatchExists } from "@/lib/center/sms-send";
import { adminTaskPulse } from "@/lib/work-task-board";
import { CenterSettings } from "@/models/CenterRecords";
import { Admission, ContactMessage, Slot, TrialBooking } from "@/models/Intake";

export type MorningSummaryResult =
  | { ran: false; reason: "off" | "no_phone" | "already_sent" | "blocked" }
  | { ran: true; status: string; segments: number };

/**
 * The owner's morning SMS (one message, at most one a day). OFF unless the owner ticks it in SMS
 * settings and enters a number, because every message costs money. It goes through the normal send
 * path, so the daily job's 01:00 run is held by quiet hours and goes out with the 07:05 flush, and the
 * per-day request id means a re-run of the job never sends a second copy.
 */
export async function runMorningSummary(options: { now?: Date; provider?: SmsProvider } = {}): Promise<MorningSummaryResult> {
  const now = options.now || new Date();
  const settings = await CenterSettings.findOne({ key: "main" })
    .select("morningSummary ownerPhone")
    .lean<{ morningSummary?: boolean; ownerPhone?: string } | null>();
  if (settings?.morningSummary !== true) return { ran: false, reason: "off" };
  const phone = normalizePhone(String(settings.ownerPhone || ""));
  if (!phone) return { ran: false, reason: "no_phone" };
  const day = dhakaDay(now);
  const requestId = autoRequestId("morning-summary", day);
  if (await smsBatchExists(requestId)) return { ran: false, reason: "already_sent" };

  const { start, end } = dhakaToday(now);
  const slots = await Slot.find({ startAt: { $gte: start, $lt: end } }).select("_id").lean();
  // A read that fails leaves its line out (same rule as the dashboard), rather than claiming zero.
  const [ops, pulse, tasks, backupStale, pendingAdmissions, trialsToday, unreadMessages] = await Promise.all([
    loadDailyOperations("en", now).catch(() => undefined),
    loadWorkspacePulse("en").catch(() => undefined),
    adminTaskPulse().catch(() => undefined),
    readBackupStale().catch(() => false),
    Admission.countDocuments({ status: "pending" }),
    TrialBooking.countDocuments({ slot: { $in: slots.map((s) => s._id) }, status: "booked" }),
    ContactMessage.countDocuments({ read: false }),
  ]);
  const balance = ops?.sms.balance;
  const items = buildBriefing({
    intake: { pendingAdmissions, trialsToday, unreadMessages },
    backupStale,
    leads: ops && !ops.leads.error ? ops.leads : undefined,
    tasks,
    sms: ops && !ops.sms.error ? { problems: ops.sms.problems, lowBalance: !!balance?.ok && balance.balance < LOW_SMS_BALANCE_TAKA } : undefined,
    examsAwaitingMarks: pulse && !pulse.error ? pulse.awaitingMarks.length : undefined,
    owingStudents: ops && !ops.dues.error ? ops.dues.students : undefined,
  });

  const plan = await buildSmsPlan({
    requestId,
    students: [{ id: phone, nameBn: phone, status: "active", guardianPhone: phone }],
    templateKey: "custom",
    customText: morningSummaryText(items, day),
    audience: "guardian",
    subjectKind: "numbers",
    feeMessage: false,
    now,
  }, options.provider);
  if (plan.blocked || !plan.items.length) return { ran: false, reason: "blocked" };
  const sent = await executeSmsPlan(plan, { trigger: "scheduled", provider: options.provider, now });
  return { ran: true, status: sent.status, segments: sent.segmentCount };
}
