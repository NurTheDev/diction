'use client';
import {startTransition,useActionState} from 'react';
import {useTranslations} from 'next-intl';
import {CheckCircle2} from 'lucide-react';
import {finishTeacherCall,saveTeacherVisitorCall,saveTeacherVisitorNote,type TeacherVisitorState} from '@/actions/teacher-visitors';
import {CallNumbers} from '@/components/admin/call-numbers';
import {DatePopover} from '@/components/admin/popover';
import type {Digits} from '@/lib/admin/format';
import type {LeadPhoneView} from '@/lib/leads/lead-ui';

const idle:TeacherVisitorState={status:'idle'};
export type TeacherVisitor={id:string;name:string;meta:string;due:string;dueText:string;status:string;note:string;phones:LeadPhoneView[]};

function Answer({state}:{state:TeacherVisitorState}){
  const t=useTranslations('teacherVisitors');
  return state.status==='idle'?null:<span role={state.status==='ok'?'status':'alert'} className={state.status==='ok'?'task-ok':'task-error'}>{t(`answer.${state.status}`)}</span>;
}

export function TeacherVisitorCard({row,write,digits,language}:{row:TeacherVisitor;write:boolean;digits:Digits;language:'bn'|'en'}){
  const t=useTranslations('teacherVisitors');
  const [called,call,calling]=useActionState(saveTeacherVisitorCall,idle);
  const [noted,note,noting]=useActionState(saveTeacherVisitorNote,idle);
  const submit=(outcome:string,day='')=>{
    const form=new FormData();
    for(const [key,value] of Object.entries({id:row.id,due:row.due,outcome,day}))form.set(key,value);
    startTransition(()=>call(form));
  };
  return <li className="vc-card" data-teacher-visitor={row.id}>
    <div><strong>{row.name}</strong> <span>{row.meta}</span>
      <small>{[row.status,row.dueText].filter(Boolean).join(' · ')}</small>
      {row.note&&<small>{t('lastNote')}: {row.note}</small>}
      {row.phones.length?<CallNumbers phones={row.phones} digits={digits} label={t('whatsapp')}/>:<span>{t('noPhone')}</span>}</div>
    {write&&<div className="vc-actions">
      <button type="button" className="admin-mini-button" disabled={calling} onClick={()=>submit('interested')} data-teacher-coming>{t('coming')}</button>
      <DatePopover digits={digits} language={language} label={<span className="admin-mini-button">{t('again')}</span>} onPick={day=>submit('again',day)}/>
      <details><summary className="admin-mini-button">{t('notInterested')}</summary>
        <form action={call}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="due" value={row.due}/><input type="hidden" name="outcome" value="not_interested"/>
          <label>{t('reason')} <input name="reason" minLength={3} maxLength={200} required/></label>
          <button className="admin-mini-button" disabled={calling}>{t('confirm')}</button></form></details>
      <details><summary className="admin-mini-button">{t('note')}</summary>
        <form action={note}><input type="hidden" name="id" value={row.id}/>
          <label>{t('noteLabel')} <input name="text" maxLength={1000} required/></label>
          <button className="admin-mini-button" disabled={noting}>{t('saveNote')}</button></form></details>
      <Answer state={called}/><Answer state={noted}/>
    </div>}
  </li>;
}

export function FinishCall({id,lead}:{id:string;lead:string}){
  const t=useTranslations('teacherVisitors');
  const [state,action,pending]=useActionState(finishTeacherCall,idle);
  return <form action={action}><input type="hidden" name="id" value={id}/><input type="hidden" name="lead" value={lead}/>
    <button className="admin-mini-button" disabled={pending} data-teacher-call-done><CheckCircle2 size={15} aria-hidden="true"/>{t('done')}</button><Answer state={state}/></form>;
}
