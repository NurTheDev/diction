import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { PracticeManager } from "@/components/admin/practice-manager";
import { requireStaffPermissionPage } from "@/lib/admin/guard";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const user = await requireStaffPermissionPage("exams");
  const progress = await getTranslations("progress");
  return (
    <>
      <AdminSectionTabs section="learning" role={user.role} pathname="/admin/practice-tests" />
    <p><Link className="admin-mini-button" href="/admin/students/progress">{progress("entry")}</Link></p>
    <PracticeManager
      canDelete={user.role === "admin" || user.role === "superadmin"}
    />
    </>
  );
}
