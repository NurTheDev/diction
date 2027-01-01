'use client';
import {useActionState,useState} from 'react';
import {useTranslations} from 'next-intl';
import {setPortalAccountActive,editPortalAccount,issuePortalPassword} from '@/actions/accounts';
import type {ActionState} from '@/actions/admin';
import {FormBox} from './form-box';
import {StudentCredentialsCard} from '@/components/admin/students/student-credentials';
export function AccountToggle({id,active}:{id:string;active:boolean}){const t=useTranslations('accounts');const [state,action,pending]=useActionState(setPortalAccountActive,{status:'idle'} as ActionState);return <form action={action} onSubmit={e=>{if(!window.confirm(t(active?'confirmDisable':'confirmEnable')))e.preventDefault()}}><input type="hidden" name="id" value={id}/><input type="hidden" name="enabled" value={active?'false':'true'}/><button className="admin-mini-button" disabled={pending}>{pending?t('saving'):t(active?'disable':'enable')}</button>{state.status==='error'&&<span role="alert"> {t('error')}</span>}</form>}
export function AccountEdit({id,name,email,phone,parent}:{id:string;name:string;email:string;phone:string;parent:boolean}){const t=useTranslations('accounts'),ta=useTranslations('academic');const [state,action,pending]=useActionState(editPortalAccount,{status:'idle'} as ActionState);return <details><summary className="admin-mini-button">{t('edit')}</summary><form action={action} className="admin-edit" onSubmit={e=>{if(!window.confirm(t('confirmEdit')))e.preventDefault()}}><input type="hidden" name="id" value={id}/><label>{t('name')}<input className="admin-input" name="name" defaultValue={name} minLength={2} maxLength={120} required/></label><label>{t('email')}<input className="admin-input" name="email" type="email" defaultValue={email} maxLength={254}/></label><label>{ta('phone')}<input className="admin-input" name="phone" type="tel" defaultValue={phone} maxLength={20} required={parent}/></label><small>{t('editHelp')}</small><button className="admin-mini-button" disabled={pending}>{pending?t('saving'):t('save')}</button>{state.status!=='idle'&&<p role="status" className={`admin-feedback ${state.status==='ok'?'':'error'}`}>{state.message==='errPhone'||state.message==='errPhoneTaken'?ta(state.message):t(state.status==='ok'?'saved':state.status==='conflict'?'conflict':'error')}</p>}</form></details>}
/** For somebody who lost their password: a new one-time password, shown once in the box. */
export function NewPassword({id,name}:{id:string;name:string}){
  const t=useTranslations('accounts'),[open,setOpen]=useState(false);
  return <><button type="button" className="admin-mini-button" onClick={()=>setOpen(true)} data-new-password={id}>{t('newPassword')}</button>
    {open&&<FormBox size="sm" title={t('newPassword')} help={name} closeOnSave={false} onClose={()=>setOpen(false)}><NewPasswordForm id={id} name={name}/></FormBox>}</>;
}
function NewPasswordForm({id,name}:{id:string;name:string}){
  const t=useTranslations('accounts'),[state,action,pending]=useActionState(issuePortalPassword,{status:'idle'} as ActionState);
  if(state.credentials)return <StudentCredentialsCard credentials={state.credentials} name={name}/>;
  return <form className="lead-quick-form" action={action}><input type="hidden" name="id" value={id}/><p>{t('newPasswordHelp')}</p>
    <div className="form-box-foot">{state.status==='error'&&<p role="alert" className="admin-feedback error">{t('error')}</p>}
      <button className="button button-navy" disabled={pending}>{pending?t('saving'):t('newPasswordSubmit')}</button></div></form>;
}
