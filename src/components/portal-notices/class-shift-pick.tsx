'use client';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import type {PostClass} from '@/lib/portal/class-posts';

/** Who it goes to: a class, then everybody in it or one of its shifts. */
export function ClassShiftPick({classes}:{classes:PostClass[]}){
  const t=useTranslations('classPost');
  const [id,setId]=useState(classes.length===1?classes[0].id:'');
  const shifts=classes.find(item=>item.id===id)?.shifts||[];
  return <>
    <label>{t('class')}
      <select className="admin-select" name="classGroup" required value={id} onChange={event=>setId(event.target.value)} data-post-class>
        <option value="">{t('chooseClass')}</option>
        {classes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <label hidden={!shifts.length}>{t('shift')}
      <select className="admin-select" name="shift" key={id} defaultValue="" data-post-shift>
        <option value="">{t('everyShift')}</option>
        {shifts.map(shift=><option key={shift.value} value={shift.value}>{shift.name}</option>)}
      </select>
    </label>
  </>;
}
