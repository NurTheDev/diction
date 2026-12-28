'use client';
import {useActionState,useEffect,useState,useTransition,startTransition} from 'react';
import {useRouter,Link} from '@/i18n/navigation';
import {useTranslations} from 'next-intl';
import {classLabelText} from '@/lib/classes/class-text';
import {saveVisitorCall} from '@/actions/leads';
import {respondParentCallback} from '@/actions/parent-callback';
import type {CallbackRow} from '@/lib/portal/parent-callback';
import {sortOfficeCalls} from '@/lib/portal/office-call-sort';
import {CallNumbers} from './call-numbers';
import {DatePopover} from './popover';
import {showRecycleToast,toastOnWrite} from './recycle-toast-host';
import {shortDate} from './list-dates';
import {formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import type {LeadRowView} from '@/lib/leads/lead-ui';

const save=toastOnWrite(saveVisitorCall);
function CallCard({row,digits,language}:{row:LeadRowView;digits:Digits;language:'bn'|'en'}){
  const t=useTranslations('leads.callQueue'),tl=useTranslations('leads'),router=useRouter();
  const [state,action,pending]=useActionState(save,null);
  useEffect(()=>{if(state?.status==='ok')router.refresh();else if(state?.status==='error'&&state.message)showRecycleToast({state:{status:'error'},success:'',error:state.message})},[state,router]);
  const submit=(outcome:'interested'|'again'|'not_interested',day?:string,reason?:string)=>{
    const form=new FormData();form.set('id',row.id);form.set('outcome',outcome);
    if(day)form.set('day',day);if(reason)form.set('reason',reason);
    startTransition(()=>action(form));
  };
  const phone=row.phones[0]?.tel;
  return <li className="vc-card" data-visitor-call={row.id}>
    <div><strong><Link href={`/admin/leads/${row.id}`}>{row.studentName}</Link></strong> <span>{row.leadId}{row.classLabel?` · ${classLabelText(row.classLabel,(key,params)=>tl(key as 'colClass',params),digits,language)}`:''}</span>
      <small>{t('promised',{date:shortDate(row.nextFollowUp||'',digits,language)})}</small>
      {row.phones.length>0&&<CallNumbers phones={row.phones} digits={digits} label={tl('whatsapp')}/>}</div>
    <div className="vc-actions">
      {phone?<a className="admin-mini-button" href={phone} data-visitor-dial>{t('call')}</a>:<span>{t('noPhone')}</span>}
      <button type="button" className="admin-mini-button" disabled={pending} onClick={()=>submit('interested')} data-visitor-coming>{t('coming')}</button>
      <DatePopover digits={digits} language={language} label={<span className="admin-mini-button">{t('again')}</span>} onPick={day=>submit('again',day)}/>
      <details><summary className="admin-mini-button">{t('notInterested')}</summary>
        <form action={action}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="outcome" value="not_interested"/>
          <label>{t('reason')} <input name="reason" minLength={3} maxLength={200} required/></label>
          <button type="submit" className="admin-mini-button" disabled={pending}>{t('confirm')}</button>
        </form>
      </details>
    </div>
  </li>;
}
function ParentCallCard({row,digits,language}:{row:CallbackRow;digits:Digits;language:'bn'|'en'}){
  const pc=useTranslations('parentCallback'),router=useRouter();
  const [pending,start]=useTransition(),[error,setError]=useState(false);
  function respond(outcome:'done'|'again',day?:string){start(async()=>{const result=await respondParentCallback(row.id,outcome,day).catch(()=>({ok:false}));if(result.ok)router.refresh();else setError(true)})}
  return <li className="vc-card" data-parent-callback-call={row.id}>
    <div><strong>{row.name}</strong> <span>{pc('officeBadge')}</span>
      <small>{pc('requested',{date:shortDate(row.nextFollowUp,digits,language)})}</small>
      <span className="vc-numbers"><span className="vc-number"><a href={`tel:${row.phone}`}>{formatDigits(row.phone,digits)}</a></span></span></div>
    <div className="vc-actions">
      <a className="admin-mini-button" href={`tel:${row.phone}`} data-parent-callback-dial>{pc('call')}</a>
      <button type="button" className="admin-mini-button" disabled={pending} onClick={()=>respond('done')}>{pc('done')}</button>
      <DatePopover digits={digits} language={language} label={<span className="admin-mini-button">{pc('again')}</span>} onPick={day=>respond('again',day)}/>
      {error&&<span role="alert">{pc('stale')}</span>}
    </div>
  </li>;
}
export function VisitorCallQueue({rows,callbacks=[],digits,language}:{rows:LeadRowView[];callbacks?:CallbackRow[];digits:Digits;language:'bn'|'en'}){

  const t=useTranslations('leads.callQueue');
  const calls=sortOfficeCalls([...rows.map(row=>({kind:'visitor' as const,row,due:row.nextFollowUp||'',created:row.date})),...callbacks.map(row=>({kind:'parent' as const,row,due:row.nextFollowUp,created:row.createdAt}))]);
  return <section id="visitor-calls" className="vc-queue" data-visitor-call-queue>
    <h2>{t('title',{count:formatNumber(calls.length,digits)})}</h2>
    <p>{t('help')}</p>
    {calls.length?<ol>{calls.map(item=>item.kind==='parent'?<ParentCallCard key={`p-${item.row.id}`} row={item.row} digits={digits} language={language}/>:<CallCard key={`v-${item.row.id}`} row={item.row} digits={digits} language={language}/>)}</ol>:<p>{t('empty')}</p>}
  </section>;
}
