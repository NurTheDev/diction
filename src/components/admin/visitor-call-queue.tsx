'use client';
import {useActionState,useEffect,startTransition} from 'react';
import {useRouter,Link} from '@/i18n/navigation';
import {useTranslations} from 'next-intl';
import {saveVisitorCall} from '@/actions/leads';
import {DatePopover} from './popover';
import {showRecycleToast,toastOnWrite} from './recycle-toast-host';
import {shortDate} from './list-dates';
import {formatNumber,type Digits} from '@/lib/admin/format';
import type {LeadRow} from '@/lib/leads/leads';
import {telHref} from '@/lib/leads/lead-phone';

const save=toastOnWrite(saveVisitorCall);
function CallCard({row,digits,language}:{row:LeadRow;digits:Digits;language:'bn'|'en'}){
  const t=useTranslations('leads.callQueue'),router=useRouter();
  const [state,action,pending]=useActionState(save,null);
  useEffect(()=>{if(state?.status==='ok')router.refresh();else if(state?.status==='error'&&state.message)showRecycleToast({state:{status:'error'},success:'',error:state.message})},[state,router]);
  const submit=(outcome:'interested'|'again'|'not_interested',day?:string,reason?:string)=>{
    const form=new FormData();form.set('id',row.id);form.set('outcome',outcome);
    if(day)form.set('day',day);if(reason)form.set('reason',reason);
    startTransition(()=>action(form));
  };
  const phone=row.phones[0]?.normalized;
  return <li className="vc-card" data-visitor-call={row.id}>
    <div><strong><Link href={`/admin/leads/${row.id}`}>{row.studentName}</Link></strong> <span>{row.leadId}{row.classLabel?` · ${row.classLabel}`:''}</span>
      <small>{t('promised',{date:shortDate(row.nextFollowUp||'',digits,language)})}</small></div>
    <div className="vc-actions">
      {phone?<a className="admin-mini-button" href={telHref(phone)} data-visitor-dial>{t('call')}</a>:<span>{t('noPhone')}</span>}
      <button type="button" className="admin-mini-button" disabled={pending} onClick={()=>submit('interested')} data-visitor-coming>{t('coming')}</button>
      <DatePopover digits={digits} language={language} label={t('again')} onPick={day=>submit('again',day)}/>
      <details><summary className="admin-mini-button">{t('notInterested')}</summary>
        <form action={action}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="outcome" value="not_interested"/>
          <label>{t('reason')} <input name="reason" minLength={3} maxLength={200} required/></label>
          <button type="submit" className="admin-mini-button" disabled={pending}>{t('confirm')}</button>
        </form>
      </details>
    </div>
  </li>;
}
export function VisitorCallQueue({rows,digits,language}:{rows:LeadRow[];digits:Digits;language:'bn'|'en'}){
  const t=useTranslations('leads.callQueue');
  return <section id="visitor-calls" className="vc-queue" data-visitor-call-queue>
    <h2>{t('title',{count:formatNumber(rows.length,digits)})}</h2>
    <p>{t('help')}</p>
    {rows.length?<ol>{rows.map(row=><CallCard key={row.id} row={row} digits={digits} language={language}/>)}</ol>:<p>{t('empty')}</p>}
  </section>;
}
