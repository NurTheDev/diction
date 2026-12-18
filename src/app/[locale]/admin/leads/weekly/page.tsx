import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {requireAdminPage} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatNumber} from '@/lib/admin/format';
import {lastCompletedVisitorWeek,visitorWeek,weeklyVisitorReport} from '@/lib/leads/weekly-report';
import {LEAD_SOURCES} from '@/lib/leads/vocab';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
export const dynamic='force-dynamic';
/** No mail or paid SMS: an owner can open any completed Sat–Fri window. */
export default async function WeeklyVisitors({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{week?:string}>}){
 const admin=await requireAdminPage();
 const [{locale},query,t,digits]=await Promise.all([params,searchParams,getTranslations('leads.weekly'),dashboardDigits(admin.id)]);
 const selected=query.week&&visitorWeek(query.week)?query.week:lastCompletedVisitorWeek().start;
 const report=await weeklyVisitorReport(selected);
 const language=locale==='en'?'en':'bn';
 const name=(source:string)=>t(`source.${(LEAD_SOURCES as readonly string[]).includes(source)?source:'other'}`);
 const prev=new Date(Date.parse(`${report.start}T00:00:00Z`)-7*86400000).toISOString().slice(0,10);
 const next=new Date(Date.parse(`${report.start}T00:00:00Z`)+7*86400000).toISOString().slice(0,10);
 return <><AdminSectionTabs section="visitors" role={admin.role} pathname="/admin/leads/weekly"/>
  <div className="admin-heading"><div><Link className="admin-mini-button" href="/admin/leads/funnel">← {t('back')}</Link>
   <h1>{t('title')}</h1><p>{t('desc')}</p></div></div>
  <div className="admin-panel" data-weekly-visitors>
   <div className="admin-panel-body">
    <div className="admin-heading-actions"><Link className="admin-mini-button" href={`/admin/leads/weekly?week=${prev}`}>{t('previous')}</Link>
      <strong data-weekly-range={`${report.start}:${report.end}`}>{formatDate(report.start,digits,language)} — {formatDate(report.end,digits,language)}</strong>
      {visitorWeek(next)&&<Link className="admin-mini-button" href={`/admin/leads/weekly?week=${next}`}>{t('next')}</Link>}</div>
    <p className="admin-help">{t('rangeNote')}</p>
    <div className="admin-kpis"><div className="admin-kpi"><span>{t('newVisitors')}</span><strong data-weekly-new={report.newVisitors}>{formatNumber(report.newVisitors,digits)}</strong></div>
      <div className="admin-kpi"><span>{t('admitted')}</span><strong data-weekly-admitted={report.admitted}>{formatNumber(report.admitted,digits)}</strong></div></div>
    <h2>{t('sources')}</h2><p>{report.best?t('best',{source:name(report.best)}):t('noneBest')}</p>
    <div className="admin-table-wrap"><table className="admin-table" data-weekly-sources><thead><tr><th>{t('sourceHeading')}</th><th>{t('newVisitors')}</th><th>{t('admitted')}</th></tr></thead>
      <tbody>{report.rows.map(row=><tr key={row.source} data-weekly-source={row.source}><th scope="row">{name(row.source)}</th><td>{formatNumber(row.newVisitors,digits)}</td><td>{formatNumber(row.admitted,digits)}</td></tr>)}</tbody></table></div>
    <p className="admin-help">{t('definitions')}</p>
   </div>
  </div>
 </>;
}
