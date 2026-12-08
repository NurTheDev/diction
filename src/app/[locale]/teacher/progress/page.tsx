import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { PortalHero } from '@/components/portal/learner';
import { ProgressEntry } from '@/components/progress/entry';
import { progressScope } from '@/lib/progress/data';
import { getPortalUser } from '@/lib/portal-guard';
export const dynamic = 'force-dynamic';
export default async function TeacherProgress({ params, searchParams }:{ params: Promise<{locale: string}>;
  searchParams: Promise<{class?: string; month?: string; error?: string; notice?: string}> }) {
  const {locale} = await params;
  const user = await getPortalUser('teacher');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/progress`);
  const scope = await progressScope();
  if (!scope || scope.role !== 'teacher') redirect(`/${locale}/teacher`);
  const t = await getTranslations('progress');
  return <><PortalHero title={t('title')} name={user.name} showAnchors={false}/>
    <section className="portal-area"><div className="wrap portal-container"><ProgressEntry scope={scope} locale={locale} section="teacher" query={await searchParams}/></div></section></>;
}
