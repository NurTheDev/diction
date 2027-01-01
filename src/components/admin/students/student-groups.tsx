'use client';
/** Give many students their group in one press, and keep the list of what each group sits. */
import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {groupsFromVisitorsAction,saveSubjectPlanAction,setStudentGroupsAction,type GroupState} from '@/actions/subject-groups';
import {PLAN_PARTS,STUDENT_GROUPS,isStudentGroup,type SubjectPlan} from '@/lib/exams/subject-groups';

export interface GroupRow{id:string;name:string;code:string;roll:string;group:string;off:string[];on:string[];examOnly:boolean}

function useGroupAction(){
  const router=useRouter(),[pending,start]=useTransition(),[state,setState]=useState<GroupState>({status:'idle'});
  const run=(action:(before:GroupState,form:FormData)=>Promise<GroupState>,form:FormData,done?:()=>void)=>start(async()=>{
    const out=await action({status:'idle'},form).catch((): GroupState=>({status:'error',reason:'failed'}));
    setState(out);if(out.status==='ok'){done?.();router.refresh()}
  });
  return {pending,state,run};
}

export function StudentGroupsTable({classId,rows,fromVisitors,canWrite,digits}:{classId:string;rows:GroupRow[];fromVisitors:number;canWrite:boolean;digits:Digits}){
  const t=useTranslations('exams.groups');
  const {pending,state,run}=useGroupAction();
  const [picked,setPicked]=useState<string[]>([]);
  const missing=rows.filter(row=>!isStudentGroup(row.group)).map(row=>row.id);
  const number=(value:number)=>formatNumber(value,digits);
  const give=(group:string)=>{
    const form=new FormData();form.set('group',group);
    for(const row of rows)if(picked.includes(row.id))form.append(row.examOnly?'examOnly':'student',row.id);
    run(setStudentGroupsAction,form,()=>setPicked([]));
  };
  return <>
    {canWrite&&fromVisitors>0&&<p className="notice-box" data-groups-from-visitors>{t('fromVisitors',{count:number(fromVisitors)})}{' '}
      <button type="button" className="admin-mini-button" disabled={pending} onClick={()=>{const form=new FormData();form.set('class',classId);run(groupsFromVisitorsAction,form)}}>{t('fromVisitorsButton')}</button></p>}
    {canWrite&&<div className="admin-bulk-bar student-groups-bar" data-groups-bar>
      <span className="admin-help" role="status">{picked.length?t('picked',{count:number(picked.length)}):t('pickFirst')}</span>
      {missing.length>0&&<button type="button" className="admin-mini-button" data-pick-missing onClick={()=>setPicked(missing)}>{t('pickMissing',{count:number(missing.length)})}</button>}
      {picked.length>0&&<button type="button" className="admin-mini-button" onClick={()=>setPicked([])}>{t('clearPicks')}</button>}
      {STUDENT_GROUPS.map(group=><button key={group} type="button" className="button button-navy" data-give-group={group} disabled={pending||!picked.length} onClick={()=>give(group)}>{t(group)}</button>)}
      <button type="button" className="admin-mini-button" data-give-group="none" disabled={pending||!picked.length} onClick={()=>give('none')}>{t('remove')}</button>
    </div>}
    {state.status==='ok'&&<p role="status" className="admin-feedback success" data-groups-saved>{t('saved',{count:number(state.count||0)})}</p>}
    {state.status==='error'&&<p role="alert" className="admin-feedback error">{t(`errors.${state.reason||'failed'}`)}</p>}
    <div className="admin-table-wrap"><table className="admin-table student-groups-table" data-groups-table>
      <thead><tr>
        {canWrite&&<th><input type="checkbox" className="admin-checkbox" aria-label={t('pickAll')} checked={rows.length>0&&picked.length===rows.length} onChange={event=>setPicked(event.target.checked?rows.map(row=>row.id):[])}/></th>}
        <th>{t('student')}</th><th>{t('label')}</th><th>{t('differences')}</th>
      </tr></thead>
      <tbody>{rows.map(row=><tr key={row.id} data-group-row={row.id} data-group={row.group||'none'}>
        {canWrite&&<td><input type="checkbox" className="admin-checkbox" id={`pick-${row.id}`} checked={picked.includes(row.id)}
          onChange={event=>setPicked(list=>event.target.checked?[...list,row.id]:list.filter(id=>id!==row.id))}/></td>}
        <td><label htmlFor={canWrite?`pick-${row.id}`:undefined}><strong>{row.name}</strong></label>{' '}
          <small>{row.examOnly?t('examOnly'):<Link className="text-link" href={`/admin/students/${row.id}`}>{row.code}</Link>}{row.roll?` · ${t('roll',{roll:row.roll})}`:''}</small></td>
        <td>{isStudentGroup(row.group)?t(row.group):<span className="group-missing">{t('notSet')}</span>}</td>
        <td>{[row.off.length?t('without',{subjects:row.off.join(', ')}):'',row.on.length?t('also',{subjects:row.on.join(', ')}):''].filter(Boolean).join(' · ')||'—'}</td>
      </tr>)}</tbody>
    </table></div>
  </>;
}

export function SubjectPlanForm({plan}:{plan:SubjectPlan}){
  const t=useTranslations('exams.groups');
  const {pending,state,run}=useGroupAction();
  return <form className="admin-edit subject-plan-form" data-subject-plan onSubmit={event=>{event.preventDefault();run(saveSubjectPlanAction,new FormData(event.currentTarget))}}>
    <p className="admin-help csf-full">{t('planHelp')}</p>
    {PLAN_PARTS.map(part=><label key={part}>{t(part)}
      <textarea className="admin-textarea" name={part} rows={7} required defaultValue={plan[part].join('\n')} key={plan[part].join()}/></label>)}
    <div className="csf-full csf-submit-row"><button className="button button-navy" disabled={pending}>{t('planSave')}</button>
      <button type="button" className="admin-mini-button" disabled={pending} onClick={()=>{const form=new FormData();form.set('reset','yes');run(saveSubjectPlanAction,form)}}>{t('planReset')}</button></div>
    {state.status==='ok'&&<p role="status" className="admin-feedback success csf-full" data-plan-saved>{t('planSaved')}</p>}
    {state.status==='error'&&<p role="alert" className="admin-feedback error csf-full">{t(state.reason==='invalid'?'errors.plan':'errors.failed')}</p>}
  </form>;
}
