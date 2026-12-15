'use client';
import {useRef,useState} from 'react';
import {useTranslations} from 'next-intl';

type Teacher={id:string;name:string};
export type SubjectAssignmentValue={subjectBn:string;subjectEn:string;teachers:string[]};
type Row=SubjectAssignmentValue & {key:number};

/** Every subject selects from the batch's own teachers. Removing a batch teacher also
 * removes that teacher from the visible subject rows, so stale assignments cannot linger. */
export function BatchTeacherPicker({teachers,initial=[],initialSubjects=[]}:{teachers:Teacher[];initial?:string[];initialSubjects?:SubjectAssignmentValue[]}){
  const t=useTranslations('batchAdmin');
  const [selected,setSelected]=useState<string[]>(initial);
  const [subjects,setSubjects]=useState<Row[]>(()=>initialSubjects.map((subject,key)=>({...subject,teachers:subject.teachers.filter(id=>initial.includes(id)&&teachers.some(teacher=>teacher.id===id)),key})));
  const nextKey=useRef(initialSubjects.length);
  const available=teachers.filter(teacher=>selected.includes(teacher.id));
  const updateSubject=(key:number,patch:Partial<SubjectAssignmentValue>)=>setSubjects(rows=>rows.map(row=>row.key===key?{...row,...patch}:row));
  return <>
    <fieldset className="batch-teacher-picker">
      <legend>{t('teachers')}</legend>
      <p className="admin-help">{t('teachersHelp')}</p>
      <div className="batch-teacher-options">
        {teachers.map(teacher=><label key={teacher.id} className="batch-teacher-option">
          <input type="checkbox" name="teachers" value={teacher.id} checked={selected.includes(teacher.id)} onChange={event=>{
            setSelected(current=>event.target.checked?[...current,teacher.id]:current.filter(id=>id!==teacher.id));
            if(!event.target.checked)setSubjects(rows=>rows.map(row=>({...row,teachers:row.teachers.filter(id=>id!==teacher.id)})));
          }}/>
          <span>{teacher.name}</span>
        </label>)}
      </div>
      {!selected.length&&<small>{t('teachersRequired')}</small>}
    </fieldset>
    <fieldset className="batch-subjects">
      <legend>{t('subjectAssignments')}</legend>
      <p className="admin-help">{t('subjectAssignmentsHelp')}</p>
      <input type="hidden" name="subjectAssignments" value={JSON.stringify(subjects.map(({subjectBn,subjectEn,teachers})=>({subjectBn,subjectEn,teachers})))}/>
      <div className="batch-subject-list">
        {subjects.map((row,index)=><div className="batch-subject-row" key={row.key} data-batch-subject-row>
          <div className="batch-subject-heading"><strong>{t('subjectNumber',{number:index+1})}</strong><button type="button" className="admin-mini-button" onClick={()=>setSubjects(rows=>rows.filter(subject=>subject.key!==row.key))}>{t('removeSubject')}</button></div>
          <div className="batch-subject-names">
            <label>{t('subjectNameBn')}<input className="admin-input" data-subject-bn value={row.subjectBn} onChange={event=>updateSubject(row.key,{subjectBn:event.target.value})} minLength={2} maxLength={80} required/></label>
            <label>{t('subjectNameEn')}<input className="admin-input" data-subject-en value={row.subjectEn} onChange={event=>updateSubject(row.key,{subjectEn:event.target.value})} minLength={2} maxLength={80} required/></label>
          </div>
          <span className="batch-subject-label">{t('subjectTeachers')}</span>
          <div className="batch-teacher-options batch-subject-teachers">
            {available.map(teacher=><label key={teacher.id} className="batch-teacher-option"><input type="checkbox" data-subject-teacher={teacher.id} checked={row.teachers.includes(teacher.id)} onChange={event=>updateSubject(row.key,{teachers:event.target.checked?[...row.teachers,teacher.id]:row.teachers.filter(id=>id!==teacher.id)})}/><span>{teacher.name}</span></label>)}
          </div>
          {!row.teachers.length&&<small>{t('subjectTeachersRequired')}</small>}
        </div>)}
      </div>
      <button type="button" className="admin-mini-button" disabled={subjects.length>=20||!selected.length} onClick={()=>setSubjects(rows=>[...rows,{key:nextKey.current++,subjectBn:'',subjectEn:'',teachers:[]}])}>{t('addSubject')}</button>
    </fieldset>
  </>;
}
