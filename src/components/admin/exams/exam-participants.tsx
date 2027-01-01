'use client';
import {shownShift} from '@/lib/classes/class-shared';
import {useActionState,useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import {individualExamResultAction,type IndividualResultState} from '@/actions/exam-participants';
import {admitExamOnly,syncExamOnlyDraft,collectExamOnlyFee,closeExamOnlyAdmission,voidExamOnlyFee,setExamOnlySmsOptOut,assignExamOnlyClass,type ExamAdmissionState} from '@/actions/exam-admissions';
import type {ExamAdmissionRow} from '@/lib/center/exam-admissions';
import type {ExamOnlyClassChoice} from '@/lib/exams/exam-only-roster';
import {ExamOnlyCohortFields} from './exam-only-cohort-fields';
import {formatNumber,type Digits} from '@/lib/admin/format';

/** Existing drafts can predate a student's registration. Repair only eligible, missing rows on request. */
export function SyncExamOnlyRoster({exam,digits}:{exam:string;digits:Digits}){
  const t=useTranslations('exams');
  const router=useRouter();
  const [state,action,pending]=useActionState<ExamAdmissionState,FormData>(syncExamOnlyDraft,{status:'idle'});
  useEffect(()=>{if(state.status==='ok')router.refresh()},[state,router]);
  return <div className="exam-only-roster-sync" data-exam-only-roster-sync>
    <p className="admin-help">{t('guest.syncHelp')}</p>
    <form action={action}><input type="hidden" name="exam" value={exam}/>
      <button type="submit" className="admin-mini-button" disabled={pending}>{t('guest.syncRoster')}</button>
    </form>
    {state.status==='ok'&&<p role="status" className="admin-feedback success">{t('guest.syncAdded',{count:formatNumber(state.added||0,digits)})}</p>}
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`guest.errors.${state.reason||'failed'}`)}</p>}
  </div>;
}

export function ExamGuestForm({exam,classes,examShift,admissions,currentMonth}:{exam:string;classes:ExamOnlyClassChoice[];examShift:string;admissions:{id:string;name:string;guardianPhone:string;plan:string;classGroup:string;examShift:string}[];currentMonth:string}){
  const t=useTranslations('exams');
  const router=useRouter();
  const [state,action,pending]=useActionState<ExamAdmissionState,FormData>(admitExamOnly,{status:'idle'});
  const [requestId,setRequestId]=useState('');
  const [plan,setPlan]=useState('one_time');
  useEffect(()=>{setRequestId(crypto.randomUUID())},[]);
  useEffect(()=>{if(state.status==='ok'){router.refresh();setRequestId(crypto.randomUUID())}},[state.status,state.id,router]);
  return <details data-exam-guest-form className="exam-send-fold"><summary>{t('guest.heading')}</summary>
    <p className="admin-help">{t('guest.help')}</p>
    <form action={action} className="admin-edit" data-exam-only-admit>
      <input type="hidden" name="exam" value={exam}/><input type="hidden" name="requestId" value={requestId}/>
      <ExamOnlyCohortFields classes={classes} initialClass={classes[0]?.id||''} examShift={examShift||undefined}/>
      <label>{t('guest.name')}<input className="admin-input" name="name" maxLength={200} required/></label>
      <label>{t('guest.phone')}<input className="admin-input" name="phone" inputMode="tel" required/></label>
      <label>{t('guest.roll')}<input className="admin-input" name="roll" maxLength={40}/></label>
      <label>{t('guest.plan')}<select className="admin-input" name="plan" value={plan} onChange={e=>setPlan(e.target.value)}>
        <option value="one_time">{t('guest.oneTime')}</option><option value="monthly">{t('guest.monthly')}</option>
      </select></label>
      <label>{t('guest.amount')}<input className="admin-input" name="amount" inputMode="numeric" required/></label>
      <label>{t('guest.startMonth')}<input className="admin-input" type="month" name="startMonth" defaultValue={currentMonth} max={currentMonth} required/></label>
      <p className="admin-help">{plan==='monthly'?t('guest.monthlyHelp'):t('guest.oneTimeHelp')}</p>
      <label className="admin-check"><input type="checkbox" name="consent" value="YES"/> {t('guest.consent')}</label>
      <button className="button button-navy" disabled={pending||!requestId}>{t('guest.add')}</button>
    </form>
    {admissions.length>0&&<form action={action} className="admin-edit" data-exam-only-join>
      <h3>{t('guest.joinHeading')}</h3><p className="admin-help">{t('guest.joinHelp')}</p>
      <input type="hidden" name="exam" value={exam}/><input type="hidden" name="requestId" value={requestId}/>
      <ExamOnlyCohortFields classes={classes} initialClass={classes[0]?.id||''} examShift={examShift||undefined}/>
      <label>{t('guest.existing')}<select className="admin-input" name="admission" required>
        <option value="">{t('guest.chooseExisting')}</option>{admissions.map(row=><option key={row.id} value={row.id}>{row.name} · {row.guardianPhone} · {t(`guest.${row.plan==='monthly'?'monthly':'oneTime'}`)}</option>)}
      </select></label>
      <label>{t('guest.roll')}<input className="admin-input" name="roll" maxLength={40}/></label>
      <button className="admin-mini-button" disabled={pending||!requestId}>{t('guest.join')}</button>
    </form>}
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`guest.errors.${state.reason||'invalid'}`)}</p>}
    {state.status==='ok'&&<p role="status" className="admin-feedback success">{t('guest.added')}</p>}
  </details>;
}

