import { redirect } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { pickedMessages } from '@/i18n/client-namespaces';
import { PortalHero } from '@/components/portal/learner';
import { ProgressEntry, type ProgressQuery } from '@/components/progress/entry';
import { progressScope } from '@/lib/progress/data';
import { getPortalUser } from '@/lib/portal-guard';
export const dynamic = 'force-dynamic';
export default async function TeacherProgress({ params, searchParams }:{ params: Promise<{locale: string}>;
  searchParams: Promise<ProgressQuery> }) {
  const {locale} = await params;
  const user = await getPortalUser('teacher');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/progress`);
  const scope = await progressScope();
  if (!scope || scope.role !== 'teacher') redirect(`/${locale}/teacher`);
  const t = await getTranslations('progress');
  const messages = pickedMessages(await getMessages(), ['progress']);
  return <><PortalHero title={t('title')} name={user.name}/>
    <section className="portal-area"><div className="wrap portal-container"><NextIntlClientProvider messages={messages}><ProgressEntry scope={scope} locale={locale} section="teacher" query={await searchParams}/></NextIntlClientProvider></div></section></>;
}
