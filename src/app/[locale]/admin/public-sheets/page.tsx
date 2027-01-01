import {WorkflowGuide} from "@/components/admin/workflow-guide";
import { PublicSheetManager } from "@/components/admin/site/public-sheet-manager";
import { getFeaturePermission, requireFeaturePage } from "@/lib/admin/guard";
import { StarterBox } from "@/components/admin/site/starter-box";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const user = await requireFeaturePage("sheets");
  const canDelete = user.role === "admin" || user.role === "superadmin";
  const canWrite=!!await getFeaturePermission('sheets','write');
  return (
    <>
      <AdminSectionTabs section="learning" role={user.role} pathname="/admin/public-sheets" />
      <WorkflowGuide kind="sheets" />
      <StarterBox />
      <PublicSheetManager open={(await searchParams).new === "1"} canDelete={canDelete} canArchive={canDelete} canWrite={canWrite} />
    </>
  );
}
