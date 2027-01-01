'use client';
import {useActionState,useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from 'next/navigation';
import {saveNewYearAction,type ClassActionState} from '@/actions/class-admin';
import {formatNumber,type Digits} from '@/lib/admin/format';
import type {NewYearAsk as Ask,NewYearClassAsk,NewYearRow} from '@/lib/classes/new-year-choices';
import {SubmitButton} from '@/components/admin/submit-button';
import {showRecycleToast} from '@/components/admin/toast-bus';

/** Class 9 or Class 10 next year? One tap for each student who came in November or December. */
export function NewYearAsk({ask,digits}:{ask:Ask;digits:Digits}){
  const t=useTranslations('classAdmin.newYear'),tc=useTranslations('classAdmin'),router=useRouter(),year=formatNumber(ask.year,digits);
  const [state,action,pending]=useActionState(saveNewYearAction,{status:'idle'} as ClassActionState);
  // Only what was tapped here is sent.
  const [picked,setPicked]=useState<Record<string,boolean>>({});
  const [seen,setSeen]=useState(state);
  if(state!==seen){setSeen(state);if(state.status==='ok')setPicked({})}
  useEffect(()=>{if(state.status==='ok'){showRecycleToast({state:{status:'ok'},success:String(state.message||''),error:''});router.refresh()}},[state,router]);
  const set=(rows:NewYearRow[],stays:boolean)=>setPicked(now=>({...now,...Object.fromEntries(rows.map(row=>[row.id,stays]))}));
  const line=(group:NewYearClassAsk,row:NewYearRow)=><li key={row.id} data-new-year-row={row.id}>
    <span>{row.name} <small className="admin-help">{row.code}</small></span>
    <span className="ny-pick" role="radiogroup" aria-label={t('choose',{name:row.name,year})}>
      {([[true,group.name],[false,group.up||t('over')]] as const).map(([stays,label])=><label key={label}>
        <input type="radio" name={`pick:${row.id}`} checked={(picked[row.id]??row.stays)===stays} onChange={()=>set([row],stays)}/><span>{label}</span></label>)}
    </span>
  </li>;
  return <section className="admin-panel" id="new-year" data-new-year-ask={ask.open}>
    <div className="admin-panel-head"><h2>{t('title',{year})}</h2>
      <span className={ask.open?'ny-open':'admin-help'}>{ask.open?t('open',{count:formatNumber(ask.open,digits)}):t('done')}</span></div>
    <form className="admin-panel-body" action={action} onReset={event=>event.preventDefault()}>
      <p className="admin-help">{t('help')}</p>
      {Object.entries(picked).map(([id,stays])=><input key={id} type="hidden" name={`stays:${id}`} value={stays?'1':'0'}/>)}
      {ask.classes.map(group=><div key={group.id} className="ny-class" data-new-year-class={group.id}>
        {!!group.asked.length&&<>
          <div className="ny-head"><h3>{t('now',{className:group.name})}</h3>
            {group.asked.length>1&&[[true,group.name],[false,group.up||t('over')]].map(([stays,label])=><button key={String(label)} type="button" className="admin-mini-button" onClick={()=>set(group.asked,stays as boolean)}>{t('all',{className:String(label)})}</button>)}</div>
          <ul className="ny-rows">{group.asked.map(row=>line(group,row))}</ul></>}
        {!!group.others.length&&<details><summary>{group.name}, {t(group.up?'others':'othersOver',{count:formatNumber(group.others.length,digits)})}</summary>
          <ul className="ny-rows">{group.others.map(row=>line(group,row))}</ul></details>}
      </div>)}
      {state.status!=='idle'&&state.status!=='ok'&&<p className="admin-feedback error" role="alert">{state.status==='invalid'?t('nothing'):tc('saveFailed')}</p>}
      <div className="routine-form-actions cm-actions"><SubmitButton pending={pending} busyLabel={tc('saving')} label={t('save')} data-new-year-save/></div>
    </form>
  </section>;
}
