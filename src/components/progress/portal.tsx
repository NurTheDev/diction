import { getTranslations } from 'next-intl/server';
import { PortalHero } from '@/components/portal/learner';
import { Link } from '@/i18n/navigation';
import { dashboardDigits } from '@/lib/admin/digits';
import { currentMonth, portalHistory, todayDhaka } from '@/lib/progress/data';
import { liveMonths, monthsUpTo } from '@/lib/progress/live';
import { ProgressLive } from './live';
import { acknowledgeProgressMeeting } from '@/actions/center-progress';
import { formatDate, formatMonth } from '@/lib/admin/format';
import { ProgressReports } from './report';
export async function ProgressPortal({ user, locale, student, base }:{
  user:{id: string; role: string; name: string}; locale: string; student?: string; base: string }) {
  const t = await getTranslations('progress');
  const digits = await dashboardDigits(user.id);
  const { linked, selected, reports, meetings } = await portalHistory(user, student);
  const live = selected ? (await liveMonths([selected.id], monthsUpTo(currentMonth(), 6), todayDhaka(), false)).get(selected.id) || [] : [];
  return <><PortalHero title={t('title')} name={user.name}/><section className="portal-area"><div className="wrap portal-container">
    <div className="portal-card portal-wide"><p>{t('publishedOnly')}</p>
      {!selected && <p className="portal-empty">{t('linkedNone')}</p>}
      {selected && <p>{selected.name}</p>}
      {linked.length > 1 && <nav className="history-tabs" aria-label={t('student')}>{linked.map(item => <Link key={item.id} href={`${base}?student=${item.id}`} aria-current={selected?.id === item.id ? 'page' : undefined}>{item.name}</Link>)}</nav>}
    </div>
    {selected && <ProgressLive months={live} locale={locale} digits={digits}/>}
    {selected && <ProgressReports reports={reports} name={selected.name} locale={locale} digits={digits}/>}
    {selected && meetings?.length>0 && <div className="portal-card portal-wide progress-meetings"><h2>{t('meetingTitle')}</h2>
      {meetings.map(meeting=><section key={meeting.id} className="progress-meeting"><h3>{formatMonth(meeting.month,digits,locale==='en'?'en':'bn')} · {formatDate(meeting.day,digits,locale==='en'?'en':'bn')}</h3>
        {(['studentAction','teacherAction','guardianAction'] as const).filter(key=>meeting[key]).map(key=><p key={key}><strong>{t(`meeting${key[0].toUpperCase()}${key.slice(1)}` as 'meetingStudentAction'|'meetingTeacherAction'|'meetingGuardianAction')}:</strong> {meeting[key]}</p>)}
        {meeting.nextReview && <p><strong>{t('meetingNextReview')}:</strong> {formatDate(meeting.nextReview,digits,locale==='en'?'en':'bn')}</p>}
        {user.role==='parent' && (meeting.acknowledgedAt?<p>{t('acknowledged')}</p>:<form action={acknowledgeProgressMeeting}>
          <input type="hidden" name="student" value={selected.id}/><input type="hidden" name="meetingId" value={meeting.id}/><input type="hidden" name="locale" value={locale}/>
          <button type="submit" className="admin-mini-button">{t('acknowledge')}</button></form>)}
      </section>)}
    </div>}
  </div></section></>;
}
