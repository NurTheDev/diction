'use client';
import {useEffect,useRef,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {familyCashDraft,collectFamilyCash} from '@/actions/center-family-cash';
import type {FamilyDraft} from '@/lib/center/family-cash';
import {BanglaDate} from '@/components/admin/bangla-date';
import {formatDigits} from '@/lib/admin/format';
import {monthNames,type MonthTable} from '@/lib/admin/months';
import {nextReceipt} from '@/lib/center/collect-list';

type Line={student:string;year:number;month:number;amount:string;discount:string;due:number};
const ascii=(s:string)=>s.replace(/[\u09e6-\u09ef]/g,c=>String(c.charCodeAt(0)-0x09e6)).trim();
const receiptKey='diction-center-last-receipt';
export function FamilyCollection({studentId,today,onSaved}:{studentId:string;today:string;onSaved:()=>void}){
 const t=useTranslations('familyCash'),common=useTranslations('common'),en=useLocale()==='en',currency=common('currency');
 const months=monthNames(common.raw('months') as MonthTable),money=(n:number)=>new Intl.NumberFormat(en?'en-IN':'bn-BD').format(n),dg=(s:string|number)=>formatDigits(String(s),en?'en':'bn');
 const [draft,setDraft]=useState<FamilyDraft|null>(null),[lines,setLines]=useState<Line[]>([]),[opened,setOpened]=useState(false),[loading,setLoading]=useState(true),[empty,setEmpty]=useState(false),[receipt,setReceipt]=useState(''),[date,setDate]=useState(today),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState<{batchId:string;checkCode:string;replayed:boolean;total:number}|null>(null);
 const lock=useRef(false);
 useEffect(()=>{let cancelled=false;void familyCashDraft(studentId).then(d=>{if(cancelled)return;setDraft(d);setLines(d.members.flatMap(m=>m.months.map(x=>({student:m.id,year:x.year,month:x.month,amount:String(x.due),discount:'',due:x.due}))));try{setReceipt(nextReceipt(localStorage.getItem(receiptKey)))}catch{}setLoading(false)}).catch(()=>{if(!cancelled){setEmpty(true);setLoading(false)}});return()=>{cancelled=true}},[studentId]);
 const update=(key:string,field:'amount'|'discount',value:string)=>{setLines(old=>old.map(l=>`${l.student}:${l.year}:${l.month}`===key?{...l,[field]:value}:l));setError('')};
 const active=lines.filter(l=>l.amount.trim()!==''),gross=active.reduce((sum,l)=>sum+(Number(ascii(l.amount))||0),0),deduction=active.reduce((sum,l)=>sum+(Number(ascii(l.discount))||0),0),net=gross-deduction;
 const title=(l:Line)=>`${months[l.month-1]} ${dg(l.year)}`,lineKey=(l:Line)=>`${l.student}:${l.year}:${l.month}`;
 const errorText=(code:string)=>({INVALID_RECEIPT:t('invalidReceipt'),FUTURE_PAYMENT_DATE:t('futureDate'),FAMILY_CHANGED:t('changed'),MONTH_UNAVAILABLE:t('changed'),NO_FAMILY_DUES:t('changed'),INVALID_PAYMENT:t('invalidLines'),DISCOUNT_TOO_HIGH:t('invalidLines'),REQUEST_ID_CONFLICT:t('changed'),INVALID_FAMILY:t('changed')} as Record<string,string>)[code]||t('saveFailed');
 async function save(e:React.FormEvent){e.preventDefault();if(lock.current||!draft)return;
  const amounts=active.map(l=>({...l,amount:Number(ascii(l.amount)),discount:l.discount.trim()?Number(ascii(l.discount)):0}));
  if(!/^\d+$/.test(ascii(receipt))){setError(t('invalidReceipt'));return}
  if(new Set(amounts.map(l=>l.student)).size<2){setError(t('needTwo'));return}
  if(amounts.length>120||amounts.some(l=>!Number.isSafeInteger(l.amount)||l.amount<1||l.amount>l.due||!Number.isSafeInteger(l.discount)||l.discount<0||l.discount>=l.amount)){setError(t('invalidLines'));return}
  if(!Number.isSafeInteger(net)||net<=0){setError(t('invalidLines'));return}
  const data={student:studentId,receiptNo:ascii(receipt),paidOn:date,lines:amounts.map(({student,year,month,amount,discount})=>({student,year,month,amount,discount}))};
  const payload=JSON.stringify(data);let requestId=crypto.randomUUID();try{const prior=JSON.parse(sessionStorage.getItem('diction-family-cash-request')||'null');if(prior?.payload===payload&&typeof prior.id==='string')requestId=prior.id;sessionStorage.setItem('diction-family-cash-request',JSON.stringify({id:requestId,payload}))}catch{}
  lock.current=true;setBusy(true);setError('');try{const result=await collectFamilyCash({...data,requestId});if(result.status==='error'){setError(errorText(result.message));return}setSaved(result);try{localStorage.setItem(receiptKey,ascii(receipt))}catch{}onSaved()}catch{setError(t('saveFailed'))}finally{lock.current=false;setBusy(false)}
 }
 if(loading)return <p>{t('loading')}</p>;
 if(!draft)return empty?<p role="note">{t('noFamilyDues')}</p>:null;
 return <section className="family-collection" data-family-collection>
  <button type="button" className="admin-mini-button" onClick={()=>setOpened(x=>!x)} aria-expanded={opened}>{t('offer',{count:dg(draft.members.length),amount:`${currency}${money(draft.total)}`})}</button>
  {opened&&<>
   <p>{t('help')}</p>
   {saved?<div className="daily-success" role="status" data-family-saved><strong>{t('saved',{amount:`${currency}${money(saved.total)}`})}</strong><p>{t('receipt')} {dg(receipt)} · {t('code')} {saved.checkCode} {saved.replayed?t('replayed'):''}</p><button type="button" onClick={()=>window.print()}>{t('print')}</button></div>:
   <form onSubmit={e=>void save(e)} noValidate>
    {draft.members.map(m=>{const chosen=active.filter(l=>l.student===m.id);return <fieldset key={m.id} className="family-child"><legend>{m.name} · {dg(m.studentId)}</legend>
     {lines.filter(l=>l.student===m.id).map(l=>{const key=lineKey(l);return <div className="family-line" key={key}>
      <label><input type="checkbox" checked={l.amount!==''} onChange={e=>update(key,'amount',e.target.checked?String(l.due):'')}/> {title(l)} · {t('due')} {currency}{money(l.due)}</label>
      {l.amount!==''&&<><label>{t('amount')} <input className="admin-input" inputMode="numeric" value={l.amount} onChange={e=>update(key,'amount',e.target.value)} aria-label={`${m.name} ${title(l)} ${t('amount')}`}/></label><label>{t('discount')} <input className="admin-input" inputMode="numeric" value={l.discount} onChange={e=>update(key,'discount',e.target.value)} aria-label={`${m.name} ${title(l)} ${t('discount')}`}/></label></>}
     </div>})}
     {draft.percent>0&&chosen.length>0&&<button type="button" className="admin-mini-button" onClick={()=>{setLines(old=>old.map(l=>l.student===m.id&&l.amount!==''?{...l,discount:String(Math.floor(Number(ascii(l.amount))*draft.percent/100))}:l));setError('')}}>{t('applySuggestion',{percent:dg(draft.percent)})}</button>}
    </fieldset>})}
    <div className="daily-payment-details"><label>{t('receipt')} <input className="admin-input" inputMode="numeric" value={receipt} onChange={e=>{setReceipt(e.target.value);setError('')}}/></label><label>{t('date')} <BanglaDate value={date} onChange={setDate} required/></label></div>
    <p data-family-total>{t('gross')} {currency}{money(gross)} · {t('discount')} {currency}{money(deduction)} · <strong>{t('cash')} {currency}{money(net)}</strong></p>
    {error&&<p role="alert" className="admin-feedback error">{error}</p>}
    <button className="button button-navy" disabled={busy}>{busy?t('saving'):t('save')}</button>
   </form>}
   {saved&&<div className="daily-print" data-family-print><img src="/brand/logo.png" alt="Diction"/><h1>{t('printTitle')}</h1><p>{t('receipt')} {dg(receipt)} · {dg(date)}</p>
    {draft.members.map(m=>{const rows=active.filter(l=>l.student===m.id);return rows.length?<div key={m.id} className="family-print-child"><h2>{m.name} · {dg(m.studentId)}</h2>{rows.map(l=><p key={lineKey(l)}>{title(l)} · {currency}{money(Number(ascii(l.amount)))}{Number(ascii(l.discount))>0?` · ${t('discount')} ${currency}${money(Number(ascii(l.discount)))}`:''}</p>)}</div>:null})}
    <strong>{t('cash')} {currency}{money(saved.total)}</strong><p>{t('code')} {saved.checkCode}</p><p>{t('verify',{url:`${typeof window==='undefined'?'':window.location.host}/${en?'en':'bn'}/verify`})}</p>
   </div>}
  </>}
 </section>
}
