'use client';
import {shownShift} from '@/lib/classes/class-shared';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {GroupSelect} from '@/components/admin/students/student-group-fields';
import type {ExamOnlyClassChoice} from '@/lib/exams/exam-only-roster';

/** Class and actual exam shift belong to the admission, never to coaching attendance. */
export function ExamOnlyCohortFields({classes,initialClass='',initialShift='',initialGroup='',examShift}:{
  classes:ExamOnlyClassChoice[];initialClass?:string;initialShift?:string;initialGroup?:string;examShift?:string;
}){
  const t=useTranslations('exams');
  const [classId,setClassId]=useState(initialClass);
  const [shift,setShift]=useState(initialShift);
  const current=classes.find(item=>item.id===classId);
  const choices=examShift?current?.shifts.filter(value=>value===examShift)||[]:current?.shifts||[];
  const selected=choices.includes(shift)?shift:choices.length===1?choices[0]:'';
  return <>
    <label>{t('guest.class')}<select className="admin-input" name="classGroup" value={classId} onChange={e=>{setClassId(e.target.value);setShift('')}} required>
      <option value="">{t('guest.chooseClass')}</option>
      {classes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <label>{t('guest.examShift')}<select className="admin-input" name="examShift" value={selected} onChange={e=>setShift(e.target.value)} required={choices.length>0} disabled={!classId}>
      <option value="">{choices.length?t('guest.chooseShift'):t('guest.noShift')}</option>
      {choices.map(value=><option key={value} value={value}>{shownShift(value)}</option>)}
    </select></label>
    {current?.splits&&<GroupSelect defaultValue={initialGroup}/>}
    {!choices.length&&<input type="hidden" name="examShift" value=""/>}
  </>;
}
