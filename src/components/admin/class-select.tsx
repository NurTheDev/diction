'use client';

import {useEffect,useRef,useState} from 'react';
import {useTranslations} from 'next-intl';
import {offeredGrades} from '@/lib/classes/class-catalog';
import {classLabelText,classLineOf,classOptionText,type Label,type Language} from '@/lib/classes/class-text';
import {LEAD_OFFERED_BATCHES} from '@/lib/leads/lead-class';
import type {Digits} from '@/lib/admin/format';

type CustomClass={value:string;label:string};

/**
 * A single class-label picker: Class 4-12 and the two Model Test batches, each offered once. Class 9, SSC 2028 and
 * "New 9" are the same students, so a row saved in one of those ways is the Class 9 line, still saved in its own
 * words. Other saved labels remain selectable (and unchanged) on edit.
 */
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
  // A line already saved in other words ("New 9", "SSC 2028") keeps those words as its value.
  const line=classLineOf(value,now),as=(own:string)=>own===line?value:own;
  const known=!!line||customClasses.some(option=>option.value===value);
  return <>
    <select ref={select} className="admin-select" id={id} name={typing?undefined:name}
      value={typing?'__custom__':value} required={required&&!typing}
      onChange={event=>{
        if(event.target.value==='__custom__'){
          setTyping(true);onChange('');
        }else{setTyping(false);onChange(event.target.value)}
      }}>
      <option value="">{t('classSelectPlaceholder')}</option>
      {value&&!known&&<option value={value}>{classLabelText(value,t,digits,language,now)}</option>}
      <optgroup label={t('classGroupRegular')}>
        {offeredGrades(line).map(grade=><option key={grade} value={as(grade)}>{classOptionText(grade,t,digits,language,now)}</option>)}
      </optgroup>
      <optgroup label={t('classGroupBatches')}>
        {LEAD_OFFERED_BATCHES.map(batch=><option key={batch.value} value={as(batch.value)}>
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
