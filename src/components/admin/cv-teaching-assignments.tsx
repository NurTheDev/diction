'use client';

import {useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {subjectLabel} from '@/lib/teachers/cv-ui';
import {ALL_SUBJECTS,SCIENCE_SUBJECTS,type TeachingAssignment} from '@/lib/teachers/teaching-assignments';
import {TEACHER_CLASS_LEVELS,TEACHER_SUBJECTS} from '@/lib/teachers/vocab';

const PRESETS=[
  {levels:['4','5','6','7','8'],subjects:ALL_SUBJECTS,key:'allMiddle'},
  {levels:['9','10'],subjects:SCIENCE_SUBJECTS,key:'science910'},
  {levels:['11','12'],subjects:['chemistry'],key:'chemistryHsc'},
] as const;

/** Presets save taps, but each class's individual subjects remain independently editable. */
export function CvTeachingAssignments({initial=[],digits='bn',resetKey}:{
  initial?:TeachingAssignment[];digits?:Digits;resetKey?:unknown;
}){
  const t=useTranslations('teacherCvs');
  const [pairs,setPairs]=useState<TeachingAssignment[]>(initial);
  const [touched,setTouched]=useState(false);
  useEffect(()=>{setPairs(initial);setTouched(false)},[resetKey]); // New quick-add record; keep edits on a duplicate prompt.
  const update=(levels:readonly string[],subjects:readonly string[],on:boolean)=>{
    setTouched(true);
    setPairs(current=>{
      const keys=new Set(current.map(pair=>`${pair.classLevel}:${pair.subject}`));
      for(const level of levels)for(const subject of subjects){
        const key=`${level}:${subject}`;
        if(on)keys.add(key);else keys.delete(key);
      }
      return [...keys].map(key=>{const [classLevel,subject]=key.split(':');return {classLevel,subject}});
    });
  };
  const picked=new Set(pairs.map(pair=>`${pair.classLevel}:${pair.subject}`));
  return <fieldset className="cv-teaching" data-cv-teaching="">
    <legend>{t('teaching.title')}</legend>
    <p className="admin-help">{t('teaching.hint')}</p>
    {(!initial.length&&!pairs.length)&&<p className="admin-help" data-cv-legacy="">{t('teaching.unverified')}</p>}
    <div className="cv-teaching-presets">
      {PRESETS.map(preset=><button type="button" key={preset.key} className="admin-mini-button"
        onClick={()=>update(preset.levels,preset.subjects,true)}>{preset.key==='allMiddle'?t('teaching.allMiddle'):
          preset.key==='science910'?t('teaching.science910'):t('teaching.chemistryHsc')}</button>)}
    </div>
    <div className="cv-teaching-classes">
      {TEACHER_CLASS_LEVELS.map(level=>{
        const selected=TEACHER_SUBJECTS.filter(subject=>picked.has(`${level}:${subject}`));
        return <details key={level} className="cv-teaching-class">
          <summary>{t('teaching.classNumber',{level:formatNumber(Number(level),digits)})} · {t('teaching.selected',{count:formatNumber(selected.length,digits)})}</summary>
          <div className="cv-teaching-tools">
            <button type="button" className="admin-mini-button" onClick={()=>update([level],ALL_SUBJECTS,true)}>{t('teaching.all')}</button>
            <button type="button" className="admin-mini-button" onClick={()=>update([level],TEACHER_SUBJECTS,false)}>{t('teaching.clear')}</button>
          </div>
          <div className="cv-teaching-options">
            {TEACHER_SUBJECTS.map(subject=><label className="admin-check" key={subject}>
              <input type="checkbox" checked={picked.has(`${level}:${subject}`)}
                onChange={event=>update([level],[subject],event.target.checked)}/>
              <span>{subjectLabel(t,subject)}</span>
            </label>)}
          </div>
        </details>;
      })}
    </div>
    {(touched||initial.length>0)&&<input type="hidden" name="teachingAssignments" value={JSON.stringify(pairs)}/>}
  </fieldset>;
}
