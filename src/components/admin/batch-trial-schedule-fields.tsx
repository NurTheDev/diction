'use client';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {trialWeekdays} from '@/lib/leads/trial-batch-rules';

export type ClassChoice={id:string;name:string;grade:number;year:number};
/** A regular batch can exist without trial availability; a trial requires a linked class and weekly hours. */
export function BatchTrialScheduleFields({classes,grade,initial}:{classes:ClassChoice[];grade:string;
  initial?:{classGroup:string;trialWeekdays:number[];trialStart:string;trialEnd:string}}){
  const t=useTranslations('trialProgram');
  const [linked,setLinked]=useState(initial?.classGroup||'');
  const [days,setDays]=useState<number[]>(initial?.trialWeekdays||[]);
  const eligible=classes.filter(group=>String(group.grade)===grade);
  return <fieldset className="batch-trial-fields" data-batch-trial-schedule>
    <legend>{t('batchScheduleTitle')}</legend>
    <p className="admin-help">{t('batchScheduleHelp')}</p>
    <label>{t('classGroup')}
      <select name="classGroup" className="admin-select" value={linked} onChange={event=>setLinked(event.target.value)}>
        <option value="">{t('unlinkedBatch')}</option>
        {eligible.map(group=><option value={group.id} key={group.id}>{group.name} · {group.year}</option>)}
      </select></label>
    <div className="batch-trial-days" role="group" aria-label={t('weeklyDays')}>
      {trialWeekdays.map(day=><label key={day} className="admin-check"><input type="checkbox" name="trialWeekdays"
        value={day} checked={days.includes(day)} onChange={event=>setDays(current=>event.target.checked?[...current,day].sort():current.filter(item=>item!==day))}/>
        {t(`weekday.${day}`)}</label>)}
    </div>
    <label>{t('batchStart')}<input name="trialStart" type="time" className="admin-input" defaultValue={initial?.trialStart||''}/></label>
    <label>{t('batchEnd')}<input name="trialEnd" type="time" className="admin-input" defaultValue={initial?.trialEnd||''}/></label>
  </fieldset>;
}
