import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {dhakaDay} from '@/lib/admin/today';
import {Lead} from '@/models/Lead';
import {LeadTrial} from '@/models/LeadTrial';

/** Dashboard work queue: the final class day has arrived, but nobody has made a final decision,
 * or staff marked the trial ready and the actual student has not been enrolled yet. No phone or
 * feedback text travels to the Overview. The reminder disappears after decline/enrollment. */
export async function TrialReviewNotice({digits}:{digits:Digits}){
  const t=await getTranslations('trialProgram');
  const today=dhakaDay();
  const due={$or:[{status:'ready'},{status:'active',$expr:{$lt:[{$arrayElemAt:['$days.date',-1]},today]}}]};
  try{
    const [count,rows]=await Promise.all([
      LeadTrial.countDocuments(due),
      LeadTrial.find(due).select('lead days.date status').sort({updatedAt:1}).limit(8).lean<{_id:unknown;lead:unknown;status:'active'|'ready';days:{date:string}[]}[]>(),
    ]);
    if(!count)return null;
    const leads=await Lead.find({_id:{$in:rows.map(row=>row.lead)}}).select('studentName leadId').lean<{_id:unknown;studentName:string;leadId:string}[]>();
    const people=new Map(leads.map(person=>[String(person._id),person]));
    return <section className="trial-review-notice" aria-label={t('reviewTitle')} data-trial-review="">
      <div className="trial-review-head"><div><h2>{t('reviewTitle')}</h2><p>{t('reviewIntro',{count:formatNumber(count,digits)})}</p></div><Link className="admin-mini-button" href="/admin/leads">{t('reviewVisitors')}</Link></div>
      <ul>{rows.map(row=>{const person=people.get(String(row.lead));return person?<li key={String(row._id)}><div><strong>{person.studentName}</strong><span>{person.leadId} · {t(row.status==='ready'?'reviewAwaitingAdmission':'reviewNeedsDecision')} · {row.days.at(-1)?.date}</span></div><Link className="admin-mini-button" href={`/admin/leads/${person._id}/trial`}>{t('reviewOpen')}</Link></li>:null})}</ul>
      {count>rows.length&&<p className="admin-help">{t('reviewRemaining',{count:formatNumber(count-rows.length,digits)})}</p>}
    </section>;
  }catch{return <section className="trial-review-notice" role="alert">{t('reviewUnavailable')}</section>}
}
