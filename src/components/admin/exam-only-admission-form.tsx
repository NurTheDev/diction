'use client';

import {useActionState,useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import {createExamOnlyAdmission,type ExamAdmissionState} from '@/actions/exam-admissions';
import {ExamOnlyCohortFields} from './exam-only-cohort-fields';
import type {ExamOnlyClassChoice} from '@/lib/exams/exam-only-roster';

/** Standalone intake intentionally has its own client boundary, separate from the exam detail tools. */
export function ExamOnlyAdmissionForm({currentMonth,classes}:{currentMonth:string;classes:ExamOnlyClassChoice[]}){
  const t=useTranslations('exams');
  const [state,action,pending]=useActionState<ExamAdmissionState,FormData>(createExamOnlyAdmission,{status:'idle'});
  const [requestId,setRequestId]=useState('');
  const [plan,setPlan]=useState('one_time');
  useEffect(()=>{setRequestId(crypto.randomUUID())},[]);
  if(state.status==='ok')return <div className="admin-panel-body" data-exam-only-created>
    <p role="status" className="admin-feedback success">{t('guest.standaloneSaved')}</p>
    <p className="admin-help">{t('guest.standaloneNext')}</p>
    <div className="exam-workspace-links"><Link className="button button-navy" href="/admin/center-exams/exam-only">{t('guest.directory')}</Link>
      <Link className="admin-mini-button" href="/admin/center-exams">{t('detail.crumbExams')}</Link></div>
  </div>;
  return <form action={action} className="admin-edit admin-panel-body" data-exam-only-create>
    <input type="hidden" name="requestId" value={requestId}/>
    <p className="admin-help">{t('guest.standaloneHelp')}</p>
    <ExamOnlyCohortFields classes={classes}/>
    <label>{t('guest.name')}<input className="admin-input" name="name" maxLength={200} required/></label>
    <label>{t('guest.phone')}<input className="admin-input" name="phone" inputMode="tel" required/></label>
    <label>{t('guest.plan')}<select className="admin-input" name="plan" value={plan} onChange={e=>setPlan(e.target.value)}>
      <option value="one_time">{t('guest.oneTime')}</option><option value="monthly">{t('guest.monthly')}</option>
    </select></label>
    <label>{t('guest.amount')}<input className="admin-input" name="amount" inputMode="numeric" required/></label>
    <label>{t('guest.startMonth')}<input className="admin-input" type="month" name="startMonth" defaultValue={currentMonth} max={currentMonth} required/></label>
    <p className="admin-help">{plan==='monthly'?t('guest.monthlyHelp'):t('guest.oneTimeHelp')}</p>
    <label className="admin-check"><input type="checkbox" name="consent" value="YES"/> {t('guest.consent')}</label>
    <button className="button button-navy" disabled={pending||!requestId||!classes.length}>{t('guest.createStandalone')}</button>
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`guest.errors.${state.reason||'failed'}`)}</p>}
  </form>;
}
