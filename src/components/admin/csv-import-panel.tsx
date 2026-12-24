"use client";
import {useRef,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import type {ImportKind,ImportIssue} from '@/lib/admin/csv-import-format';

type Preview={rows:{row:number;identity:string;action:'create'|'update';issues:ImportIssue[]}[];summary:{created:number;updated:number;invalid:number};token:string|null};
const kinds:ImportKind[]=['visitors','students','classes','candidates','faculty'];

export function CsvImportPanel(){
  const t=useTranslations('dataExports.import');
  const locale=useLocale();
  const names=useTranslations('dataExports');
  const input=useRef<HTMLInputElement>(null);
  const [kind,setKind]=useState<ImportKind>('students');
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [done,setDone]=useState<{created:number;updated:number}|null>(null);
  const reset=()=>{setPreview(null);setConfirmed(false);setError('');setDone(null)};
  async function run(mode:'preview'|'commit'){
    if(!file)return;
    setBusy(true);setError('');
    try{
      const form=new FormData();form.set('kind',kind);form.set('mode',mode);form.set('file',file);
      if(mode==='commit'){form.set('token',preview?.token||'');form.set('confirm',confirmed?'YES':'')}
      const response=await fetch('/api/admin/csv-import',{method:'POST',body:form});
      const result=await response.json();
      if(!response.ok||!result.ok){setError(t(`errors.${['size','headers','rows','file','rate','changed','invalid'].includes(result.error)?result.error:'unavailable'}`));if(mode==='commit')setPreview(null);return}
      if(mode==='preview'){setPreview(result as Preview);setConfirmed(false)}
      else{setDone({created:result.created,updated:result.updated});setPreview(null);setFile(null);if(input.current)input.current.value=''}
    }catch{setError(t('errors.unavailable'))}
    finally{setBusy(false)}
  }
  return <section className="admin-panel csv-import-panel" data-csv-import="">
    <div className="admin-panel-head"><h2>{t('title')}</h2></div>
    <div className="admin-panel-body">
      <p className="admin-help">{t('intro')}</p>
      <div className="csv-import-controls">
        <label>{t('dataset')}
          <select className="admin-select" value={kind} onChange={e=>{setKind(e.target.value as ImportKind);setFile(null);if(input.current)input.current.value='';reset()}}>
            {kinds.map(value=><option key={value} value={value}>{names(value)}</option>)}
          </select>
        </label>
        <a className="admin-mini-button" href={`/api/admin/csv-import/template/${kind}`} data-csv-template={kind}>
          {t('template')}
        </a>
        <label>{t('file')}
          <input type="file" accept=".csv,text/csv" className="admin-input" ref={input}
            onChange={e=>{setFile(e.target.files?.[0]||null);reset()}} />
        </label>
        <button type="button" className="button button-navy" disabled={!file||busy} onClick={()=>void run('preview')}>{busy?t('working'):t('preview')}</button>
      </div>
      <p className="admin-help">{t('rules')}</p>
      {kind==='students'&&<p className="admin-help"><a href={`/${locale}/admin/exports/classes`}>{t('classIds')}</a></p>}
      {error&&<p className="admin-feedback error" role="alert">{error}</p>}
      {done&&<p className="admin-feedback success" role="status">{t('done',{created:done.created,updated:done.updated})}</p>}
      {preview&&<div className="csv-import-review">
        <p role="status">{t('summary',{created:preview.summary.created,updated:preview.summary.updated,invalid:preview.summary.invalid})}</p>
        <div className="admin-table-wrap"><table className="admin-table admin-responsive-table"><thead><tr><th>{t('row')}</th><th>{t('identifier')}</th><th>{t('action')}</th><th>{t('problems')}</th></tr></thead><tbody>
          {preview.rows.map(row=><tr key={row.row}><td data-label={t('row')}>{row.row}</td><td data-label={t('identifier')}>{row.identity}</td><td data-label={t('action')}>{t(row.action)}</td><td data-label={t('problems')}>{row.issues.map(issue=>`${issue.field}: ${t(`issues.${issue.code}`)}`).join('; ')||'—'}</td></tr>)}
        </tbody></table></div>
        {preview.token&&<div className="csv-import-confirm">
          <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t('confirm')}</label>
          <button type="button" className="button button-navy" disabled={!confirmed||busy} onClick={()=>void run('commit')}>{busy?t('working'):t('commit')}</button>
        </div>}
      </div>}
    </div>
  </section>
}
