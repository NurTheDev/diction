import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { StaffRoles } from "@/components/admin/settings/staff-roles";
import { getAdmin } from "@/lib/admin/guard";
import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params,
    admin = await getAdmin();
  if (admin?.role !== "superadmin") redirect(`/${locale}/admin`);
  const access=await getTranslations('individualPermissions');
  return (
    <>
      <Link className="admin-mini-button" href="/admin/permissions">{access('title')} →</Link>
      <StaffRoles />
    </>
  );
}
