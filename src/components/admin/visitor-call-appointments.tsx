'use client';

import {useActionState,useEffect,useState,useTransition} from 'react';
import {useRouter} from '@/i18n/navigation';
import {useTranslations} from 'next-intl';
import {DayField} from '@/components/admin/popover';
import type {Digits} from '@/lib/admin/format';
import {scheduleVisitorCall,updateVisitorCall,type VisitorCallState} from '@/actions/lead-calls';

export function VisitorCallAppointmentForm({visitor,staff,today,actorId,digits,language}:{
  visitor:{id:string;name:string;visitorId:string;phone:string;contactable:boolean;pending:boolean}|null;
  staff:{id:string;name:string}[];today:string;actorId:string;digits:Digits;language:'bn'|'en';
}){
  const t=useTranslations('leads.callAppointments'),router=useRouter();
  const [state,action,pending]=useActionState<VisitorCallState,FormData>(scheduleVisitorCall,{status:'idle',message:''});
  const [day,setDay]=useState('');
  useEffect(()=>{if(state.status==='ok')router.refresh()},[state,router]);
  if(!visitor)return <p className="admin-help" data-call-pick-visitor>{t('pickVisitor')}</p>;
  return <div data-call-visitor="">
    <p className="call-appointment-person"><strong>{visitor.name}</strong> · {visitor.visitorId}</p>
    {(!visitor.contactable||visitor.pending)&&<p className="admin-feedback error" role="alert">
      {visitor.pending?t('errors.pending'):!visitor.phone?t('errors.noPhone'):t('errors.blocked')}</p>}
    {visitor.contactable&&!visitor.pending&&<form action={action} className="call-appointment-form" data-call-appointment-form>
      <input type="hidden" name="leadId" value={visitor.id}/>
      <label>{t('day')}<DayField name="day" value="" min={today} placeholder={t('pickDay')} clearLabel={t('clearDay')}
        digits={digits} language={language} onChange={setDay}/></label>
      <label>{t('time')}<input className="admin-input" type="time" name="time" required/></label>
      <label>{t('staff')}<select className="admin-select" name="staffId" defaultValue={staff.some(user=>user.id===actorId)?actorId:''} required>
        <option value="">{t('chooseStaff')}</option>
        {staff.map(user=><option key={user.id} value={user.id}>{user.name}</option>)}
      </select></label>
      <label className="call-appointment-wide">{t('note')}<textarea className="admin-input" name="note" maxLength={500} rows={3}/></label>
      <p className="admin-help call-appointment-wide">{t('timezone')}</p>
      <div className="call-appointment-wide call-appointment-actions"><button type="submit" className="button button-navy"
        disabled={pending||!staff.length||!day} data-call-appointment-save>{pending?t('saving'):t('save')}</button></div>
    </form>}
    {state.status!=='idle'&&<p className={`admin-feedback ${state.status==='error'?'error':'success'}`}
      role={state.status==='error'?'alert':'status'}>{state.message}</p>}
  </div>;
}

export function VisitorCallAppointmentActions({leadId,id,contactable}:{leadId:string;id:string;contactable:boolean}){
  const t=useTranslations('leads.callAppointments'),router=useRouter();
  const [busy,start]=useTransition(),[message,setMessage]=useState('');
  const submit=(kind:'done'|'cancelled')=>{
    if(kind==='cancelled'&&!window.confirm(t('cancelConfirm')))return;
    start(async()=>{
      const reply=await updateVisitorCall(leadId,id,kind).catch(()=>({status:'error',message:t('errors.failed')}));
      setMessage(reply.message);
      if(reply.status==='ok')router.refresh();
    });
  };
  return <div className="call-appointment-actions" data-call-appointment-actions>
    {contactable&&<button type="button" className="button button-navy" disabled={busy} onClick={()=>submit('done')}>{t('done')}</button>}
    <button type="button" className="admin-mini-button" disabled={busy} onClick={()=>submit('cancelled')}>{t('cancel')}</button>
    {message&&<span role="status" className="admin-help">{message}</span>}
  </div>;
}
