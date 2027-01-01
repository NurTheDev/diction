import {WorkflowGuide} from "@/components/admin/workflow-guide";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { PracticeManager } from "@/components/admin/exams/practice-manager";
import { getFeaturePermission, requireFeaturePage } from "@/lib/admin/guard";
import { StarterBox } from "@/components/admin/site/starter-box";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const user = await requireFeaturePage("practice");
  const progress = await getTranslations("progress");
  return (
    <>
      <AdminSectionTabs section="exams" role={user.role} pathname="/admin/practice-tests" />
      <WorkflowGuide kind="practice" />
      <StarterBox />
    <p><Link className="admin-mini-button" href="/admin/students/progress">{progress("entry")}</Link></p>
    <PracticeManager open={(await searchParams).new === "1"}
      canWrite={!!await getFeaturePermission('practice','write')}
      canDelete={user.role === "admin" || user.role === "superadmin"}
    />
    </>
  );
}