function VoidExamReceipt({id}:{id:string}){
  const t=useTranslations('exams');const router=useRouter();
  const [state,action,pending]=useActionState<ExamAdmissionState,FormData>(voidExamOnlyFee,{status:'idle'});
  useEffect(()=>{if(state.status==='ok')router.refresh()},[state.status,router]);
  return <details className="exam-fee-void"><summary>{t('guest.voidReceipt')}</summary>
    <form action={action}><input type="hidden" name="payment" value={id}/>
      <label>{t('guest.voidReason')}<input className="admin-input" name="reason" minLength={3} maxLength={500} required/></label>
      <label className="admin-check"><input type="checkbox" name="confirm" value="YES" required/> {t('guest.voidConfirm')}</label>
      <button className="admin-mini-button" disabled={pending}>{t('guest.voidReceipt')}</button>
    </form>
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`guest.errors.${state.reason||'failed'}`)}</p>}
  </details>;
}

function ExamOnlyConsent({id,optOut}:{id:string;optOut:boolean}){
  const t=useTranslations('exams');const router=useRouter();
  const [state,action,pending]=useActionState<ExamAdmissionState,FormData>(setExamOnlySmsOptOut,{status:'idle'});
  useEffect(()=>{if(state.status==='ok')router.refresh()},[state.status,state.id,router]);
  return <form action={action} className="exam-only-consent"><input type="hidden" name="admission" value={id}/>
    <input type="hidden" name="optOut" value={optOut?'NO':'YES'}/>
    <span className="admin-help">{t(optOut?'guest.smsOff':'guest.smsOn')}</span>
    <button className="admin-mini-button" disabled={pending}>{t(optOut?'guest.enableSms':'guest.disableSms')}</button>
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t('guest.errors.failed')}</p>}
  </form>;
}

function ExamOnlyClassEditor({row,classes}:{row:ExamAdmissionRow;classes:ExamOnlyClassChoice[]}){
  const t=useTranslations('exams');const router=useRouter();
  const [state,action,pending]=useActionState<ExamAdmissionState,FormData>(assignExamOnlyClass,{status:'idle'});
  const [open,setOpen]=useState(false),[name,setName]=useState(row.name),[phone,setPhone]=useState(row.guardianPhone);
  useEffect(()=>{setName(row.name);setPhone(row.guardianPhone)},[row.name,row.guardianPhone]);
  useEffect(()=>{if(state.status==='ok'){setOpen(false);router.refresh()}},[state.status,state.id,router]);
  return <details className="exam-only-cohort-editor" data-exam-only-cohort-editor open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="admin-mini-button" role="button">{open?t('guest.cancelEdit'):t('guest.edit')}</summary>
    <div className="exam-fee-edit-body">
      <p className="admin-help">{t('guest.cohortHelp')}</p>
      <form action={action} className="admin-edit">
        <input type="hidden" name="admission" value={row.id}/>
        <label>{t('guest.name')}<input className="admin-input" name="name" value={name} onChange={e=>setName(e.target.value)} maxLength={200} required/></label>
        <label>{t('guest.phone')}<input className="admin-input" name="phone" value={phone} onChange={e=>setPhone(e.target.value)} inputMode="tel" required/></label>
        <ExamOnlyCohortFields classes={classes} initialClass={row.classGroup} initialShift={row.examShift} initialGroup={row.group}/>
        <button className="button button-navy" disabled={pending||!classes.length}>{t('guest.saveDetails')}</button>
      </form>
      <p className="admin-help">{t('guest.feeEditHelp')}</p>
      {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`guest.errors.${state.reason||'failed'}`)}</p>}
    </div>
  </details>;
}

