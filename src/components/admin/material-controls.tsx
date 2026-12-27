'use client';
import {use,useActionState,useState,type FormEvent} from 'react';
import {useTranslations} from 'next-intl';
import {setMaterialPublished} from '@/actions/materials';
import {ClassShiftPick} from '@/components/portal-notices/class-shift-pick';
import {useRouter} from '@/i18n/navigation';
import type {ActionState} from '@/actions/admin';
import type {PostClass} from '@/lib/portal/class-posts';
import {DeleteRow} from './delete-row';
import {FormBoxContext} from './form-box-context';

export function MaterialUpload({classes}:{classes:PostClass[]}){
  const t=useTranslations('materials'),router=useRouter(),box=use(FormBoxContext);
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const data=new FormData(event.currentTarget,(event.nativeEvent as SubmitEvent).submitter),file=data.get('file');
    setFailed(false);
    if(!(file instanceof File)||file.size>2*1024*1024){setFailed(true);return}
    setBusy(true);
    try{
      if(!(await fetch('/api/materials',{method:'POST',body:data})).ok)throw new Error('upload failed');
      box?.(t('uploadSuccess'));
      router.refresh();
    }catch{setFailed(true)}finally{setBusy(false)}
  }
  return <form className="lead-quick-form" onSubmit={submit} data-material-form>
    <ClassShiftPick classes={classes}/>
    <label className="form-full">{t('titleBn')}<input name="titleBn" className="admin-input" minLength={2} maxLength={160} required/></label>
    <label className="form-full">{t('file')}<input name="file" type="file" className="admin-input" accept="application/pdf,.pdf" required/><small className="admin-help">{t('uploadHelp')}</small></label>
    <details className="csf-more"><summary>{t('more')}</summary><div className="lead-quick-form">
      <label className="form-full">{t('descriptionBn')}<textarea name="descriptionBn" className="admin-textarea" maxLength={500}/></label>
      <label className="form-full">{t('titleEn')}<input name="titleEn" className="admin-input" maxLength={160}/></label>
      <label className="form-full">{t('descriptionEn')}<textarea name="descriptionEn" className="admin-textarea" maxLength={500}/></label>
    </div></details>
    {failed&&<p role="alert" className="admin-feedback error">{t('uploadError')}</p>}
    <div className="form-box-foot">
      <button className="admin-mini-button" name="send" value="" disabled={busy}>{t('saveDraft')}</button>
      <button className="button button-navy" name="send" value="1" disabled={busy} data-material-send>{busy?t('uploading'):t('upload')}</button>
    </div>
  </form>;
}

export function MaterialControls({id,published,name,canDelete}:{id:string;published:boolean;name:string;canDelete:boolean}){
  const t=useTranslations('materials');
  const [state,action,pending]=useActionState(setMaterialPublished,{status:'idle'} as ActionState);
  return <div className="admin-inline">
    <form action={action}><input type="hidden" name="id" value={id}/><input type="hidden" name="enabled" value={String(!published)}/>
      <button className="admin-mini-button" disabled={pending}>{t(published?'hide':'publish')}</button>
      {state.status==='error'&&<span role="alert">{t('actionError')}</span>}
    </form>
    {canDelete&&<DeleteRow kind="material" id={id} name={name}/>}
  </div>;
}
