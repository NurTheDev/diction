'use client';
import {useActionState,useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {recordDueContact,type DueContactActionState} from '@/actions/center-due-follow-ups';
import {formatDate,type Digits} from '@/lib/admin/format';
import type {DueFollowUpView} from '@/lib/center/due-follow-ups';
import {DayField} from '@/components/admin/popover';
import {showRecycleToast} from '@/components/admin/toast-bus';

const idle:DueContactActionState={status:'idle'};
export function DueFollowUpControl({studentId,contact,canWrite,digits,language,today,variant='list'}:{
  studentId:string;contact:DueFollowUpView|null;canWrite:boolean;digits:Digits;language:'bn'|'en';today:string;
  variant?:'list'|'overview';
}){
  const t=useTranslations('dues.followUp'),router=useRouter();
  // The Overview card leaves today's queue after saving. Announce success before that card unmounts.
  const submit=useCallback(async(previous:DueContactActionState,formData:FormData)=>{
    const result=await recordDueContact(previous,formData);
    if(result.status==='ok')showRecycleToast({state:{status:'ok'},success:t('saved'),error:''});
    return result;
  },[t]);
  const [state,action,pending]=useActionState(submit,idle);
  const form=useRef<HTMLFormElement>(null),dialog=useRef<HTMLDialogElement>(null),[version,setVersion]=useState(0);
  const tomorrow=new Date(Date.parse(`${today}T00:00:00Z`)+86400000).toISOString().slice(0,10);
  useEffect(()=>{
    if(state.status!=='ok')return;
    form.current?.reset();
    if(form.current)form.current.dispatchEvent(new Event('admin:form-saved',{bubbles:true}));
    setVersion(value=>value+1);
    router.refresh();
  },[state,router]);
  return <span className={`due-contact${variant==='overview'?' due-contact-overview':''}`} data-due-contact={studentId}>
    <button type="button" className={variant==='overview'?'due-followup-record-button':'admin-mini-button'}
      data-due-contact-open onClick={()=>dialog.current?.showModal()}>
      {variant==='overview'?t('recordOutcome'):contact?t(`states.${contact.state}`):t('notContacted')}
    </button>
    {variant==='list'&&contact&&<small data-due-contact-last>{t('lastContact',{date:formatDate(contact.at,digits,language)})} · {t(`outcomes.${contact.outcome}`)} · {formatDate(contact.nextDay,digits,language)}</small>}
    <dialog ref={dialog} className="admin-dialog due-contact-dialog" aria-label={t('boardTitle')}>
      <div className="due-contact-head"><h2>{t('boardTitle')}</h2><button type="button" className="admin-mini-button" onClick={()=>dialog.current?.close()}>{t('close')}</button></div>
      {contact&&<div className="due-contact-last">
        <strong>{t(`outcomes.${contact.outcome}`)} · {formatDate(contact.nextDay,digits,language)}</strong>
        <span>{t('lastContact',{date:formatDate(contact.at,digits,language)})}</span>
        {contact.note&&<p>{contact.note}</p>}
      </div>}
      {canWrite?<form ref={form} action={action} className="due-contact-form" data-due-contact-form>
        <input type="hidden" name="student" value={studentId}/>
        <label>{t('outcome')}
          <select name="outcome" className="admin-select" defaultValue="later">
            {(['promised','no_answer','disputed','later'] as const).map(key=><option key={key} value={key}>{t(`outcomes.${key}`)}</option>)}
          </select>
        </label>
        <label>{t('nextDay')}
          <DayField key={version} name="nextDay" value={tomorrow} placeholder={t('pickDay')}
            clearLabel={t('clearDay')} digits={digits} language={language}/>
        </label>
        <label>{t('note')}
          <textarea className="admin-input" name="note" maxLength={500} rows={2} placeholder={t('noteHelp')}/>
        </label>
        <p className="admin-help">{t('notPayment')}</p>
        {state.status==='ok'&&<p role="status" className="admin-feedback">{t('saved')}</p>}
        {state.status==='invalid'&&<p role="alert" className="admin-feedback error">{t('invalid')}</p>}
        {state.status==='not_due'&&<p role="alert" className="admin-feedback error">{t('notDue')}</p>}
        {state.status==='busy'&&<p role="alert" className="admin-feedback error">{t('claimBusy')}</p>}
        {state.status==='error'&&<p role="alert" className="admin-feedback error">{t('failed')}</p>}
        <button type="submit" className="admin-mini-button" disabled={pending}>{pending?t('saving'):t('save')}</button>
      </form>:<p className="admin-help">{t('readOnly')}</p>}
    </dialog>
  </span>;
}
