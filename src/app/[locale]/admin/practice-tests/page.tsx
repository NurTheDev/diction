import {WorkflowGuide} from "@/components/admin/workflow-guide";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { PracticeManager } from "@/components/admin/practice-manager";
import { getStaffPermission, requireStaffPermissionPage } from "@/lib/admin/guard";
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
      <WorkflowGuide kind="practice" />
    <p><Link className="admin-mini-button" href="/admin/students/progress">{progress("entry")}</Link></p>
    <PracticeManager
      canWrite={!!await getStaffPermission('exams')}
      canDelete={user.role === "admin" || user.role === "superadmin"}
    />
    </>
  );
}
