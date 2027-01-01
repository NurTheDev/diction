'use client';
import {useTranslations} from 'next-intl';
import {normalizeClassLabel} from '@/lib/leads/lead-class';
import {groupLabel,mediumLabel,shiftLabel} from '@/lib/leads/lead-ui';
import {TapChoice} from '@/components/admin/tap-choice';

export type LeadTapValues={shift:string;group:string;medium:string};
export const NO_TAPS:LeadTapValues={shift:'',group:'',medium:''};

/** Shift, group and version of a new visitor. A group exists only from class 9 up, SSC and HSC included. */
export function LeadTaps({classLabel,value,onChange}:{classLabel:string;value:LeadTapValues;onChange:(value:LeadTapValues)=>void}){
  const t=useTranslations('leads');
  const read=normalizeClassLabel(classLabel);
  const pick=(key:keyof LeadTapValues)=>(next:string)=>onChange({...value,[key]:next});
  return <div className="lead-taps">
    <TapChoice label={t('shift')} name="shift" value={value.shift} onChange={pick('shift')}
      options={(['morning','day','evening','night'] as const).map(key=>[key,shiftLabel(t,key)] as const)}/>
    {(!!read.exam||(read.classGroup??0)>=9)&&<TapChoice label={t('group')} name="group" value={value.group} onChange={pick('group')}
      options={(['science','arts','commerce'] as const).map(key=>[key,groupLabel(t,key)] as const)}/>}
    <TapChoice label={t('medium')} name="medium" value={value.medium} onChange={pick('medium')}
      options={(['bangla','english_version'] as const).map(key=>[key,mediumLabel(t,key)] as const)}/>
  </div>;
}
