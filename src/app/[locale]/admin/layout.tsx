import '@/app/globals.css';
import { CentrePulse } from "@/components/admin/teacher-pay/centre-pulse";
import { DEVICE_COOKIE } from "@/lib/teacher-pay/device";
import { RecycleToastHost } from "@/components/admin/recycle-toast-host";
import { AdminShell } from "@/components/admin/shell";
import { clientMessages } from "@/i18n/client-namespaces";
import { getStaff } from "@/lib/admin/guard";
import { dhakaDay } from "@/lib/admin/today";
import { oneClassEachToday } from "@/lib/classes/new-year";
import { followUpBoard } from "@/lib/leads/leads";
import { WorkTask } from "@/models/WorkTask";
import {managerTaskBadgeQuery} from "@/lib/work-task-board";
import { Admission, ContactMessage } from "@/models/Intake";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { dashboardDigits } from "@/lib/admin/digits";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { Metadata } from "next";
export const dynamic = "force-dynamic";
/* Installed from any admin page, the home-screen app opens straight on the dashboard (not the public site). */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "Diction", statusBarStyle: "default" },
  icons: { icon: "/brand/icon-192.png", apple: "/brand/icon-192.png" },
};
export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const admin = await getStaff();
  if (!admin) redirect(`/${locale}/login?callbackUrl=/${locale}/admin`);
  const messages = clientMessages(await getMessages());
  const digits = await dashboardDigits(admin.id);
  let counts: Record<string, number> | undefined;
  if (admin.role === "admin" || admin.role === "superadmin") {
    after(() => oneClassEachToday(admin.id));
    try {
      const [admissions, messages, followUps] = await Promise.all([
        Admission.countDocuments({ status: "pending" }),
        ContactMessage.countDocuments({ read: false }),
        followUpBoard(new Date(), 0),
      ]);
      // The badge on “Follow-ups” is the queue itself: due today plus the promises whose day has passed.
      counts = {
        admissions,
        messages,
        followUps: followUps.today + followUps.overdue,
      };
    } catch {
      /* No badge is safer than a misleading zero. */
    }
  }
  // The work badge belongs to the current role: managers see overdue, blocked and review-ready
  // jobs; staff see only their own due/blocked jobs. A failed count never pretends to be zero.
  try {
    const day = dhakaDay();
    const workTasks = await WorkTask.countDocuments({
      ...(admin.role === "admin" || admin.role === "superadmin" ? {
        ...managerTaskBadgeQuery(day),
      } : { archivedAt: { $exists: false }, assignee: admin.id, status: { $in: ["open", "in_progress", "blocked"] },
        $or: [{ dueDay: { $lte: day } }, { status: "blocked" }] }),
    });
    counts = { ...counts, workTasks };
  } catch { /* No work badge is safer than a false zero. */ }
  return (
    <NextIntlClientProvider messages={messages}>
      <AdminShell
        name={admin.name}
        locale={locale}
        superadmin={admin.role === "superadmin"}
        staffRole={admin.role}
        individualPermissions={admin.featurePermissions}
        counts={counts}
        userId={admin.id}
        digits={digits}>
        {children}
        <RecycleToastHost />
        {(await cookies()).has(DEVICE_COOKIE) && <CentrePulse />}
      </AdminShell>
    </NextIntlClientProvider>
  );
}
