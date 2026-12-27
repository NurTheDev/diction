import {DayInput} from '@/components/admin/popover';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { dhakaDay } from '@/lib/admin/today';
import { formatDate, formatNumber, formatTime } from '@/lib/admin/format';
import { dashboardDigits } from '@/lib/admin/digits';
import { teacherMeetings } from '@/lib/meetings/data';
import { addMeetingSlot, removeMeetingSlot } from '@/actions/meetings';
import { PortalHero } from '@/components/portal/learner';
import { Handshake } from 'lucide-react';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** #21 · A teacher opens meeting times; parents of their classes book them. */
export default async function TeacherMeetings({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ saved?: string; removed?: string; error?: string }> }) {
  const { locale } = await params;
  const user = await getPortalUser('teacher');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/meetings`);
  const q = await searchParams;
  const lang = locale === 'en' ? 'en' : 'bn';
  const [t, digits, slots] = await Promise.all([getTranslations('meetings'), dashboardDigits(String(user.id)), teacherMeetings(String(user.id))]);
  const when = (iso: string) => `${formatDate(iso, digits, lang)} · ${formatTime(iso, digits, lang, (k) => t(`period.${k}`))}`;
  return <>
    <PortalHero title={t('teacherTitle')} name={user.name} showAnchors={false} />
    <section className="portal-area"><div className="wrap portal-container">
      {q.saved && <p className="notice-box" role="status">{t('saved')}</p>}
      {q.removed && <p className="notice-box" role="status">{t('removed')}</p>}
      {q.error && <p className="notice-box notice-error" role="alert">{t('error')}</p>}
      <section className="portal-card">
        <div className="portal-card-head"><div className="portal-icon"><Handshake size={20} /></div><div><h2>{t('newTitle')}</h2><p>{t('newHelp')}</p></div></div>
        <form action={addMeetingSlot} className="homework-form" data-meeting-form>
          <label>{t('date')}<DayInput name="date" required min={dhakaDay()} defaultValue={dhakaDay()} /></label>
          <label>{t('time')}<input type="time" name="time" required /></label>
          <label>{t('minutes')}<input type="number" name="minutes" min={5} max={120} defaultValue={15} required /></label>
          <label>{t('place')}<input name="place" maxLength={200} /></label>
          <button type="submit" className="button button-navy">{t('open')}</button>
        </form>
      </section>
      <section className="portal-card">
        <div className="portal-card-head"><div><span>{t('listHeading')}</span><h2>{formatNumber(slots.length, digits)}</h2></div></div>
        {slots.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-teacher-meetings>
          <thead><tr><th>{t('when')}</th><th>{t('place')}</th><th>{t('bookedFor')}</th><th /></tr></thead>
          <tbody>{slots.map((s) => <tr key={s.id}>
            <td data-label={t('when')}>{when(s.startAt)} ({formatNumber(s.minutes, digits)} {t('min')})</td>
            <td data-label={t('place')}>{s.place || '—'}</td>
            <td data-label={t('bookedFor')}>{s.booked ? <strong>{s.studentName}</strong> : t('free')}</td>
            <td><form action={removeMeetingSlot}><input type="hidden" name="id" value={s.id} /><button type="submit" className="admin-mini-button">{t('remove')}</button></form></td>
          </tr>)}</tbody>
        </table></div> : <p className="admin-empty">{t('empty')}</p>}
      </section>
      <p className="admin-help"><Link className="text-link" href="/teacher">{t('back')}</Link></p>
    </div></section>
  </>;
}
