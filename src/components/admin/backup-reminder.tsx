import { Link } from "@/i18n/navigation";
import { getAdmin } from "@/lib/admin/guard";
import { CenterSettings } from "@/models/CenterRecords";
import { getTranslations } from "next-intl/server";
/**
 * R6 slice 2 — the monthly reminder: a backup nobody took is a backup nobody has, so the Overview says
 * so when the last export is older than a month, or has never happened. Only the Super Admin sees it —
 * the reminder is addressed to the one role that can act on it.
 *
 * When the backup is fresh, a compact "all clear" chip takes its place so the superadmin never has to
 * wonder whether they missed it.
 */
/** True when the last backup is older than a month, or never happened. Also read by today's briefing. */
export async function readBackupStale() {
  const settings = await CenterSettings.findOne({ key: "main" })
    .select("lastBackupAt")
    .lean<{ lastBackupAt?: Date } | null>();
  const last = settings?.lastBackupAt;
  return !last || Date.now() - last.getTime() > 30 * 24 * 60 * 60 * 1000;
}

export async function BackupReminder() {
  const admin = await getAdmin();
  if (admin?.role !== "superadmin") return null;
  const stale = await readBackupStale();
  const t = await getTranslations("center");
  if (stale) {
    return (
      <div className="notice-box" role="status" data-backup-reminder>
        <strong>{t("backup.reminder")}</strong>
        <p>{t("backup.reminderHelp")}</p>
        <Link className="admin-mini-button" href="/admin/backup">
          {t("backup.title")}
        </Link>
      </div>
    );
  }
  return (
    <div className="notice-box notice-box-ok" role="status" data-backup-ok>
      <strong>{t("backup.ok")}</strong>
      <p>{t("backup.okHelp")}</p>
    </div>
  );
}
