'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {Phone} from 'lucide-react';
import {claimDueCall,renewDueCall,releaseDueCall} from '@/actions/center-due-follow-ups';
import {formatDigits,type Digits} from '@/lib/admin/format';
import type {DueCallClaimView} from '@/lib/center/due-call-claims';
import {phoneContactLinks} from '@/lib/center/phone';

/** Manual links and outcome forms become available only after an atomic claim. */
export function DueCallClaimControl({studentId,phone,digits,claim,actorId,actorName,children}:{
  studentId:string;phone:string;digits:Digits;claim:DueCallClaimView|null;
  actorId:string|null;actorName:string;children:ReactNode;
}){
  const t=useTranslations('dues.followUp'),listT=useTranslations('dues.list'),router=useRouter();
  const [current,setCurrent]=useState(claim),[pending,setPending]=useState(false);
  const [error,setError]=useState<'busy'|'failed'|'lost'|'renewFailed'|null>(null);
  // Keep the first server render deterministic; begin the clock after hydration.
  const [clock,setClock]=useState(0);
  useEffect(()=>setCurrent(claim),[claim]);
  useEffect(()=>{
    if(!current)return;
    setClock(Date.now());
    const timer=setInterval(()=>setClock(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[current?.expiresAt]);
  useEffect(()=>{
    const timer=setInterval(()=>{if(document.visibilityState==='visible')router.refresh()},30000);
    return ()=>clearInterval(timer);
  },[router]);
  const remaining=current?Math.max(0,Math.ceil((Date.parse(current.expiresAt)-clock)/1000)):0;
  const active=current&&remaining>0?current:null;
  const mine=!!actorId&&active?.owner===actorId;
  const links=phoneContactLinks(phone);
  const time=clock?formatDigits(`${String(Math.floor(remaining/60)).padStart(2,'0')}:${String(remaining%60).padStart(2,'0')}`,digits):'--:--';
  async function take(){
    setPending(true);setError(null);
    try{
      const status=await claimDueCall(studentId);
      if(status==='ok')setCurrent({owner:actorId!,name:actorName,expiresAt:new Date(Date.now()+15*60000).toISOString()});
      else setError(status==='busy'?'busy':'failed');
      router.refresh();
    }catch{setError('failed')}finally{setPending(false)}
  }
  async function renew(){
    setPending(true);setError(null);
    try{
      const result=await renewDueCall(studentId);
      if(result.status==='ok'){
        setClock(Date.now());
        setCurrent(previous=>previous?{...previous,expiresAt:result.expiresAt}:previous);
      }else if(result.status==='not_owned'||result.status==='not_due'){
        setCurrent(null);
        setError('lost');
      }else setError('renewFailed');
      router.refresh();
    }catch{setError('renewFailed')}finally{setPending(false)}
  }
  async function release(){
    setPending(true);setError(null);
    try{
      const status=await releaseDueCall(studentId);
      if(status==='ok')setCurrent(null);
      else setError('failed');
      router.refresh();
    }catch{setError('failed')}finally{setPending(false)}
  }
  return <div className="due-claim-control" data-due-claim={active?mine?'mine':'busy':'free'}>
    <div className="due-followup-contact">
      <span className="due-followup-phone" data-due-followup-phone><Phone size={13} aria-hidden="true"/>{phone?formatDigits(phone,digits):listT('noPhone')}</span>
      {mine&&links&&<span className="due-followup-contact-actions">
        <a href={links.tel} data-due-followup-call>{listT('call')}</a>
        <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" data-due-followup-wa>{listT('whatsapp')}</a>
      </span>}
    </div>
    {active?<div className="due-claim-status" role="status" data-due-claim-owner>
      <span>{t('callingNow',{name:active.name||t('staffMember')})}</span>
      <span className="due-claim-remaining" data-due-claim-remaining data-warning={clock>0&&remaining<=60} aria-live="off">
        {t('claimRemaining',{time})}
      </span>
      {mine&&<span className="due-claim-buttons">
        <button type="button" className="admin-mini-button" disabled={pending} data-due-claim-renew onClick={renew}>{t('renewCall')}</button>
        <button type="button" className="admin-mini-button" disabled={pending} data-due-claim-release onClick={release}>{t('releaseCall')}</button>
      </span>}
    </div>:actorId&&<button type="button" className="admin-mini-button" disabled={pending} data-due-claim-take onClick={take}>{t('claimCall')}</button>}
    {error&&<p role="alert" className="admin-feedback error">{t(error==='busy'?'claimBusy':error==='lost'?'renewLost':error==='renewFailed'?'renewFailed':'claimFailed')}</p>}
    {mine&&children}
  </div>;
}