function ExamFeeRow({row,digits,currentMonth,canCollect,canSms,classes=[]}:{row:ExamAdmissionRow;digits:Digits;currentMonth:string;canCollect:boolean;canSms:boolean;classes?:ExamOnlyClassChoice[]}){
  const t=useTranslations('exams');
  const router=useRouter();
  const [payment,collect,pending]=useActionState<ExamAdmissionState,FormData>(collectExamOnlyFee,{status:'idle'});
  const [closing,close,closingPending]=useActionState<ExamAdmissionState,FormData>(closeExamOnlyAdmission,{status:'idle'});
  const [requestId,setRequestId]=useState('');
  const [payMonth,setPayMonth]=useState(currentMonth);
  const [payAmount,setPayAmount]=useState('');
  const [receiptNumber,setReceiptNumber]=useState('');
  useEffect(()=>{setRequestId(crypto.randomUUID())},[]);
  // An action result resets native form controls even on refusal. Keep the operator's amount,
  // month and physical receipt number in state until the payment actually succeeds.
  useEffect(()=>{if(payment.status==='ok'){
    router.refresh();setRequestId(crypto.randomUUID());setPayMonth(currentMonth);setPayAmount('');setReceiptNumber('');
  }},[payment.status,payment.receipt,currentMonth,router]);
  useEffect(()=>{if(closing.status==='ok')router.refresh()},[closing.status,router]);
  return <article className="exam-fee-row" data-exam-fee-row={row.id}>
    <div className="exam-fee-overview">
      <div className="exam-fee-topline">
        <div className="exam-fee-person"><div className="exam-fee-name"><strong>{row.name}</strong><span className="exam-only-badge">{t('guest.badge')}</span></div>
          <p className="admin-help">{row.guardianPhone} · {t(row.plan==='monthly'?'guest.monthly':'guest.oneTime')} · {t('guest.amount')}: {formatNumber(row.amount,digits)}</p></div>
        {canCollect&&classes.length>0&&<ExamOnlyClassEditor row={row} classes={classes}/>}
      </div>
      <p className="admin-help exam-fee-cohort" data-exam-only-cohort>{t('guest.class')}: {classes.find(group=>group.id===row.classGroup)?.name||t('guest.unassigned')}{row.examShift?` · ${shownShift(row.examShift)}`:''}</p>
      <dl className="exam-fee-metrics">
        <div><dt>{t('guest.charged')}</dt><dd>{formatNumber(row.charged,digits)}</dd></div>
        <div><dt>{t('guest.paid')}</dt><dd>{formatNumber(row.paid,digits)}</dd></div>
        <div><dt>{t('guest.due')}</dt><dd>{formatNumber(row.due,digits)}</dd></div>
      </dl>
      {row.status==='closed'&&<p className="admin-help">{t('guest.closed')}</p>}
      {canSms&&<ExamOnlyConsent id={row.id} optOut={row.smsOptOut}/>}
    </div>
    {row.plan==='monthly'&&<details className="exam-fee-breakdown"><summary>{t('guest.monthBreakdown')}</summary><ul>
      {row.months.map(item=><li key={item.month}>{item.month}: {t('guest.charged')} {formatNumber(item.charge,digits)}, {t('guest.paid')} {formatNumber(item.paid,digits)}, {t('guest.due')} {formatNumber(item.due,digits)}</li>)}
    </ul></details>}
    {canCollect&&<form action={collect} className="exam-fee-pay" data-exam-fee-pay>
      <input type="hidden" name="admission" value={row.id}/><input type="hidden" name="requestId" value={requestId}/>
      <strong className="exam-fee-section-title">{t('guest.recordPayment')}</strong>
      {row.plan==='monthly'?<label>{t('guest.payMonth')}<input className="admin-input" type="month" name="month" value={payMonth} onChange={e=>setPayMonth(e.target.value)} min={row.startMonth} required/></label>:<input type="hidden" name="month" value=""/>}
      <label>{t('guest.payAmount')}<input className="admin-input" name="amount" inputMode="numeric" value={payAmount} onChange={e=>setPayAmount(e.target.value)} required/></label>
      <label>{t('guest.receiptNumber')}<input className="admin-input" name="receiptNo" type="text" autoComplete="off" maxLength={40} value={receiptNumber} onChange={e=>setReceiptNumber(e.target.value)} required data-exam-receipt-no/></label>
      <button className="admin-mini-button" disabled={pending||!requestId}>{t('guest.collect')}</button>
      <p className="admin-help exam-fee-pay-hint">{t('guest.receiptHelp')}</p>
    </form>}
    {payment.status==='ok'&&<p role="status">{t('guest.receipt')}: <strong>{payment.receipt}</strong></p>}
    {payment.status==='error'&&<p role="alert" className="admin-feedback error">{t(`guest.errors.${payment.reason||'failed'}`)}</p>}
    {row.payments.length>0&&<details className="exam-fee-receipts"><summary>{t('guest.receipts')}</summary><ul>{row.payments.map(item=><li key={item.id}>
      {item.receiptNo} · {item.paidOn} · {item.month||t('guest.oneTime')} · {formatNumber(item.amount,digits)}
      {item.status==='void'?` · ${t('guest.voided')}`:canCollect&&<VoidExamReceipt id={item.id}/>}
    </li>)}</ul></details>}
    {canCollect&&row.status==='active'&&row.plan==='monthly'&&<details className="exam-fee-close"><summary>{t('guest.stopHeading')}</summary>
      <p className="admin-help">{t('guest.stopHelp')}</p>
      <form action={close}><input type="hidden" name="admission" value={row.id}/>
        <label>{t('guest.stopMonth')}<input className="admin-input" type="month" name="stopMonth" defaultValue={currentMonth} min={row.startMonth} required/></label>
        <label className="admin-check"><input type="checkbox" name="confirm" value="YES" required/> {t('guest.stopConfirm')}</label>
        <button className="admin-mini-button" disabled={closingPending}>{t('guest.stop')}</button>
      </form>
      {closing.status==='error'&&<p role="alert" className="admin-feedback error">{t(`guest.errors.${closing.reason||'failed'}`)}</p>}
    </details>}
  </article>;
}

