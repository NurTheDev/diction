'use client';
import {useActionState,useState} from 'react';
import {useTranslations} from 'next-intl';
import {startLeadTrial,type TrialState} from '@/actions/lead-trial';
import {Link} from '@/i18n/navigation';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {DEFAULT_TRIAL_DAYS,MAX_TRIAL_DAYS,nextClassDays} from '@/lib/leads/trial-program-rules';
import {dateDigits,dayHeaders,shortDate,type Language} from '@/components/admin/list-dates';
import {DatePopover} from '@/components/admin/popover';
import {classLabelText} from '@/lib/classes/class-text';
import {TrialReload,TrialResult} from './trial-result';

export type TrialClass={id:string;name:string;offDays:number[];holidays:string[]};
export type TrialBatchChoice={id:string;name:string;classGroup:string;days:number[];start:string;end:string};
const COUNTS=[1,2,DEFAULT_TRIAL_DAYS,5];

/** Two taps: the class and three dates are already chosen, so staff only confirm. */
export function TrialStart({lead,classLabel,suggested,classes,batches,today,digits,language}:{lead:string;classLabel:string;suggested:string[];
  classes:TrialClass[];batches:TrialBatchChoice[];today:string;digits:Digits;language:Language}){
  const t=useTranslations('trialProgram'),tl=useTranslations('leads');
  const [state,start,pending]=useActionState(startLeadTrial,{status:'idle'} as TrialState);
  const [classId,setClassId]=useState(suggested.length===1?suggested[0]:'');
  const [batchId,setBatchId]=useState('');
  const [count,setCount]=useState(DEFAULT_TRIAL_DAYS);
  const [other,setOther]=useState(false);
  const [changed,setChanged]=useState<string[]|null>(null);
  const group=classes.find(row=>row.id===classId);
  const own=batches.filter(row=>row.classGroup===classId);
  const batch=own.length===1?own[0]:own.find(row=>row.id===batchId);
  const dates=changed||(group?nextClassDays({from:today,count,weekdays:batch?.days,offDays:batch?.days.length?[]:group.offDays,holidays:group.holidays}):[]);
  const n=(value:number)=>formatNumber(value,dateDigits(digits,language));
  const weekday=(day:string)=>dayHeaders(language)[new Date(`${day}T00:00:00Z`).getUTCDay()];
  const length=(value:number,custom:boolean)=>{setCount(value);setOther(custom);setChanged(null)};
  if(!classes.length)return <section className="admin-panel"><div className="admin-panel-body">
    <p className="admin-feedback error">{t('noClassAtAll')} <Link href="/admin/classes?setup=1">{t('setupClasses')}</Link></p>
  </div></section>;
  const option=(row:TrialClass)=><option key={row.id} value={row.id}>{row.name}</option>;
  return <section className="admin-panel" data-trial-start><div className="admin-panel-body">
    <p>{t('visitorClass')}: <strong>{classLabel?classLabelText(classLabel,(key,params)=>tl(key as 'colClass',params),digits,language):t('unknownClass')}</strong></p>
    <form action={start} className="trial-form">
      <input type="hidden" name="lead" value={lead}/>
      <label>{t('classGroup')}<select name="classGroup" className="admin-select" required value={classId}
        onChange={event=>{setClassId(event.target.value);setBatchId('');setChanged(null)}}>
        <option value="">{t('chooseClass')}</option>
        {suggested.length?<><optgroup label={t('fitsVisitor')}>{classes.filter(row=>suggested.includes(row.id)).map(option)}</optgroup>
          <optgroup label={t('otherClasses')}>{classes.filter(row=>!suggested.includes(row.id)).map(option)}</optgroup></>:classes.map(option)}
      </select></label>
      {own.length>1?<label>{t('regularBatch')}<select name="batch" className="admin-select" value={batchId}
        onChange={event=>{setBatchId(event.target.value);setChanged(null)}}>
        <option value="">{t('noBatchYet')}</option>{own.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>:batch&&<input type="hidden" name="batch" value={batch.id}/>}
      {batch?.start&&<p className="admin-help trial-wide">{own.length===1&&`${batch.name} · `}{t('batchHours',{start:batch.start,end:batch.end})}</p>}
      <fieldset className="trial-length trial-wide"><legend>{t('howMany')}</legend>
        {COUNTS.map(value=><button key={value} type="button" className="admin-mini-button" aria-pressed={!other&&count===value}
          onClick={()=>length(value,false)}>{t('dayCount',{count:n(value),value})}</button>)}
        <button type="button" className="admin-mini-button" aria-pressed={other} onClick={()=>length(count,true)}>{t('otherCount')}</button>
        {other&&<input type="number" inputMode="numeric" className="admin-input" aria-label={t('howMany')} min={1} max={MAX_TRIAL_DAYS} value={count}
          onChange={event=>length(Math.min(MAX_TRIAL_DAYS,Math.max(1,Number(event.target.value)||1)),true)}/>}
      </fieldset>
      {!!dates.length&&<fieldset className="trial-dates trial-wide"><legend>{t('trialDates')}</legend>
        {dates.map(day=><span key={day} data-trial-date={day}><input type="hidden" name="day" value={day}/>
          <DatePopover digits={digits} language={language} label={`${weekday(day)} · ${shortDate(day,digits,language)}`}
            onPick={next=>setChanged([...new Set(dates.map(old=>old===day?next:old))].sort())}/></span>)}
        <small className="admin-help">{t('changeDate')}</small>
      </fieldset>}
      <button className="button button-navy" disabled={pending||!group||!dates.length} data-trial-submit>{t('start')}</button>
    </form><TrialResult state={state}/><TrialReload state={state}/>
    <p className="admin-help">{t('freeNote')}</p>
  </div></section>;
}
