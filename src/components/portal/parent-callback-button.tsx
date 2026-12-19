'use client';
import {useState,useTransition} from 'react';
import {useTranslations} from 'next-intl';
import {askParentCallback} from '@/actions/parent-callback';
export function ParentCallbackButton({pending:initialPending}:{pending:boolean}){
  const t=useTranslations('parentCallback');
  const [pending,setPending]=useState(initialPending),[error,setError]=useState(false),[busy,start]=useTransition();
  return <div className="parent-callback-request" data-parent-callback>
    <button type="button" disabled={pending||busy} onClick={()=>start(async()=>{try{const result=await askParentCallback();if(result.status==='unavailable')setError(true);else{setPending(true);setError(false)}}catch{setError(true)}})}>{pending?t('pending'):busy?t('sending'):t('button')}</button>
    {error&&<p role="alert">{t('unavailable')}</p>}
    {!pending&&<small>{t('help')}</small>}
  </div>;
}
