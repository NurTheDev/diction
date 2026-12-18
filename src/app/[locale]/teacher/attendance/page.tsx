import { redirect } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { RollPage } from '@/components/attendance/roll-page';
import { PortalHero } from '@/components/portal/learner';
import { pickedMessages } from '@/i18n/client-namespaces';
import { getPortalUser } from '@/lib/portal-guard';
import {teacherCan} from '@/lib/portal/teacher-record-access';
import { progressScope } from '@/lib/progress/data';
export const dynamic = 'force-dynamic';
/** A teacher's roll call: only the classes they teach, this week only. */
export default async function TeacherAttendance({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ class?: string; day?: string }> }) {
  const { locale } = await params;
  const user = await getPortalUser('teacher');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/attendance`);
  const scope = await progressScope();
  if (!scope || scope.role !== 'teacher') redirect(`/${locale}/teacher`);
  const t = await getTranslations('attendance');
  const messages = pickedMessages(await getMessages(), ['attendance']);
  return <><PortalHero title={t('title')} name={user.name} showAnchors={false} />
    <section className="portal-area"><div className="wrap portal-container">
      <NextIntlClientProvider messages={messages}>
        <RollPage scope={scope} section="teacher" locale={locale} canCall={teacherCan('students',user.featurePermissions)} query={await searchParams} />
      </NextIntlClientProvider>
    </div></section></>;
}
