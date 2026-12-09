'use client';
import {useActionState,useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import {addExamParticipant,individualExamResultAction,type GuestState,type IndividualResultState} from '@/actions/exam-participants';

export function ExamGuestForm({exam,classes}:{exam:string;classes:{id:string;name:string}[]}){
  const t=useTranslations('exams');
  const router=useRouter();
  const [state,action,pending]=useActionState<GuestState,FormData>(addExamParticipant,{status:'idle'});
  useEffect(()=>{if(state.status==='ok')router.refresh()},[state.status,router]);
  return <details data-exam-guest-form className="exam-send-fold"><summary>{t('guest.heading')}</summary>
    <p className="admin-help">{t('guest.help')}</p>
    <form action={action} className="admin-edit">
      <input type="hidden" name="exam" value={exam}/>
      <label>{t('guest.class')}<select className="admin-input" name="classGroup" required>{classes.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
      <label>{t('guest.name')}<input className="admin-input" name="name" maxLength={200} required/></label>
      <label>{t('guest.phone')}<input className="admin-input" name="phone" inputMode="tel" required/></label>
      <label>{t('guest.roll')}<input className="admin-input" name="roll" maxLength={40}/></label>
      <label className="admin-check"><input type="checkbox" name="consent" value="YES" required/> {t('guest.consent')}</label>
      <button className="button button-navy" disabled={pending}>{t('guest.add')}</button>
      {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`guest.errors.${state.reason||'invalid'}`)}</p>}
      {state.status==='ok'&&<p role="status" className="admin-feedback success">{t('guest.added')}</p>}
    </form>
  </details>;
}

export function IndividualResultSend({exam,students,body,selectedStudent}:{exam:string;students:{id:string;name:string}[];body:string;selectedStudent?:string}){
  const t=useTranslations('exams');
  const [text,setText]=useState(body);
  const [student,setStudent]=useState(selectedStudent||students[0]?.id||'');
  const [confirmed,setConfirmed]=useState(false);
  const [resend,setResend]=useState(false);
  const [state,action,pending]=useActionState<IndividualResultState,FormData>(individualExamResultAction,{status:'idle'});
  const current=state.studentId===student&&state.body===text&&!!state.message;
  return <div className="exam-individual-send" data-exam-individual-send>
    <h3>{t('individual.heading')}</h3><p className="admin-help">{t('individual.help')}</p>
    <form action={action} className="admin-edit">
      <input type="hidden" name="exam" value={exam}/>
      <label>{t('individual.student')}<select className="admin-input" name="student" value={student} onChange={e=>{setStudent(e.target.value);setConfirmed(false)}} required>
        {students.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
      <label>{t('individual.body')}<textarea className="admin-input" name="body" value={text} onChange={e=>{setText(e.target.value);setConfirmed(false)}} maxLength={600} rows={4}/></label>
      <button type="submit" name="mode" value="preview" className="admin-mini-button" disabled={pending||!student||!text.trim()} data-individual-preview>{t('individual.preview')}</button>
      {current&&<div className="exam-sms-sample" data-individual-message>
        <strong>{t('individual.previewHeading')}</strong><p className="exam-sms-sample-body">{state.message}</p>
        <p className="admin-help">{t('individual.phone',{phone:state.phone||''})} · {t('individual.cost',{cost:String(state.cost??0)})}</p>
        {state.quiet&&<p className="admin-help">{t('individual.quiet')}</p>}
        {state.status!=='sent'&&<>
          <input type="hidden" name="requestId" value={state.requestId||''}/>
          <input type="hidden" name="previewMessage" value={state.message||''}/>
          <input type="hidden" name="previewBody" value={state.body||''}/>
          <input type="hidden" name="previewStudent" value={state.studentId||''}/>
          <label className="admin-check"><input type="checkbox" checked={resend} onChange={e=>setResend(e.target.checked)}/> {t('individual.resend')}</label>
          <input type="hidden" name="resend" value={resend?'YES':'NO'}/>
          <label className="admin-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> {t('individual.confirm')}</label>
          <input type="hidden" name="confirm" value={confirmed?'YES':'NO'}/>
          <button type="submit" name="mode" value="send" className="button button-navy" disabled={pending||!confirmed} data-individual-send>{t('individual.send')}</button>
        </>}
      </div>}
    </form>
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`individual.errors.${state.reason||'invalid'}`)}</p>}
    {state.status==='sent'&&<p role="status" className="admin-feedback success">{t('individual.sent',{status:t(`individual.delivery.${state.delivery==='queued'?'queued':state.delivery==='failed'?'failed':'done'}`)})} <Link href={`/admin/sms?batch=${state.batchId}`}>{t('results.proofLink')}</Link></p>}
  </div>;
}
