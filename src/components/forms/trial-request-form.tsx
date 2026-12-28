'use client';
import {TAUGHT_GRADES} from '@/lib/classes/class-catalog';
import {useState,useTransition} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {submitTrialRequest} from '@/actions/intake';
import {ErrorMessage,Success} from './shared';
export function TrialRequestForm({grade}:{grade?:string}){
  const t=useTranslations('forms.trialRequest');
  const number=new Intl.NumberFormat(useLocale()==='en'?'en':'bn-BD');
  const [pending,start]=useTransition();
  const [error,setError]=useState<string|null>(null);
  const [reference,setReference]=useState('');
  if(reference)return <Success title={t('successTitle')} description={t('successDesc')} reference={reference}/>;
  return <form className="form-card trial-shell" onSubmit={event=>{
    event.preventDefault();const form=event.currentTarget;
    if(!form.reportValidity())return;
    const data=new FormData(form);setError(null);
    start(async()=>{const result=await submitTrialRequest({studentName:data.get('studentName'),phone:data.get('phone'),
      grade:data.get('grade'),note:data.get('note'),consent:data.get('consent')==='on'});
      if(result.ok)setReference(result.reference);else setError(result.error);
    });
  }}>
    <h2>{t('title')}</h2><p className="form-intro">{t('help')}</p>
    <div className="form-grid">
      <div className="field full"><label htmlFor="trial-request-name">{t('name')} *</label><input id="trial-request-name" name="studentName" required minLength={2} maxLength={120}/></div>
      <div className="field"><label htmlFor="trial-request-phone">{t('phone')} *</label><input id="trial-request-phone" name="phone" type="tel" required pattern="(?:01[3-9][0-9]{8}|[+]8801[3-9][0-9]{8}|8801[3-9][0-9]{8})" placeholder="01XXXXXXXXX"/></div>
      <div className="field"><label htmlFor="trial-request-grade">{t('grade')} *</label><select id="trial-request-grade" name="grade" required defaultValue={grade||''}>
        <option value="" disabled>{t('gradePick')}</option>
        {TAUGHT_GRADES.map(n=><option key={n} value={n}>{number.format(Number(n))}</option>)}
      </select></div>
      <div className="field full"><label htmlFor="trial-request-note">{t('note')}</label><textarea id="trial-request-note" name="note" maxLength={500}/></div>
    </div>
    <label className="consent-check"><input type="checkbox" name="consent" required/><span>{t('consent')} *</span></label>
    <ErrorMessage code={error}/><div className="form-actions"><button className="button button-red push" disabled={pending}>{pending?t('sending'):t('submit')}</button></div>
  </form>;
}
