import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { formatDate, formatNumber, formatTime } from '@/lib/admin/format';
import { dashboardDigits } from '@/lib/admin/digits';
import { portalResultStudents } from '@/lib/exams/student-results';
import { parentMeetings } from '@/lib/meetings/data';
import { bookMeetingSlot, cancelMeetingSlot } from '@/actions/meetings';
import { PortalHero } from '@/components/portal/learner';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** #21 · A parent books a meeting with a teacher of their child's class. */
export default async function ParentMeetings({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ saved?: string; cancelled?: string; error?: string }> }) {
  const { locale } = await params;
  const user = await getPortalUser('parent');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/parent/meetings`);
  const q = await searchParams;
  const lang = locale === 'en' ? 'en' : 'bn';
  const [t, digits, students] = await Promise.all([getTranslations('meetings'), dashboardDigits(String(user.id)), portalResultStudents({ id: String(user.id), role: String(user.role) })]);
  const children = await parentMeetings(String(user.id), students.map((s) => s.id), locale);
  const when = (iso: string) => `${formatDate(iso, digits, lang)} · ${formatTime(iso, digits, lang, (k) => t(`period.${k}`))}`;
  return <>
    <PortalHero title={t('parentTitle')} name={user.name} showAnchors={false} />
    <section className="portal-area"><div className="wrap portal-container">
      {q.saved && <p className="notice-box" role="status">{t('booked')}</p>}
      {q.cancelled && <p className="notice-box" role="status">{t('cancelled')}</p>}
      {q.error && <p className="notice-box notice-error" role="alert">{t(q.error === 'taken' ? 'taken' : 'error')}</p>}
      {!children.length && <p className="notice-box">{t('notLinked')}</p>}
      {children.map((child) => <section className="portal-card" key={child.id} data-meeting-child={child.id}>
        {children.length > 1 && <h2>{child.name}</h2>}
        {child.slots.length ? <ul className="homework-list">{child.slots.map((s) => <li key={s.id} className={s.mine ? 'is-done' : ''}>
          <div className="homework-row">
            <strong>{s.teacherName}</strong>
            <span className="homework-due">{when(s.startAt)} ({formatNumber(s.minutes, digits)} {t('min')})</span>
            {s.mine && <span className="homework-done">{t('yours')}</span>}
          </div>
          {s.place && <p className="homework-details">{s.place}</p>}
          {s.mine
            ? <form action={cancelMeetingSlot}><input type="hidden" name="id" value={s.id} /><button type="submit" className="admin-mini-button">{t('cancel')}</button></form>
            : <form action={bookMeetingSlot}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="student" value={child.id} /><button type="submit" className="button button-navy">{t('book')}</button></form>}
        </li>)}</ul> : <p className="admin-empty">{t('none')}</p>}
      </section>)}
      <p className="admin-help"><Link className="text-link" href="/parent">{t('back')}</Link></p>
    </div></section>
  </>;
}
