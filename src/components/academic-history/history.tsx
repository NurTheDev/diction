import {getTranslations} from 'next-intl/server';
import {PortalHero} from '@/components/portal/learner';
import {Pagination} from '@/components/admin/pagination';
import {attendanceHistory} from '@/lib/academic-read';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate} from '@/lib/admin/format';

/** Every roll call this learner was marked in. Centre results have their own portal page. */
export async function AcademicHistory({role,userId,name,locale,page}:{role:'student'|'parent';userId:string;name:string;locale:string;page:number}){
  const [t,academic,digits,{total,rows}]=await Promise.all([getTranslations('history'),getTranslations('academic'),
    dashboardDigits(userId),attendanceHistory({id:userId,role},locale,page)]);
  return <><PortalHero title={t('title')} name={name} showAnchors={false}/>
    <section className="portal-area"><div className="wrap portal-container">
    <p className="notice-box">{t('note')}</p>
    <section className="admin-panel" data-attendance-history>
      {rows.length?<div className="admin-table-wrap"><table className="admin-table admin-responsive-table">
        <thead><tr>{role==='parent'&&<th>{t('student')}</th>}<th>{t('date')}</th><th>{t('status')}</th><th>{t('batch')}</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.id}>
          {role==='parent'&&<td data-label={t('student')}>{row.student}</td>}
          <td data-label={t('date')}>{formatDate(row.day,digits,locale==='en'?'en':'bn')}</td><td data-label={t('status')}>{academic(row.status)}</td>
          <td data-label={t('batch')}>{row.batch}</td>
        </tr>)}</tbody>
      </table></div>:<p className="admin-empty">{t('noAttendance')}</p>}
      {total>20&&<Pagination path={role==='student'?'/dashboard/history':'/parent/history'} page={page} totalPages={Math.ceil(total/20)}/>}
    </section></div></section></>;
}
