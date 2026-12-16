import { CenterSettings } from "@/models/CenterRecords";

/** True when the last backup is older than a month, or never happened. Read by the backup reminder, today's briefing and the morning SMS. */
export async function readBackupStale() {
  const settings = await CenterSettings.findOne({ key: "main" })
    .select("lastBackupAt")
    .lean<{ lastBackupAt?: Date } | null>();
  const last = settings?.lastBackupAt;
  return !last || Date.now() - last.getTime() > 30 * 24 * 60 * 60 * 1000;
}
