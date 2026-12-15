'use client';
import {useState} from 'react';
import {useTranslations} from 'next-intl';

type Teacher={id:string;name:string};
/** Checkbox inputs share a name, so FormData.getAll('teachers') submits every assignment. */
export function BatchTeacherPicker({teachers,initial=[]}:{teachers:Teacher[];initial?:string[]}){
  const t=useTranslations('batchAdmin');
  const [selected,setSelected]=useState<string[]>(initial);
  return <fieldset className="batch-teacher-picker">
    <legend>{t('teachers')}</legend>
    <p className="admin-help">{t('teachersHelp')}</p>
    <div className="batch-teacher-options">
      {teachers.map(teacher=><label key={teacher.id} className="batch-teacher-option">
        <input type="checkbox" name="teachers" value={teacher.id} checked={selected.includes(teacher.id)} onChange={event=>setSelected(current=>event.target.checked?[...current,teacher.id]:current.filter(id=>id!==teacher.id))}/>
        <span>{teacher.name}</span>
      </label>)}
    </div>
    {!selected.length&&<small>{t('teachersRequired')}</small>}
  </fieldset>;
}
