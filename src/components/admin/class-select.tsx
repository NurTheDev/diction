'use client';

import {useEffect,useRef,useState} from 'react';
import {useTranslations} from 'next-intl';
import {CLASS_GRADES,examBatches} from '@/lib/classes/class-catalog';
import {LEAD_SPECIAL_BATCHES} from '@/lib/leads/lead-class';
import {formatClass,formatNumber,type Digits} from '@/lib/admin/format';

type Language='bn'|'en';
type Label=(key:string,params?:Record<string,string>)=>string;
type CustomClass={value:string;label:string};

/** A saved class/batch label is never rewritten merely because its displayed wording changes. */
export function classLabelText(value:string,t:Label,digits:Digits,language:Language,now=new Date()):string{
  if(CLASS_GRADES.some(grade=>grade===value))return formatClass(value,digits,language,t('colClass'));
  const batch=examBatches(now).find(option=>option.value===value);
  if(batch){
    const title=`${t(batch.exam==='ssc'?'classSsc':'classHsc')} ${formatNumber(batch.year,digits)}`;
    return `${title} ${batch.grade===null?t('classBatchExamYear'):
      t('classBatchNow',{class:formatClass(batch.grade,digits,language,t('colClass'))})}`;
  }
  const special=LEAD_SPECIAL_BATCHES.find(option=>option.value===value);
  return special?t(special.labelKey):value;
}

/** A single class-label picker. Unknown saved labels remain selectable (and unchanged) on edit. */
export function ClassSelect({name='classLabel',value,onChange,digits,language,id,required=false,
  allowCustom=true,customClasses=[],now}:{
  name?:string;value:string;onChange:(next:string)=>void;digits:Digits;language:Language;
  id?:string;required?:boolean;allowCustom?:boolean;customClasses?:CustomClass[];now?:Date;
}){
  const translate=useTranslations('leads');
  const t:Label=(key,params)=>translate(key as 'colClass',params);
  const [typing,setTyping]=useState(false);
  const select=useRef<HTMLSelectElement>(null);
  // React resets a form after its action, and a controlled <select> then shows its first option.
  useEffect(()=>{if(select.current)select.current.value=typing?'__custom__':value});
  const batches=examBatches(now);
  const options=new Set<string>([...CLASS_GRADES,...batches.map(batch=>batch.value),
    ...LEAD_SPECIAL_BATCHES.map(batch=>batch.value),...customClasses.map(option=>option.value)]);
  return <>
    <select ref={select} className="admin-select" id={id} name={typing?undefined:name}
      value={typing?'__custom__':value} required={required&&!typing}
      onChange={event=>{
        if(event.target.value==='__custom__'){
          setTyping(true);onChange('');
        }else{setTyping(false);onChange(event.target.value)}
      }}>
      <option value="">{t('classSelectPlaceholder')}</option>
      {value&&!options.has(value)&&<option value={value}>{classLabelText(value,t,digits,language,now)}</option>}
      <optgroup label={t('classGroupRegular')}>
        {CLASS_GRADES.map(grade=><option key={grade} value={grade}>{classLabelText(grade,t,digits,language,now)}</option>)}
      </optgroup>
      {(['ssc','hsc'] as const).map(exam=><optgroup key={exam} label={t(exam==='ssc'?'classSsc':'classHsc')}>
        {batches.filter(batch=>batch.exam===exam).map(batch=><option key={batch.key} value={batch.value}>
          {classLabelText(batch.value,t,digits,language,now)}
        </option>)}
      </optgroup>)}
      <optgroup label={t('classGroupBatches')}>
        {LEAD_SPECIAL_BATCHES.map(batch=><option key={batch.value} value={batch.value}>
          {t(batch.labelKey)}</option>)}
      </optgroup>
      {customClasses.length>0&&<optgroup label={t('classGroupCustom')}>
        {customClasses.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
      </optgroup>}
      {allowCustom&&<option value="__custom__">{t('classOther')}</option>}
    </select>
    {typing&&allowCustom&&<input className="admin-input" name={name} value={value}
      onChange={event=>onChange(event.target.value)} required={required} maxLength={60}
      placeholder={t('classOtherPlaceholder')} autoComplete="off"/>}
  </>;
}
