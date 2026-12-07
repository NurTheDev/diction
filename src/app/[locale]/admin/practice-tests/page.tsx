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
  return (
    <>
      <AdminSectionTabs section="learning" role={user.role} pathname="/admin/practice-tests" />
    <PracticeManager
      canDelete={user.role === "admin" || user.role === "superadmin"}
    />
    </>
  );
}
