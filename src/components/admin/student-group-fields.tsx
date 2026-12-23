'use client';
/** The group box on a student form, with the subjects that come with it ticked. Untick a 4th subject once. */
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {STUDENT_GROUPS,isStudentGroup,planSubjects,takesSubject,type GroupChoice,type SubjectPlan} from '@/lib/exams/subject-groups';

export function GroupSelect({value,onChange,defaultValue}:{value?:string;onChange?:(group:string)=>void;defaultValue?:string}){
  const t=useTranslations('exams.groups');
  return <label>{t('label')}<select className="admin-select" name="group" value={value} defaultValue={defaultValue} data-student-group
    onChange={onChange&&(event=>onChange(event.target.value))}>
    <option value="">{t('notSet')}</option>
    {STUDENT_GROUPS.map(group=><option key={group} value={group}>{t(group)}</option>)}
  </select></label>;
}

export function StudentGroupFields({plan,saved}:{plan:SubjectPlan;saved?:GroupChoice}){
  const t=useTranslations('exams.groups');
  const [group,setGroup]=useState(saved?.group||'');
  // Another group starts from its own usual subjects.
  const takes=isStudentGroup(group)?takesSubject(plan,group===saved?.group?saved:{group}):null;
  return <>
    <GroupSelect value={group} onChange={setGroup}/>
    {takes&&<details className="csf-full exam-subject-picker" data-student-subjects key={group}>
      <summary>{t('subjectsOf')}</summary>
      <fieldset className="student-group-subjects"><legend className="admin-help">{t('subjectsHelp')}</legend>
        <input type="hidden" name="groupSubjects" value="shown"/>
        {planSubjects(plan).map(name=><label key={name}><input type="checkbox" name="groupSubject" value={name} defaultChecked={takes(name)}/>{name}</label>)}
      </fieldset>
    </details>}
  </>;
}
