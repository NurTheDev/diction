'use client';
import {useActionState,useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {recordDueFamilyContact,type DueContactActionState} from '@/actions/center-due-follow-ups';
import {formatDate,formatNumber,type Digits} from '@/lib/admin/format';
import type {DueFollowUpBoardPerson} from '@/lib/center/due-follow-ups';
import {DayField} from '@/components/admin/popover';
import {showRecycleToast} from '@/components/admin/toast-bus';

const idle:DueContactActionState={status:'idle'};
/** One form for a shared phone, but NO automatic selection: each student's debt is separate. */
export function DueFamilyFollowUpControl({members,phone,digits,language,today}:{
  members:DueFollowUpBoardPerson[];phone:string;digits:Digits;language:'bn'|'en';today:string;
}){
  const t=useTranslations('dues.followUp'),c=useTranslations('common'),router=useRouter();
  const submit=useCallback(async(previous:DueContactActionState,form:FormData)=>{
    const result=await recordDueFamilyContact(previous,form);
    if(result.status==='ok')showRecycleToast({state:{status:'ok'},success:t('saved'),error:''});
    return result;
  },[t]);
  const [state,action,pending]=useActionState(submit,idle);
  const dialog=useRef<HTMLDialogElement>(null),form=useRef<HTMLFormElement>(null),[version,setVersion]=useState(0);
  const tomorrow=new Date(Date.parse(`${today}T00:00:00Z`)+86400000).toISOString().slice(0,10);
  useEffect(()=>{
    if(state.status!=='ok')return;
    form.current?.reset();
    if(form.current)form.current.dispatchEvent(new Event('admin:form-saved',{bubbles:true}));
    setVersion(value=>value+1);
    router.refresh();
  },[state,router]);
  return <span className="due-contact due-contact-overview" data-due-family-control>
    <button type="button" className="due-followup-record-button" data-due-family-open onClick={()=>dialog.current?.showModal()}>{t('recordOutcome')}</button>
    <dialog ref={dialog} className="admin-dialog due-contact-dialog due-family-dialog" aria-label={t('familyTitle')}>
      <div className="due-contact-head"><h2>{t('familyTitle')}</h2><button type="button" className="admin-mini-button" onClick={()=>dialog.current?.close()}>{t('close')}</button></div>
      <p className="admin-help">{t('familyHelp',{phone})}</p>
      <form ref={form} action={action} className="due-contact-form" data-due-family-form>
        <fieldset className="due-family-select"><legend>{t('chooseStudents')}</legend>
          {members.map(member=><label key={member.id} className="due-family-choice">
            <input type="checkbox" name="students" value={member.id}/>
            <span><strong>{member.name}</strong><small>{c('currency')}{formatNumber(member.total,digits)} · {t(member.state==='new'&&!member.contact?'notContacted':`states.${member.state}`)}
              {member.contact&&<> · {t('lastContact',{date:formatDate(member.contact.at,digits,language)})} · {t(`outcomes.${member.contact.outcome}`)}</>}
            </small></span>
          </label>)}
        </fieldset>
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
        {state.status==='invalid'&&<p role="alert" className="admin-feedback error">{t('familyInvalid')}</p>}
        {state.status==='not_due'&&<p role="alert" className="admin-feedback error">{t('familyNotDue')}</p>}
        {state.status==='busy'&&<p role="alert" className="admin-feedback error">{t('claimBusy')}</p>}
        {state.status==='error'&&<p role="alert" className="admin-feedback error">{t('failed')}</p>}
        <button type="submit" className="admin-mini-button" disabled={pending}>{pending?t('saving'):t('save')}</button>
      </form>
    </dialog>
  </span>;
}
