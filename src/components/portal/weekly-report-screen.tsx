import {redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getPortalUser} from '@/lib/portal-guard';
import {portalResultStudents} from '@/lib/exams/student-results';
import {weeklyReportForUser} from '@/lib/portal/weekly-report';
import {completedWeek,lastCompletedWeek,weekDay} from '@/lib/portal/completed-week';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatNumber} from '@/lib/admin/format';
import {dhakaDay} from '@/lib/admin/today';
import {DueLines} from '@/components/fees/due-lines';
import {PortalHero} from '@/components/portal/learner';

export async function WeeklyReportScreen({role,locale,query}:{role:'parent'|'student';locale:string;query:{student?:string;week?:string}}){
  const base=role==='parent'?'/parent':'/dashboard';
  const account=await getPortalUser(role);
  if(!account)redirect(`/${locale}/login?callbackUrl=/${locale}${base}/weekly`);
  const now=new Date(),last=lastCompletedWeek(now),week=query.week?completedWeek(query.week,now):last;
  const [t,common,digits,linked]=await Promise.all([getTranslations('weeklyReport'),getTranslations('common'),dashboardDigits(account.id),portalResultStudents({id:account.id,role})]);
  const studentId=query.student||linked[0]?.id||'';
  const report=week&&studentId?await weeklyReportForUser({id:account.id,role},studentId,week.start,locale,now):null;
  const language=locale==='en'?'en':'bn';
  const url=(id:string,start:string)=>`${base}/weekly?student=${id}&week=${start}`;
  const range=week?`${formatDate(week.start,digits,language)} – ${formatDate(week.end,digits,language)}`:'';
  return <><PortalHero title={t('title')} name={account.name}/><section className="portal-area"><div className="wrap portal-container weekly-report" data-weekly-report>
    <p><Link href={base}>{t('back')}</Link></p>
    {!week||!report?<p role="status">{t('unavailable')}</p>:<>
      <h1>{t('title')} · {report.student.name}</h1>
      <p data-weekly-range>{t('period',{range})}</p>
      <nav className="weekly-report-nav" aria-label={t('chooseWeek')}>
        <Link href={url(studentId,weekDay(week.start,-7))}>{t('previous')}</Link>
        {week.start<last.start&&<Link href={url(studentId,weekDay(week.start,7))}>{t('next')}</Link>}
      </nav>
      {linked.length>1&&<nav className="weekly-report-nav" aria-label={t('chooseChild')}>{linked.map(child=><Link aria-current={child.id===studentId?'page':undefined} key={child.id} href={url(child.id,week.start)}>{child.name}</Link>)}</nav>}
      <p>{t('correctedNote')}</p>
      <div className="weekly-report-grid">
        <section className="portal-card" data-weekly-attendance><h2>{t('attendance')}</h2>
          {report.attendance.length?<ul>{report.attendance.map((row,i)=><li key={`${row.day}-${i}`}><span>{formatDate(row.day,digits,language)}</span><strong>{t(`roll.${row.status}` as 'roll.present'|'roll.absent'|'roll.late')}</strong></li>)}</ul>:<p>{t('noAttendance')}</p>}
        </section>
        <section className="portal-card" data-weekly-homework><h2>{t('homework')}</h2>
          {!report.homeworkKnown?<p>{t('homeworkUnknown')}</p>:report.homework.length?<ul>{report.homework.map(row=><li key={row.id}><span>{row.title} · {formatDate(row.dueDate,digits,language)}</span><strong>{t(row.done?'submitted':'notSubmitted')}</strong></li>)}</ul>:<p>{t('noHomework')}</p>}
        </section>
        <section className="portal-card" data-weekly-marks><h2>{t('marks')}</h2>
          {report.marks.length?<ul>{report.marks.map(mark=><li key={mark.id}><span>{mark.name} · {formatDate(mark.date,digits,language)}</span><strong>{formatNumber(mark.total,digits)}/{formatNumber(mark.fullTotal,digits)}{mark.grade?` · ${mark.grade}`:''}</strong></li>)}</ul>:<p>{t('noMarks')}</p>}
        </section>
        <section className="portal-card" data-weekly-dues><h2>{t('dues')}</h2><p>{t('duesAsOf',{day:formatDate(dhakaDay(now),digits,language)})}</p>
          {report.dues?<><strong>{common('currency')}{new Intl.NumberFormat(language==='bn'?'bn-BD':'en-BD').format(report.dues.outstanding)}</strong>
          <p>{report.dues.outstanding>0?<DueLines dues={report.dues} digits={digits} language={language}/>:t('noDues')}</p></>:<p>{t('duesUnknown')}</p>}
          <Link href={`${base}/fees`}>{t('feeDetails')}</Link>
        </section>
      </div>
    </>}
  </div></section></>;
}
