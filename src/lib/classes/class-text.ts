/** How a class is written on screen. Pure, so pages on the server and forms in the browser use the same words. */
import {CLASS_GRADES,examBatches,examOfGrade} from './class-catalog';
import {LEAD_OFFERED_BATCHES,LEAD_SPECIAL_BATCHES,normalizeClassLabel} from '@/lib/leads/lead-class';
import {dhakaCalendar} from '@/lib/center/month-status';
import {formatClass,formatNumber,type Digits} from '@/lib/admin/format';

export type Language='bn'|'en';
export type Label=(key:string,params?:Record<string,string>)=>string;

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

/** A class as a list offers it, with the exam it sits: "Class 9 (SSC 2028)". */
export function classOptionText(grade:string,t:Label,digits:Digits,language:Language,now=new Date()):string{
  const name=formatClass(grade,digits,language,t('colClass')),sits=examOfGrade(grade,now);
  return sits?`${name} (${t(sits.exam==='ssc'?'classSsc':'classHsc')} ${formatNumber(sits.year,digits)})`:name;
}

/**
 * Which line of a class list a saved label already is: "New 9", "IX" and "SSC 2028" are all the Class 9 line, and a
 * batch in its exam year is the Model Test line. "" when it is none of them, such as a class typed by hand.
 */
export function classLineOf(value:string,now=new Date()):string{
  if(LEAD_OFFERED_BATCHES.some(batch=>batch.value===value))return value;
  const read=normalizeClassLabel(value,now),{year}=dhakaCalendar(now);
  if(read.flags.length||!read.classGroup||read.examYear&&read.examYear<year)return '';
  return read.exam&&read.examYear===year?`${read.exam.toUpperCase()} Model Test`:String(read.classGroup);
}
