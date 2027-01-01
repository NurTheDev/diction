'use client';
import {useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import {screenQrAction} from '@/actions/teacher-pay';
import {QR_BOX} from '@/lib/qr';

/** The QR of the office screen: a new one every 20 seconds, and an honest word when the line is gone. */
export function ScreenQr({first}:{first:string}){
  const t=useTranslations('teacherPay.screen'),[path,setPath]=useState(first),[lost,setLost]=useState(false);
  useEffect(()=>{
    const timer=window.setInterval(()=>{screenQrAction().then(next=>{setLost(!next);if(next)setPath(next)}).catch(()=>setLost(true))},20000);
    return ()=>window.clearInterval(timer);
  },[]);
  return <>{lost?<p role="alert" className="notice-box is-error">{t('lost')}</p>
    :<svg viewBox={`0 0 ${QR_BOX} ${QR_BOX}`} shapeRendering="crispEdges" role="img" aria-label={t('title')} data-screen-qr><path d={path}/></svg>}</>;
}
