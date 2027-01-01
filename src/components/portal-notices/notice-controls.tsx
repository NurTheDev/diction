'use client';
import {use,useActionState,useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import {createPortalNotice,editPortalNotice,setPortalNoticePublished} from '@/actions/portal-notices';
import {DayInput} from '@/components/admin/popover';
import {DeleteRow} from '@/components/admin/delete-row';
import {FormBoxContext} from '@/components/admin/form-box-context';
import type {ActionState} from '@/actions/admin';
import type {PostClass} from '@/lib/portal/class-posts';
import {ClassShiftPick} from './class-shift-pick';

type Values={sendOn:string;titleBn:string;titleEn:string;bodyBn:string;bodyEn:string};
const initial:ActionState={status:'idle'};

function Message({state}:{state:ActionState}){
  const t=useTranslations('portalNotices');
  return state.status==='idle'?null:<p className={`admin-feedback ${state.status==='ok'?'':'error'}`} role="status">
    {t(state.status==='ok'?'saved':state.status==='conflict'?'conflict':'error')}</p>;
}
function Fields({values}:{values?:Values}){
  const t=useTranslations('portalNotices');
  return <>
    <label className="form-full">{t('titleBn')}<input className="admin-input" name="titleBn" defaultValue={values?.titleBn} minLength={2} maxLength={160} required/></label>
    <label className="form-full">{t('bodyBn')}<textarea className="admin-textarea" name="bodyBn" rows={5} defaultValue={values?.bodyBn} minLength={2} maxLength={3000} required/></label>
    <details className="csf-more"><summary>{t('english')}</summary><div className="lead-quick-form">
      <label className="form-full">{t('titleEn')}<input className="admin-input" name="titleEn" defaultValue={values?.titleEn} maxLength={160}/></label>
      <label className="form-full">{t('bodyEn')}<textarea className="admin-textarea" name="bodyEn" rows={4} defaultValue={values?.bodyEn} maxLength={3000}/></label>
    </div></details>
    <label className="form-full">{t('sendOn')}<DayInput name="sendOn" defaultValue={values?.sendOn}/><small>{t('sendOnHelp')}</small></label>
  </>;
}

/** Send now, or keep it as a draft. The key makes a second press of the same form harmless. */
export function NoticeCreate({classes}:{classes:PostClass[]}){
  const t=useTranslations('portalNotices'),box=use(FormBoxContext);
  const [state,action,pending]=useActionState(createPortalNotice,initial);
  const [key,setKey]=useState('');
  useEffect(()=>setKey(crypto.randomUUID()),[]);
  useEffect(()=>{if(state.status==='ok')box?.(t('saved'))},[state,box,t]);
  return <form className="lead-quick-form" action={action} data-notice-form>
    <input type="hidden" name="idempotencyKey" value={key}/>
    <ClassShiftPick classes={classes}/>
    <Fields/>
    {state.status!=='ok'&&<Message state={state}/>}
    <div className="form-box-foot">
      <button className="admin-mini-button" name="send" value="" disabled={!key||pending}>{t('saveDraft')}</button>
      <button className="button button-navy" name="send" value="1" disabled={!key||pending} data-notice-send>{pending?t('saving'):t('send')}</button>
    </div>
  </form>;
}

export function NoticeEditor({id,values}:{id:string;values:Values}){
  const t=useTranslations('portalNotices');
  const [state,action,pending]=useActionState(editPortalNotice,initial);
  return <details><summary className="admin-mini-button">{t('edit')}</summary><form className="lead-quick-form" action={action}>
    <input type="hidden" name="id" value={id}/><Fields values={values}/>
    <button className="button button-navy" disabled={pending}>{pending?t('saving'):t('save')}</button><Message state={state}/>
  </form></details>;
}

export function NoticeControls({id,published,name,canDelete}:{id:string;published:boolean;name:string;canDelete:boolean}){
  const t=useTranslations('portalNotices');
  const [state,action,pending]=useActionState(setPortalNoticePublished,initial);
  return <div className="admin-inline">
    <form action={action} onSubmit={event=>{if(!window.confirm(t(published?'confirmHide':'confirmPublish')))event.preventDefault()}}>
      <input type="hidden" name="id" value={id}/><input type="hidden" name="enabled" value={String(!published)}/>
      <button className="admin-mini-button" disabled={pending}>{t(published?'hide':'publish')}</button>
      {state.status!=='idle'&&state.status!=='ok'&&<Message state={state}/>}
    </form>
    {!published&&canDelete&&<DeleteRow kind="portalNotice" id={id} name={name}/>}
  </div>;
}
