'use client';
import {useRef,useState} from 'react';
import {useTranslations} from 'next-intl';

/** Fills the form around it with where this phone or computer is now, then sends it. */
export function PlaceButton(){
  const t=useTranslations('teacherPay.settings'),field=useRef<HTMLInputElement>(null),[state,setState]=useState<'idle'|'busy'|'failed'>('idle');
  return <><input ref={field} name="spot" className="admin-input" placeholder="23.7806, 90.4070" inputMode="text" aria-label={t('spot')}/>
    <button type="submit" className="admin-mini-button">{t('saveSpot')}</button>
    <button type="button" className="button button-navy" disabled={state==='busy'} data-place-here onClick={event=>{
      const form=event.currentTarget.form;setState('busy');
      navigator.geolocation.getCurrentPosition(at=>{if(field.current)field.current.value=`${at.coords.latitude.toFixed(6)}, ${at.coords.longitude.toFixed(6)}`;setState('idle');form?.requestSubmit()},
        ()=>setState('failed'),{enableHighAccuracy:true,timeout:15000});
    }}>{state==='busy'?t('finding'):t('here')}</button>
    {state==='failed'&&<p role="alert" className="notice-box is-error">{t('hereFailed')}</p>}</>;
}
