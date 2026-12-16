import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { formatDate, formatNumber } from '@/lib/admin/format';
import { dashboardDigits } from '@/lib/admin/digits';
import { portalResultStudents } from '@/lib/exams/student-results';
import { voiceNotesFor } from '@/lib/voice-notes/data';
import { PortalHero } from '@/components/portal/learner';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** #48 · A parent hears the teachers' voice notes about their own children only. */
export default async function ParentVoiceNotes({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const user = await getPortalUser('parent');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/parent/voice-notes`);
  const lang = locale === 'en' ? 'en' : 'bn';
  const [t, digits, students] = await Promise.all([getTranslations('voiceNotes'), dashboardDigits(String(user.id)), portalResultStudents({ id: String(user.id), role: String(user.role) })]);
  const children = await voiceNotesFor(students.map((s) => s.id), locale);
  return <>
    <PortalHero title={t('parentTitle')} name={user.name} showAnchors={false} />
    <section className="portal-area"><div className="wrap portal-container">
      {!children.length && <p className="notice-box">{t('notLinked')}</p>}
      {children.map((child) => <section className="portal-card" key={child.id} data-voice-child={child.id}>
        {children.length > 1 && <h2>{child.name}</h2>}
        {child.notes.length ? <ul className="homework-list">{child.notes.map((n) => <li key={n.id}>
          <div className="homework-row"><strong>{n.teacher}</strong><span className="homework-due">{formatDate(n.at, digits, lang)} · {formatNumber(n.seconds, digits)} {t('seconds')}</span></div>
          <audio controls preload="none" src={n.url} />
        </li>)}</ul> : <p className="admin-empty">{t('none')}</p>}
      </section>)}
      <p className="admin-help"><Link className="text-link" href="/parent">{t('back')}</Link></p>
    </div></section>
  </>;
}
