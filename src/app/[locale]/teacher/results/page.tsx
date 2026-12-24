import {redirect} from 'next/navigation';
import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {getPortalUser} from '@/lib/portal-guard';
import {getExamScope} from '@/lib/exams/exam-actor';
import {examDetailView,examListView} from '@/lib/exams/exam-view';
import {teacherResultRows} from '@/lib/exams/teacher-results';
import {PortalHero} from '@/components/portal/learner';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatNumber} from '@/lib/admin/format';
import {TrendingUp} from 'lucide-react';

export const dynamic='force-dynamic';

/** #16 · How a teacher's classes did across published exams. Same scope as /teacher/exams: their classes only. */
export default async function TeacherResults({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  const user=await getPortalUser('teacher');
  if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/results`);
  const scope=await getExamScope();
  if(!scope||!scope.teacher)redirect(`/${locale}/teacher`);
  const t=await getTranslations('exams');
  const digits=await dashboardDigits(scope.userId);
  const list=await examListView(scope,{status:'published'},1,locale);
  // shortcut: the latest 10 published exams only; add paging if teachers ask for a longer history.
  const details=await Promise.all(list.exams.slice(0,10).map(exam=>examDetailView(exam.id,scope,locale)));
  const rows=teacherResultRows(details.filter(detail=>detail!==null).map(detail=>({
    id:detail.id,name:list.exams.find(exam=>exam.id===detail.id)?.name||detail.name,date:detail.date,
    fullMarks:detail.subjects.reduce((sum,subject)=>sum+subject.full,0),
    average:detail.summary.average,counted:detail.summary.counted,passRate:detail.summary.passRate,
  })));
  const pct=(value:number|null)=>value===null?'—':`${formatNumber(value,digits)}%`;
  return <>
    <PortalHero title={t('teacher.resultsTitle')} name={user.name} showAnchors={false}/>
    <section className="portal-area"><div className="wrap portal-container">
      <section className="portal-card" id="results">
        <div className="portal-card-head"><div className="portal-icon"><TrendingUp size={20}/></div>
          <div><span>{t('teacher.resultsHeading')}</span><h2>{formatNumber(rows.length,digits)}</h2></div>
        </div>
        <p className="admin-help">{t('teacher.resultsHelp')}</p>
        <div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-teacher-results>
          <thead><tr>
            <th>{t('col.exam')}</th><th>{t('col.date')}</th><th>{t('summary.counted')}</th>
            <th>{t('teacher.averagePercent')}</th><th>{t('summary.passRate')}</th><th>{t('teacher.change')}</th></tr></thead>
          <tbody>{rows.map(row=><tr key={row.id} data-teacher-result-row={row.id}>
            <td data-label={t('col.exam')}><Link className="text-link" href={`/teacher/exams/${row.id}`}>{row.name}</Link></td>
            <td data-label={t('col.date')}>{formatDate(row.date,digits,locale==='en'?'en':'bn')}</td>
            <td data-label={t('summary.counted')}>{formatNumber(row.counted,digits)}</td>
            <td data-label={t('teacher.averagePercent')}>{pct(row.averagePercent)}</td>
            <td data-label={t('summary.passRate')}>{pct(row.passRate)}</td>
            <td data-label={t('teacher.change')} data-change={row.change===null?'none':row.change>0?'up':row.change<0?'down':'same'}>
              {row.change===null?'—':`${row.change>0?'+':''}${formatNumber(row.change,digits)}`}</td>
          </tr>)}</tbody>
        </table></div>
        {!rows.length&&<p className="admin-empty">{t('teacher.resultsEmpty')}</p>}
      </section>
      <p className="admin-help"><Link className="text-link" href="/teacher">{t('teacher.backToPortal')}</Link></p>
    </div></section>
  </>;
}
