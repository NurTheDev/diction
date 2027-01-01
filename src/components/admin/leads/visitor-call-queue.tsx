'use client';
import {useActionState,useEffect,useState,useTransition,startTransition} from 'react';
import {useRouter,Link} from '@/i18n/navigation';
import {useTranslations} from 'next-intl';
import {classLabelText} from '@/lib/classes/class-text';
import {saveVisitorCall,writeLeadNote} from '@/actions/leads';
import {respondParentCallback} from '@/actions/parent-callback';
import type {CallbackRow} from '@/lib/portal/parent-callback';
import {sortOfficeCalls} from '@/lib/portal/office-call-sort';
import {Check,Copy,MessageCircle,Phone,StickyNote} from 'lucide-react';
import {DatePopover} from '@/components/admin/popover';
import {showRecycleToast,toastOnWrite} from '@/components/admin/recycle-toast-host';
import {shortDate} from '@/components/admin/list-dates';
import {dhakaDay} from '@/lib/admin/today';
import {formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import type {LeadPhoneView,LeadRowView} from '@/lib/leads/lead-ui';

const save=toastOnWrite(saveVisitorCall),saveNote=toastOnWrite(writeLeadNote);
const QUICK=['noAnswer','busy','thinking','visit'] as const;
/** How many calls stand open before "show more": the numbers must not hide in a box that scrolls. */
const FIRST=6;

/** The number itself is the button: a desk computer cannot dial, so it is read or copied. */
function DialNumber({phone,digits}:{phone:LeadPhoneView;digits:Digits}){
  const t=useTranslations('leads.callQueue'),tl=useTranslations('leads'),[copied,setCopied]=useState(false),shown=formatDigits(phone.number,digits);
  return <span className="vc-dial"><a href={phone.tel} data-visitor-dial data-visitor-number={phone.number}><Phone size={16} aria-hidden="true"/>{shown}</a>
    <button type="button" aria-label={t('copy',{number:shown})} title={t('copy',{number:shown})} onClick={async()=>{try{await navigator.clipboard.writeText(phone.number);setCopied(true);setTimeout(()=>setCopied(false),2000)}catch{setCopied(false)}}}>
      {copied?<Check size={16} aria-hidden="true"/>:<Copy size={16} aria-hidden="true"/>}</button>
    {phone.whatsapp&&<a href={phone.whatsapp} target="_blank" rel="noreferrer" aria-label={`${tl('whatsapp')}: ${shown}`} title={tl('whatsapp')} data-visitor-whatsapp><MessageCircle size={16} aria-hidden="true"/></a>}</span>;
}
/** Write down what was said. The call stays in the list until a result is chosen. */
function NoteForm({id,onSaved}:{id:string;onSaved:()=>void}){
  const t=useTranslations('leads.callQueue'),router=useRouter(),[text,setText]=useState(''),[state,action,pending]=useActionState(saveNote,null);
  useEffect(()=>{if(state?.status==='ok'){onSaved();router.refresh()}
  },[state]);
  return <form action={action} className="vc-note" data-visitor-note-form><input type="hidden" name="id" value={id}/>
    <label>{t('noteLabel')}<textarea name="text" rows={2} maxLength={1000} required autoFocus value={text} onChange={event=>setText(event.target.value)}/></label>
    <div>{QUICK.map(key=><button key={key} type="button" className="admin-mini-button" onClick={()=>setText(old=>old.trim()?`${old.trim()}, ${t(`quick.${key}`)}`:t(`quick.${key}`))}>{t(`quick.${key}`)}</button>)}
      <button type="submit" className="button button-navy" disabled={pending||!text.trim()}>{t('noteSave')}</button></div>
    {state?.status==='error'&&<p role="alert" className="admin-feedback error">{state.message}</p>}</form>;
}
function CallCard({row,digits,language}:{row:LeadRowView;digits:Digits;language:'bn'|'en'}){
  const t=useTranslations('leads.callQueue'),tl=useTranslations('leads'),router=useRouter();
  const [state,action,pending]=useActionState(save,null),[noting,setNoting]=useState(false);
  useEffect(()=>{if(state?.status==='ok')router.refresh();else if(state?.status==='error'&&state.message)showRecycleToast({state:{status:'error'},success:'',error:state.message})},[state,router]);
  const submit=(outcome:'interested'|'again'|'not_interested',day?:string,reason?:string)=>{
    const form=new FormData();form.set('id',row.id);form.set('outcome',outcome);
    if(day)form.set('day',day);if(reason)form.set('reason',reason);
    startTransition(()=>action(form));
  };
  return <li className="vc-card" data-visitor-call={row.id}>
    <div><strong><Link href={`/admin/leads/${row.id}`}>{row.studentName}</Link></strong> <span>{row.leadId}{row.classLabel?` · ${classLabelText(row.classLabel,(key,params)=>tl(key as 'colClass',params),digits,language)}`:''}</span>
      <small>{t('promised',{date:shortDate(row.nextFollowUp||'',digits,language)})}</small>
      {row.lastNote&&<small className="vc-last" data-visitor-last-note>{t('lastNote',{date:shortDate(dhakaDay(new Date(row.lastNote.at)),digits,language),text:row.lastNote.text})}</small>}</div>
    <div className="vc-dials">{row.phones.length?row.phones.map(phone=><DialNumber key={phone.number} phone={phone} digits={digits}/>):<span>{t('noPhone')}</span>}</div>
    <div className="vc-actions">
      <button type="button" className="admin-mini-button" aria-expanded={noting} onClick={()=>setNoting(!noting)} data-visitor-note><StickyNote size={15} aria-hidden="true"/>{t('note')}</button>
      <button type="button" className="admin-mini-button" disabled={pending} onClick={()=>submit('interested')} data-visitor-coming>{t('coming')}</button>
      <DatePopover digits={digits} language={language} label={<span className="admin-mini-button">{t('again')}</span>} onPick={day=>submit('again',day)}/>
      <details><summary className="admin-mini-button">{t('notInterested')}</summary>
        <form action={action}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="outcome" value="not_interested"/>
          <label>{t('reason')} <input name="reason" minLength={3} maxLength={200} required/></label>
          <button type="submit" className="admin-mini-button" disabled={pending}>{t('confirm')}</button>
        </form>
      </details>
    </div>
    {noting&&<NoteForm id={row.id} onSaved={()=>setNoting(false)}/>}
  </li>;
}
function ParentCallCard({row,digits,language}:{row:CallbackRow;digits:Digits;language:'bn'|'en'}){
  const pc=useTranslations('parentCallback'),router=useRouter();
  const [pending,start]=useTransition(),[error,setError]=useState(false);
  function respond(outcome:'done'|'again',day?:string){start(async()=>{const result=await respondParentCallback(row.id,outcome,day).catch(()=>({ok:false}));if(result.ok)router.refresh();else setError(true)})}
  return <li className="vc-card" data-parent-callback-call={row.id}>
    <div><strong>{row.name}</strong> <span>{pc('officeBadge')}</span>
      <small>{pc('requested',{date:shortDate(row.nextFollowUp,digits,language)})}</small>
      </div>
    <div className="vc-dials"><span className="vc-dial"><a href={`tel:${row.phone}`} data-parent-callback-dial><Phone size={16} aria-hidden="true"/>{formatDigits(row.phone,digits)}</a></span></div>
    <div className="vc-actions">
      <button type="button" className="admin-mini-button" disabled={pending} onClick={()=>respond('done')}>{pc('done')}</button>
      <DatePopover digits={digits} language={language} label={<span className="admin-mini-button">{pc('again')}</span>} onPick={day=>respond('again',day)}/>
      {error&&<span role="alert">{pc('stale')}</span>}
    </div>
  </li>;
}
export function VisitorCallQueue({rows,callbacks=[],digits,language}:{rows:LeadRowView[];callbacks?:CallbackRow[];digits:Digits;language:'bn'|'en'}){

  const t=useTranslations('leads.callQueue'),[all,setAll]=useState(false);
  const calls=sortOfficeCalls([...rows.map(row=>({kind:'visitor' as const,row,due:row.nextFollowUp||'',created:row.date})),...callbacks.map(row=>({kind:'parent' as const,row,due:row.nextFollowUp,created:row.createdAt}))]);
  return <section id="visitor-calls" className="vc-queue" data-visitor-call-queue>
    <h2>{t('title',{count:formatNumber(calls.length,digits)})}</h2>
    <p>{t('help')}</p>
    {calls.length?<ol>{(all?calls:calls.slice(0,FIRST)).map(item=>item.kind==='parent'?<ParentCallCard key={`p-${item.row.id}`} row={item.row} digits={digits} language={language}/>:<CallCard key={`v-${item.row.id}`} row={item.row} digits={digits} language={language}/>)}</ol>:<p>{t('empty')}</p>}
    {!all&&calls.length>FIRST&&<button type="button" className="admin-mini-button" onClick={()=>setAll(true)} data-visitor-calls-more>{t('more',{count:formatNumber(calls.length-FIRST,digits)})}</button>}
  </section>;
}