export function ExamFeePanel({rows,digits,currentMonth,canCollect,canSms=false,showDirectoryLink=true,classes=[]}:{rows:ExamAdmissionRow[];digits:Digits;currentMonth:string;canCollect:boolean;canSms?:boolean;showDirectoryLink?:boolean;classes?:ExamOnlyClassChoice[]}){
  const t=useTranslations('exams');
  return <section className="admin-panel" data-exam-only-fees>
    <div className="admin-panel-head"><h2>{t('guest.feeHeading')}</h2>{showDirectoryLink&&<Link href="/admin/center-exams/exam-only" className="admin-mini-button">{t('guest.directory')}</Link>}</div>
    <div className="admin-panel-body"><p className="admin-help">{t('guest.feeHelp')}</p>
      {rows.length>0&&<p className="admin-help" data-exam-fee-totals>{t('guest.totalCollected')}: {formatNumber(rows.reduce((sum,row)=>sum+row.paid,0),digits)} · {t('guest.totalDue')}: {formatNumber(rows.reduce((sum,row)=>sum+row.due,0),digits)}</p>}
      {rows.length?rows.map(row=><ExamFeeRow key={row.id} row={row} digits={digits} currentMonth={currentMonth} canCollect={canCollect} canSms={canSms} classes={classes}/>):<p className="admin-help">{t('guest.noAdmission')}</p>}
    </div>
  </section>;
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
        <p className="admin-help">{t('individual.phone',{phone:state.phone||''})} · {t('individual.smsSplit',{count:state.smsCount||0})} · {t('individual.pushSplit',{count:state.pushCount||0})} · {t('individual.cost',{cost:String(state.cost??0)})}</p>
        {state.quiet&&<p className="admin-help">{t('individual.quiet')}</p>}
        {!!state.pushCount&&!state.pushConfigured&&<p role="alert" className="admin-feedback error">{t('errors.smsPreviewRequired')}</p>}
        {state.status!=='sent'&&<>
          <input type="hidden" name="requestId" value={state.requestId||''}/>
          <input type="hidden" name="approval" value={state.approval||''}/>
          <input type="hidden" name="previewMessage" value={state.message||''}/>
          <input type="hidden" name="previewBody" value={state.body||''}/>
          <input type="hidden" name="previewStudent" value={state.studentId||''}/>
          <label className="admin-check"><input type="checkbox" checked={resend} onChange={e=>setResend(e.target.checked)}/> {t('individual.resend')}</label>
          <input type="hidden" name="resend" value={resend?'YES':'NO'}/>
          <label className="admin-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> {t('individual.confirm')}</label>
          <input type="hidden" name="confirm" value={confirmed?'YES':'NO'}/>
          <button type="submit" name="mode" value="send" className="button button-navy" disabled={pending||!confirmed||!!state.pushCount&&!state.pushConfigured} data-individual-send>{t('individual.send')}</button>
        </>}
      </div>}
    </form>
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`individual.errors.${state.reason||'invalid'}`)}</p>}
    {state.status==='sent'&&<p role="status" className="admin-feedback success">{t('individual.sent',{status:t(`individual.delivery.${state.delivery==='queued'?'queued':state.delivery==='failed'?'failed':'done'}`)})} {state.batchId&&<Link href={`/admin/sms?batch=${state.batchId}`}>{t('results.proofLink')}</Link>}</p>}
  </div>;
}
