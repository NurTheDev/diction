'use client';
import {useEffect} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from '@/i18n/navigation';
import type {TrialState} from '@/actions/lead-trial';

/** The one answer line of every trial form. */
export function TrialResult({state}:{state:TrialState}){
  const t=useTranslations('trialProgram');
  return state.status==='idle'?null:<p role="status" className={`admin-feedback ${state.status==='error'?'error':''}`}>{t(state.status==='ok'?'saved':`errors.${state.code||'unavailable'}`)}</p>;
}
export function TrialReload({state}:{state:TrialState}){
  const router=useRouter();
  useEffect(()=>{if(state.status==='ok')router.refresh()},[state,router]);
  return null;
}
