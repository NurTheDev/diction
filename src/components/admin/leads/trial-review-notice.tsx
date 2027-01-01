import {Link} from '@/i18n/navigation';
import {getLocale,getTranslations} from 'next-intl/server';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {dhakaDay} from '@/lib/admin/today';
import {mayAdmit} from '@/lib/leads/may-admit';
import {OPEN_TRIAL,trialReviewDue} from '@/lib/leads/trial-program-rules';
import {Lead} from '@/models/Lead';
import {LeadTrial} from '@/models/LeadTrial';
import {shortDate} from '@/components/admin/list-dates';

const SHOWN=8;
type Row={_id:unknown;lead:unknown;days:{date:string;present:boolean|null}[]};

/** Overview: who is in a trial class today, then whose trial is over and waits for a yes or no.
 *  No phone or feedback text travels here. A row leaves after admission or "not interested". */
export async function TrialReviewNotice({digits}:{digits:Digits}){
  const [t,locale,may]=await Promise.all([getTranslations('trialProgram'),getLocale(),mayAdmit('')]);
  const today=dhakaDay(),language=locale==='en'?'en' as const:'bn' as const;
  try{
    const open=await LeadTrial.find({status:{$in:OPEN_TRIAL},student:null}).select('lead days.date days.present').sort({updatedAt:1}).limit(300).lean<Row[]>();
    const people=new Map((await Lead.find({_id:{$in:open.map(row=>row.lead)}}).select('studentName leadId').lean<{_id:unknown;studentName:string;leadId:string}[]>())
      .map(person=>[String(person._id),person]));
    const rows=open.filter(row=>people.has(String(row.lead)));
    const inClass=rows.filter(row=>row.days.some(day=>day.date===today)),due=rows.filter(row=>trialReviewDue(row.days,today));
    if(!inClass.length&&!due.length)return null;
    const list=(items:Row[],title:string,line:(row:Row)=>string,name:string)=>items.length?<div data-trial-list={name}>
      <h3>{title}</h3>
      <ul>{items.slice(0,SHOWN).map(row=>{const person=people.get(String(row.lead))!;return <li key={String(row._id)}>
        <div><strong>{person.studentName}</strong><span>{person.leadId} · {line(row)}</span></div>
        <span className="trial-review-actions">
          <Link className="admin-mini-button" href={`/admin/leads/${person._id}/trial`}>{t('reviewOpen')}</Link>
          {may.trial&&<Link className="admin-mini-button" href={`/admin/students?new=1&lead=${person._id}`}>{t('enroll')}</Link>}
        </span></li>})}</ul>
      {items.length>SHOWN&&<p className="admin-help">{t('reviewRemaining',{count:formatNumber(items.length-SHOWN,digits)})}</p>}
    </div>:null;
    return <section className="trial-review-notice" aria-label={t('reviewTitle')} data-trial-review="">
      <div className="trial-review-head"><h2>{t('reviewTitle')}</h2><Link className="admin-mini-button" href="/admin/leads">{t('reviewVisitors')}</Link></div>
      {list(inClass,t('reviewToday',{count:formatNumber(inClass.length,digits)}),row=>{
        const mark=row.days.find(day=>day.date===today)?.present;return t(mark===true?'present':mark===false?'absent':'unmarked')},'today')}
      {list(due,t('reviewDue',{count:formatNumber(due.length,digits)}),row=>t('reviewLastDay',{date:shortDate(row.days.at(-1)!.date,digits,language)}),'due')}
    </section>;
  }catch{return <section className="trial-review-notice" role="alert">{t('reviewUnavailable')}</section>}
}
