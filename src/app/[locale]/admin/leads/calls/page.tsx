import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {requireArchiverPage} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {dhakaDay} from '@/lib/admin/today';
import {formatDate,formatDigits} from '@/lib/admin/format';
import {pageNumber} from '@/lib/admin/helpers';
import {callStaffOptions,listCallAppointments,recentCallAppointments,selectedCallVisitor,type VisitorCallAppointmentView} from '@/lib/leads/call-appointments-db';
import {VisitorCallAppointmentActions,VisitorCallAppointmentForm} from '@/components/admin/visitor-call-appointments';
import {AdminSectionTabs} from '@/components/admin/section-tabs';

export const dynamic='force-dynamic';

/** Manual call appointments are separate from SMS send schedules and the old day-only follow-up chips. */
export default async function VisitorCalls({params,searchParams}:{
  params:Promise<{locale:string}>;searchParams:Promise<{lead?:string;page?:string}>;
}){
  const user=await requireArchiverPage();
  const [{locale},query]=await Promise.all([params,searchParams]);
  const page=pageNumber(query.page);
  const [t,digits,staff,appointments,selected,recent]=await Promise.all([
    getTranslations('leads.callAppointments'),dashboardDigits(user.id),
    callStaffOptions(),listCallAppointments(100,page),selectedCallVisitor(query.lead),recentCallAppointments(),
  ]);
  const language=locale==='en'?'en':'bn';
  const now=new Date(),today=dhakaDay(now);
  const due=appointments.rows.filter(row=>new Date(row.scheduledAt).getTime()<=now.getTime());
  const next=appointments.rows.filter(row=>new Date(row.scheduledAt).getTime()>now.getTime());
  const table=(rows:VisitorCallAppointmentView[])=>rows.length?<div className="admin-table-wrap">
    <table className="admin-table admin-responsive-table" data-call-appointment-table><thead><tr>
      <th>{t('visitor')}</th><th>{t('when')}</th><th>{t('staff')}</th><th>{t('note')}</th><th>{t('actions')}</th>
    </tr></thead><tbody>{rows.map(row=><tr key={row.id} data-call-appointment={row.id}>
      <td data-label={t('visitor')}><Link href={`/admin/leads/${row.leadId}`}>{row.name}</Link>
        <span className="admin-help">{row.visitorId}{row.classLabel?` · ${row.classLabel}`:''}</span></td>
      <td data-label={t('when')}><strong>{formatDate(row.scheduledAt,digits,language)} · {formatDigits(row.time,digits)}</strong>
        <span className="admin-help">{new Date(row.scheduledAt).getTime()<=now.getTime()?
          (row.day<today?t('overdue'):t('due')):t('upcoming')}</span></td>
      <td data-label={t('staff')}>{row.staffName||t('staffUnavailable')}</td>
      <td data-label={t('note')}>{row.note||'—'}</td>
      <td data-label={t('actions')}><div className="call-appointment-actions">
        {row.contactable?<a className="admin-mini-button" href={row.tel} data-call-appointment-dial>{t('call')} {formatDigits(row.phone,digits)}</a>
          :<span className="admin-feedback error">{t('blocked')}</span>}
        <VisitorCallAppointmentActions leadId={row.leadId} id={row.id} contactable={row.contactable}/>
      </div></td>
    </tr>)}</tbody></table>
  </div>:<p className="admin-empty">{t('empty')}</p>;
  return <><AdminSectionTabs section="visitors" role={user.role} pathname="/admin/leads/calls"/>
    <div className="admin-heading"><div><h1>{t('title')}</h1><p>{t('desc')}</p></div>
      <Link className="admin-mini-button" href="/admin/leads">{t('back')}</Link></div>
    <section className="admin-panel call-appointment-panel"><div className="admin-panel-head"><h2>{t('createTitle')}</h2></div>
      <div className="admin-panel-body"><VisitorCallAppointmentForm visitor={selected} staff={staff} today={today} actorId={String(user.id)} digits={digits} language={language}/>
        {!selected&&<Link className="admin-mini-button" href="/admin/leads">{t('openVisitors')}</Link>}
      </div></section>
    <section className="admin-panel call-appointment-panel"><div className="admin-panel-head"><h2>{t('dueTitle')}</h2>
      <span className="admin-badge pending">{formatDigits(String(due.length),digits)}</span></div>{table(due)}</section>
    <section className="admin-panel call-appointment-panel"><div className="admin-panel-head"><h2>{t('upcomingTitle')}</h2></div>{table(next)}</section>
    {recent.length>0&&<section className="admin-panel call-appointment-panel" data-call-history>
      <div className="admin-panel-head"><h2>{t('historyTitle')}</h2></div>
      <div className="admin-table-wrap"><table className="admin-table admin-responsive-table"><thead><tr>
        <th>{t('visitor')}</th><th>{t('when')}</th><th>{t('staff')}</th><th>{t('status')}</th>
      </tr></thead><tbody>{recent.map(row=><tr key={row.id}>
        <td data-label={t('visitor')}><Link href={`/admin/leads/${row.leadId}`}>{row.name}</Link></td>
        <td data-label={t('when')}>{formatDate(`${row.day}T${row.time}:00+06:00`,digits,language)} · {formatDigits(row.time,digits)}</td>
        <td data-label={t('staff')}>{row.staffName||t('staffUnavailable')}</td>
        <td data-label={t('status')}>{row.status==='done'?t('completed'):t('cancelled')}
          {row.completedBy&&<span className="admin-help">{t('by',{name:row.completedBy})}</span>}</td>
      </tr>)}</tbody></table></div>
    </section>}
    {(page>1||appointments.more)&&<nav className="call-appointment-pagination" aria-label={t('pages')}>
      {page>1&&<Link className="admin-mini-button" href={`/admin/leads/calls?page=${page-1}`}>{t('previous')}</Link>}
      <span>{t('pageNumber',{page:formatDigits(String(page),digits)})}</span>
      {appointments.more&&<Link className="admin-mini-button" href={`/admin/leads/calls?page=${page+1}`}>{t('next')}</Link>}
    </nav>}
  </>;
}
