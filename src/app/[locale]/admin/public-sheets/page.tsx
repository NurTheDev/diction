import {WorkflowGuide} from "@/components/admin/workflow-guide";
import { PublicSheetManager } from "@/components/admin/public-sheet-manager";
import { requireStaffPermissionPage } from "@/lib/admin/guard";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const user = await requireStaffPermissionPage("content");
  const canDelete = user.role === "admin" || user.role === "superadmin";
  return (
    <>
      <AdminSectionTabs section="learning" role={user.role} pathname="/admin/public-sheets" />
      <WorkflowGuide kind="sheets" />
      <PublicSheetManager canDelete={canDelete} canArchive={canDelete} />
    </>
  );;
}
