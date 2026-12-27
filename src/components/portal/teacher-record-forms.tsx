'use client';
import {DayInput} from '@/components/admin/popover';
import {useActionState,useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import {collectTeacherPayment,saveTeacherContact,type TeacherRecordState} from '@/actions/teacher-records';
const idle:TeacherRecordState={status:'idle'};

export function TeacherContactForm({student,en}:{student:{id:string;revision:number;guardianName:string;guardianPhone:string;address:string;notes:string};en:boolean}){
  const [state,action,pending]=useActionState(saveTeacherContact,idle);
  const t=useTranslations('teacherRecords');
  return <form action={action} className="tr-form" key={`${student.id}:${student.revision}`}><input type="hidden" name="id" value={student.id}/><input type="hidden" name="revision" value={student.revision}/>
    <label>{t('guardianName')}<input name="guardianName" maxLength={120} defaultValue={student.guardianName}/></label>
    <label>{t('guardianPhone')}<input name="guardianPhone" required inputMode="tel" defaultValue={student.guardianPhone}/></label>
    <label>{t('address')}<input name="address" maxLength={500} defaultValue={student.address}/></label>
    <label>{t('notes')}<textarea name="notes" maxLength={3000} defaultValue={student.notes}/></label>
    <button className="button button-navy" disabled={pending}>{pending?'…':t('saveContact')}</button>
    {state.status!=='idle'&&<p role="status">{t(state.status==='ok'?'saved':state.status==='denied'?'denied':'invalid')}</p>}
  </form>;
}
export function TeacherPaymentForm({id,en,year,today,initialRequestId}:{id:string;en:boolean;year:number;today:string;initialRequestId:string}){
  const [state,action,pending]=useActionState(collectTeacherPayment,idle);
  const t=useTranslations('teacherRecords');
  const [requestId,setRequestId]=useState(initialRequestId);
  useEffect(()=>{if(state.status==='ok')setRequestId(crypto.randomUUID())},[state]);
  return <form action={action} className="tr-form" key={id}><input type="hidden" name="id" value={id}/><input type="hidden" name="requestId" value={requestId}/>
    <label>{t('year')}<input name="year" type="number" min="1900" max="2200" defaultValue={year} required/></label>
    <label>{t('month')}<select name="month" defaultValue={Number(today.slice(5,7))} required>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}</select></label>
    <label>{t('amount')}<input name="amount" type="number" min="1" max="100000000" required/></label>
    <label>{t('receipt')}<input name="receiptNo" inputMode="numeric" pattern="[0-9]+" required/></label>
    <label>{t('date')}<DayInput name="paidOn" max={today} defaultValue={today} required/></label>
    <label>{t('note')}<input name="note" maxLength={1000}/></label>
    <button className="button button-navy" disabled={pending}>{pending?'…':t('savePayment')}</button>
    {state.status!=='idle'&&<p role="status">{t(state.status==='ok'?'saved':state.status==='denied'?'denied':'invalid')}</p>}
  </form>;
}
