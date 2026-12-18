import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AdminSectionTabs } from '@/components/admin/section-tabs';
import { RollPage } from '@/components/attendance/roll-page';
import { requireArchiverPage } from '@/lib/admin/guard';
import { progressScope } from '@/lib/progress/data';
export const dynamic = 'force-dynamic';
/** The office's roll call: admin, super admin and staff, every active class. */
export default async function AdminAttendance({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ class?: string; day?: string }> }) {
  const { locale } = await params;
  const admin = await requireArchiverPage();
  const scope = await progressScope();
  if (!scope || scope.role === 'teacher') redirect(`/${locale}/admin`);
  const t = await getTranslations('attendance');
  return <>
    <AdminSectionTabs section="academics" role={admin.role} pathname="/admin/students/attendance" />
    <div className="admin-heading"><div><h1>{t('title')}</h1><p>{t('desc')}</p></div></div>
    <RollPage scope={scope} section="admin" locale={locale} canCall query={await searchParams} />
  </>;
}
