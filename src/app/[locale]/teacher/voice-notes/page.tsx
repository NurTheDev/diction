import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { formatDate, formatNumber } from '@/lib/admin/format';
import { dashboardDigits } from '@/lib/admin/digits';
import { teacherStudents, teacherVoiceNotes } from '@/lib/voice-notes/data';
import { removeVoiceNote } from '@/actions/voice-notes';
import { PortalHero } from '@/components/portal/learner';
import { VoiceRecorder } from '@/components/voice-notes/recorder';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** #48 · A teacher records a short voice note about one of their students for the parents. */
export default async function TeacherVoiceNotes({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ removed?: string; error?: string }> }) {
  const { locale } = await params;
  const user = await getPortalUser('teacher');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/voice-notes`);
  const q = await searchParams;
  const lang = locale === 'en' ? 'en' : 'bn';
  const [t, digits, groups, notes] = await Promise.all([getTranslations('voiceNotes'), dashboardDigits(String(user.id)), teacherStudents(String(user.id), locale), teacherVoiceNotes(String(user.id), locale)]);
  const labels = Object.fromEntries((['student', 'pick', 'record', 'stop', 'again', 'send', 'sending', 'sent', 'limit', 'noMic', 'failed', 'long', 'unavailable', 'seconds'] as const).map((k) => [k, t(k)])) as Record<'student' | 'pick' | 'record' | 'stop' | 'again' | 'send' | 'sending' | 'sent' | 'limit' | 'noMic' | 'failed' | 'long' | 'unavailable' | 'seconds', string>;
  return <>
    <PortalHero title={t('teacherTitle')} name={user.name} showAnchors={false} />
    <section className="portal-area"><div className="wrap portal-container">
      {q.removed && <p className="notice-box" role="status">{t('removed')}</p>}
      {q.error && <p className="notice-box notice-error" role="alert">{t('failed')}</p>}
      <section className="portal-card">
        <h2>{t('newTitle')}</h2>
        {groups.length ? <VoiceRecorder groups={groups} labels={labels} /> : <p className="admin-empty">{t('noClasses')}</p>}
      </section>
      <section className="portal-card">
        <h2>{t('listHeading')}</h2>
        {notes.length ? <ul className="homework-list">{notes.map((n) => <li key={n.id}>
          <div className="homework-row"><strong>{n.student}</strong><span className="homework-due">{formatDate(n.at, digits, lang)} · {formatNumber(n.seconds, digits)} {t('seconds')}</span></div>
          <audio controls preload="none" src={n.url} />
          <form action={removeVoiceNote}><input type="hidden" name="id" value={n.id} /><button type="submit" className="admin-mini-button">{t('remove')}</button></form>
        </li>)}</ul> : <p className="admin-empty">{t('empty')}</p>}
      </section>
      <p className="admin-help"><Link className="text-link" href="/teacher">{t('back')}</Link></p>
    </div></section>
  </>;
}
