'use client';
import {useActionState} from 'react';
import {useTranslations} from 'next-intl';
import {submitTrialFeedback,type TrialState} from '@/actions/lead-trial';
const initial:TrialState={status:'idle'};
export function TrialFeedbackForm({token,date}:{token:string;date:string}){
  const t=useTranslations('trialProgram');const [state,action,pending]=useActionState(submitTrialFeedback,initial);
  if(state.status==='ok')return <p role="status" className="admin-feedback">{t('feedbackThanks')}</p>;
  return <form action={action} className="trial-form">
    <input type="hidden" name="token" value={token}/><input type="hidden" name="date" value={date}/>
    <label>{t('respondent')}<select name="respondent" className="admin-select" required defaultValue=""><option value="" disabled>{t('choose')}</option><option value="student">{t('student')}</option><option value="guardian">{t('guardian')}</option></select></label>
    <label>{t('enjoyed')}<select name="liked" className="admin-select" required defaultValue=""><option value="" disabled>{t('choose')}</option><option value="yes">{t('liked')}</option><option value="no">{t('notLiked')}</option></select></label>
    <label>{t('comment')}<textarea name="comment" className="admin-textarea" maxLength={500}/></label>
    <button type="submit" className="button button-navy" disabled={pending}>{t('sendFeedback')}</button>
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`errors.${state.code||'unavailable'}`)}</p>}
  </form>;
}
