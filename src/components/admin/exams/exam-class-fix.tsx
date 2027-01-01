'use client';
import {useActionState,useState} from 'react';
import {useTranslations} from 'next-intl';
import {fixExamClasses,type ExamClassFixState} from '@/actions/exam-class-fix';
import type {ExamClassGroup} from '@/lib/leads/exam-class-fix';
import {formatNumber,type Digits} from '@/lib/admin/format';

/** Counts only: no visitor is named here. The panel leaves by itself once nothing is wrong. */
export function ExamClassFix({groups,digits}:{groups:ExamClassGroup[];digits:Digits}){
  const t=useTranslations('center.classFix');
  const [state,action,pending]=useActionState(fixExamClasses,{status:'idle'} as ExamClassFixState);
  const [ready,setReady]=useState(false);
  const n=(value:number)=>formatNumber(value,digits);
  if(!groups.length&&state.status!=='ok')return null;
  return <section className="admin-panel" data-exam-class-fix>
    <div className="admin-panel-head"><h2>{t('title')}</h2></div>
    <div className="admin-panel-body">
      {state.status==='ok'&&<p role="status" className="admin-feedback">{t('done',{count:n(state.count||0)})}</p>}
      {!!groups.length&&<>
        <p>{t('why')}</p>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{t('batch')}</th><th>{t('change')}</th><th>{t('visitors')}</th></tr></thead>
          <tbody>{groups.map(row=><tr key={`${row.label}:${row.from}`}><td>{row.label}</td><td>{t('fromTo',{from:n(row.from),to:n(row.to)})}</td><td>{n(row.count)}</td></tr>)}</tbody></table></div>
        <form action={action} className="class-fix-form">
          <p><strong>{t('backupFirst')}</strong></p>
          <label className="admin-check"><input type="checkbox" name="backedUp" value="yes" checked={ready} onChange={event=>setReady(event.target.checked)}/> {t('backedUp')}</label>
          <button className="button button-navy" disabled={!ready||pending}>{t(pending?'working':'apply')}</button>
          {state.status==='error'&&<p role="alert" className="admin-feedback error">{t('failed')}</p>}
        </form>
      </>}
    </div>
  </section>;
}
