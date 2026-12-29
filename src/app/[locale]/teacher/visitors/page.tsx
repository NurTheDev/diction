import {redirect} from 'next/navigation';
import {NextIntlClientProvider} from 'next-intl';
import {getMessages,getTranslations} from 'next-intl/server';
import {pickedMessages} from '@/i18n/client-namespaces';
import {Link} from '@/i18n/navigation';
import {PortalHero} from '@/components/portal/learner';
import {TeacherVisitorCard} from '@/components/portal/teacher-visitors';
import {classLabelText} from '@/lib/classes/class-text';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatNumber} from '@/lib/admin/format';
import {pageNumber} from '@/lib/admin/helpers';
import {getPortalUser} from '@/lib/portal-guard';
import {teacherVisitorMode} from '@/lib/leads/visitor-teachers';
import {rowView,statusLabel} from '@/lib/leads/lead-ui';
import {listLeads,visitorCallQueue,type LeadRow} from '@/lib/leads/leads';
export const dynamic='force-dynamic';

/** The visitors a teacher was asked to call: today's calls first, then everybody still open. */
export default async function TeacherVisitors({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{view?:string;q?:string;page?:string}>}){
  const [{locale},query]=await Promise.all([params,searchParams]);
  const user=await getPortalUser('teacher');
  if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/visitors`);
  const mode=await teacherVisitorMode(user);
  if(mode==='none')redirect(`/${locale}/teacher`);
  const all=query.view==='all',q=(query.q||'').trim().slice(0,80),language=locale==='en'?'en':'bn',page=pageNumber(query.page);
  const [t,tl,digits,due,list]=await Promise.all([getTranslations('teacherVisitors'),getTranslations('leads'),dashboardDigits(user.id),
    visitorCallQueue(),all?listLeads({q,page,perPage:20}):null]);
  const rows:LeadRow[]=list?list.rows:due;
  const view=(source:LeadRow)=>{
    const row=rowView(source);
    return {id:row.id,name:row.studentName,due:row.nextFollowUp||'',status:statusLabel(tl,row.status),note:row.lastNote?.text||'',
      meta:[row.leadId,row.classLabel&&classLabelText(row.classLabel,(key,values)=>tl(key as 'colClass',values),digits,language),row.guardianName,row.school].filter(Boolean).join(' · '),
      dueText:row.nextFollowUp?t('promised',{date:formatDate(row.nextFollowUp,digits,language)}):'',phones:row.contactable?row.phones:[]};
  };
  const href=(n:number)=>`/teacher/visitors?${new URLSearchParams({view:'all',...(q?{q}:{}),page:String(n)})}`;
  return <NextIntlClientProvider messages={pickedMessages(await getMessages(),['teacherVisitors','common'])}>
    <PortalHero title={t('title')} name={user.name}/>
    <section className="portal-area"><div className="wrap portal-container" data-teacher-visitors={mode}>
      <p>{t('intro')}</p>
      <nav className="tv-tabs" aria-label={t('title')}>
        <Link href="/teacher/visitors" aria-current={all?undefined:'page'}>{t('today')} <b>{formatNumber(due.length,digits)}</b></Link>
        <Link href="/teacher/visitors?view=all" aria-current={all?'page':undefined}>{t('all')}</Link>
      </nav>
      {all&&<form method="get" className="tv-search"><input type="hidden" name="view" value="all"/>
        <input className="admin-input" type="search" name="q" defaultValue={list?.refusedPhone?'':q} placeholder={t('search')} aria-label={t('search')}/>
        <button className="admin-mini-button">{t('find')}</button></form>}
      {list?.refusedPhone&&<p className="admin-feedback error" role="status">{t('nameOnly')}</p>}
      <section className="vc-queue vc-queue--open">
        {rows.length?<ol>{rows.map(row=><TeacherVisitorCard key={`${row.id}:${row.nextFollowUp||''}:${row.status}`} row={view(row)} write={mode==='write'&&row.contactable} digits={digits} language={language}/>)}</ol>
          :<p>{t(all?'noneFound':'noneToday')}</p>}
      </section>
      {list&&list.pages>1&&<nav className="visitor-pages" aria-label={t('pages')}>
        {list.page>1&&<Link className="admin-mini-button" href={href(list.page-1)}>{t('previous')}</Link>}
        <span>{formatNumber(list.page,digits)} / {formatNumber(list.pages,digits)}</span>
        {list.page<list.pages&&<Link className="admin-mini-button" href={href(list.page+1)}>{t('next')}</Link>}
      </nav>}
    </div></section>
  </NextIntlClientProvider>;
}
