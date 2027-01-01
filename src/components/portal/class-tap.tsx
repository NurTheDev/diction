'use client';
import {useState,useTransition} from 'react';
import {useTranslations} from 'next-intl';
import {signMineAction,tapClassAction} from '@/actions/teacher-pay';
import {SignPad} from '@/components/admin/teacher-pay/sign-pad';

type Spot={lat:number;lng:number;accuracy:number}|null;
const where=()=>new Promise<Spot|'denied'>(done=>{
  if(!navigator.geolocation)return done(null);
  navigator.geolocation.getCurrentPosition(at=>done({lat:at.coords.latitude,lng:at.coords.longitude,accuracy:at.coords.accuracy}),
    error=>done(error.code===1?'denied':null),{enableHighAccuracy:true,timeout:15000,maximumAge:0});
});
/** "Class began" or "class ended". The place is asked for only at this tap, and only its distance is kept. */
export function ClassTap({open,pass,act,id,label,askPlace}:{/** The button is there only while it may be pressed; its answer stays after it is gone. */open:boolean;pass:string;act:'start'|'end'|'extra';id:string;label:string;askPlace:boolean}){
  const t=useTranslations('teacherPay.phone'),[pending,start]=useTransition(),[answer,setAnswer]=useState('');
  const send=(anyway:boolean)=>start(async()=>{
    const spot=askPlace&&!anyway?await where():null;
    if(spot==='denied'){setAnswer('denied');return}
    setAnswer(await tapClassAction({pass,act,key:id,spot}));
  });
  if(!open&&!answer)return null;
  return <div className="tp-tap">
    {open&&<button type="button" className={`button ${act==='extra'?'button-outline':'button-navy'}`} disabled={pending} onClick={()=>send(false)} data-class-tap={act}>{pending?t('sending'):label}</button>}
    {answer&&<p role={answer==='ok'||answer==='already'?'status':'alert'} className={answer==='ok'||answer==='already'?'notice-box':'notice-box notice-error'} data-tap-answer={answer}>{t(`answer.${answer}`)}</p>}
    {open&&answer==='denied'&&<button type="button" className="text-link" disabled={pending} onClick={()=>send(true)}>{t('anyway')}</button>}
  </div>;
}
export function SignMine({id}:{id:string}){
  const t=useTranslations('teacherPay.phone'),[pending,start]=useTransition(),[failed,setFailed]=useState(false);
  return <><SignPad busy={pending} onDone={drawing=>start(async()=>{try{setFailed(await signMineAction(id,drawing)!=='ok')}catch{setFailed(true)}})}/>
    {failed&&<p role="alert" className="notice-box notice-error">{t('answer.error')}</p>}</>;
}
