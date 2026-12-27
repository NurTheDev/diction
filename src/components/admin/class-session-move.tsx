'use client';
import {useState,useTransition} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {Link,useRouter} from '@/i18n/navigation';
import {previewSessionMove,saveSessionMove,undoSessionMove,type SessionReply} from '@/actions/center-session-move';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {isNextClass} from '@/lib/classes/class-catalog';

type Choice={id:string;name:string;year:number;active:boolean;fee:number;free:boolean;key:string|null};
export function ClassSessionMove({classes,today,digits}:{classes:Choice[];today:string;digits:Digits}){
 const t=useTranslations('center.sessionMove'),locale=useLocale(),router=useRouter();
 const [source,setSource]=useState(''),[target,setTarget]=useState(''),[month,setMonth]=useState(''),[reason,setReason]=useState('');
 const [selected,setSelected]=useState<string[]|null>(null),[preview,setPreview]=useState<SessionReply|null>(null);
 const [confirmed,setConfirmed]=useState(false),[batch,setBatch]=useState(''),[message,setMessage]=useState('');
 const [busy,start]=useTransition();
 const from=classes.find(c=>c.id===source),to=classes.find(c=>c.id===target);
 const options=classes.filter(c=>c.active&&c.id!==source&&c.year===(from?.year||0)+1);
 const suggested=from&&!target?options.find(c=>isNextClass(from,c)):undefined;
 const pickTarget=(id:string)=>{const c=classes.find(x=>x.id===id);setTarget(id);
  setMonth(c?(today>`${c.year}-01`?today:`${c.year}-01`):'');setSelected(null);setPreview(null);invalidate()};
 /* One class fits next year: it is chosen, and staff can still change it. */
 const pickSource=(id:string)=>{const source=classes.find(c=>c.id===id);setSource(id);
  const next=source?classes.filter(c=>c.active&&isNextClass(source,c)):[];pickTarget(next.length===1?next[0].id:'')};
 const invalidate=()=>{setConfirmed(false);setMessage('')};
 const form=()=>{const f=new FormData();f.set('source',source);f.set('target',target);f.set('month',month);f.set('reason',reason);f.set('locale',locale);
  if(selected===null)f.set('defaultAll','1');else f.set('selected',JSON.stringify(selected));return f};
 const error=(status:SessionReply['status'])=>t(status==='blocked'?'blocked':status==='invalid'?'invalid':status==='stale'?'stale':'error');
 return <details className="admin-panel center-class-box" data-session-move>
  <summary><strong>{t('title')}</strong></summary><div className="admin-panel-body">
   <p className="admin-help">{t('help')}</p>
   <form onSubmit={event=>{event.preventDefault();start(async()=>{
    setConfirmed(false);setMessage('');try{const result=await previewSessionMove(form());setPreview(result);
      if(result.rows){setSelected(result.rows.filter(row=>row.selected).map(row=>row.id));setConfirmed(result.status==='ok')}
      if(result.status!=='ok')setMessage(error(result.status));
    }catch{setMessage(t('error'))}
   })}}>
    <div className="center-form-grid">
     <label>{t('source')}<select required value={source} data-session-source onChange={e=>pickSource(e.target.value)}>
      <option value="">{t('choose')}</option>{classes.filter(c=>c.active&&classes.some(next=>next.active&&next.year===c.year+1)).map(c=><option key={c.id} value={c.id}>{c.name} · {formatNumber(c.year,digits)}</option>)}
     </select></label>
     <label>{t('target')}<select required value={target} data-session-target onChange={e=>pickTarget(e.target.value)}>
      <option value="">{t('choose')}</option>{options.map(c=><option key={c.id} value={c.id}>{c.name} · {formatNumber(c.year,digits)} · {c.free?t('free'):c.fee?formatNumber(c.fee,digits):t('unpriced')}</option>)}
     </select>{suggested&&<button type="button" className="admin-mini-button" data-session-suggested onClick={()=>pickTarget(suggested.id)}>
       {t('suggested',{name:`${suggested.name} · ${formatNumber(suggested.year,digits)}`})}</button>}</label>
     <label>{t('month')}<input required data-session-month type="month" value={month} min={to?`${to.year}-01`>today?`${to.year}-01`:today:today} max={to?`${to.year}-12`:undefined}
       onChange={e=>{setMonth(e.target.value);invalidate()}}/></label>
     <label>{t('reason')}<input required data-session-reason type="text" minLength={3} maxLength={500} value={reason} onChange={e=>{setReason(e.target.value);invalidate()}}/></label>
    </div>
    {source&&!options.length&&<p className="admin-help">{t('noTarget')}</p>}
    <button type="submit" className="button button-navy" disabled={busy||!options.length} data-session-preview>{t('preview')}</button>
   </form>
   {message&&<p role="status" data-session-message>{message}</p>}
   {batch&&<p data-session-saved><Link href={`/admin/classes/session/${batch}`}>{t('viewUndo')}</Link></p>}
   {preview?.rows&&<div data-session-results>
    <p><strong>{t('count',{count:formatNumber(selected?.length||0,digits)})}</strong> · {t('targetFee',{fee:formatNumber(to?.free?0:to?.fee||0,digits)})}</p>
    <p className="admin-help">{t('scope')}</p>
    <div className="admin-table-wrap"><table className="admin-table admin-responsive-table"><thead><tr><th>{t('include')}</th><th>{t('student')}</th><th>{t('before')}</th><th>{t('after')}</th><th>{t('effective')}</th><th>{t('review')}</th></tr></thead><tbody>
     {preview.rows.map(r=><tr key={r.id} data-session-student={r.studentId}>
      <td data-label={t('include')}><input type="checkbox" aria-label={`${t('include')} ${r.name}`} checked={selected?.includes(r.id)||false} onChange={e=>{const list=e.target.checked?[...(selected||[]),r.id]:(selected||[]).filter(id=>id!==r.id);setSelected(list);invalidate()}}/></td>
      <td data-label={t('student')}>{r.name} · {r.studentId} · {r.status==='on_hold'?t('held'):t('active')}</td>
      <td data-label={t('before')}>{formatNumber(r.before,digits)}</td><td data-label={t('after')}>{formatNumber(r.after,digits)}</td><td data-label={t('effective')}>{r.from.year}-{String(r.from.month).padStart(2,'0')}</td>
      <td data-label={t('review')}>{r.paidMonth?t('paid',{month:r.paidMonth}):r.futureClassPlan?t('plannedClass'):r.replacedFees.length?t('replaced',{count:formatNumber(r.replacedFees.length,digits)}):'—'}</td>
     </tr>)}
    </tbody></table></div>
    {!confirmed&&<p className="admin-help">{t('again')}</p>}
    {confirmed&&selected?.length&&<button className="button button-navy" type="button" data-session-save disabled={busy}
     onClick={()=>start(async()=>{const f=form();f.set('token',preview.token||'');try{const result=await saveSessionMove(f);
      setConfirmed(false);setMessage(result.status==='ok'?t('saved'):error(result.status));
      if(result.status==='ok'&&result.batchId){setBatch(result.batchId);setPreview(null);router.refresh()}
     }catch{setConfirmed(false);setMessage(t('error'))}})}>{t('save')}</button>}
   </div>}
  </div>
 </details>;
}

export function UndoSessionButton({id}:{id:string}){
 const t=useTranslations('center.sessionMove'),router=useRouter();const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 return <div data-session-undo><button className="button button-navy" disabled={busy} onClick={async()=>{
  setBusy(true);setMessage('');
  try{const result=await undoSessionMove(id);setMessage(t(result.status==='ok'?'undone':result.status==='expired'?'expired':result.status==='review'?'reviewNeeded':'error'));
   if(result.status==='ok')router.refresh();
  }catch{setMessage(t('error'))}finally{setBusy(false)}
 }}>{t('undo')}</button>{message&&<p role="status" data-session-undo-message>{message}</p>}</div>;
}
