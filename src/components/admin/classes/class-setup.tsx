'use client';
import {useActionState,useEffect,useRef,useState} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from 'next/navigation';
import {ListPlus,X} from 'lucide-react';
import {setupClassYearAction,type ClassActionState} from '@/actions/class-admin';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {TAUGHT_GRADES,cohortOf} from '@/lib/classes/class-catalog';
import {CLASS_SHIFT_KEYS} from '@/lib/classes/class-shared';
import {lastYearRows,setupKeys,standardKeys,yearCohorts} from '@/lib/classes/class-setup';
import type {ClassCardView} from '@/lib/classes/class-shared';
import {SubmitButton} from '@/components/admin/submit-button';
import {showRecycleToast} from '@/components/admin/toast-bus';

const SHIFT_LABEL={morning:'shiftMorning',day:'shiftDay',evening:'shiftEvening',night:'shiftNight'} as const;

const yearClass=(card:ClassCardView)=>({id:card.id,name:{bn:card.nameBn,en:card.nameEn},level:card.level,year:card.academicYear,active:card.active,fee:card.monthlyFee});

/** "Set up classes for a year": tick the classes the center teaches, press once. */
export function ClassSetup({cards,year,nextFirst,digits,initialOpen=false}:{
  cards:ClassCardView[];year:number;nextFirst:boolean;digits:Digits;initialOpen?:boolean;
}){
  const t=useTranslations('classAdmin');
  const [open,setOpen]=useState(initialOpen);
  // The year's classes arrive by themselves; this door is for bringing back one that was closed or deleted.
  const classes=cards.map(yearClass),month=nextFirst?12:1;
  const missing=(of:number)=>{const have=yearCohorts(classes,of);return standardKeys(of,{year,month}).some(key=>!have.has(cohortOf(key,of)))};
  if(!initialOpen&&!open&&!missing(year)&&!(nextFirst&&missing(year+1)))return null;
  return <>
    <button type="button" className="cm-btn cm-btn-ghost cm-head-action" data-class-setup onClick={()=>setOpen(true)}>
      <ListPlus size={17} aria-hidden="true"/>{t('setup.open')}</button>
    {open&&<SetupDialog cards={cards} years={[year,year+1]} first={nextFirst?year+1:year} digits={digits} onClose={()=>setOpen(false)}/>}
  </>;
}

function SetupDialog({cards,years,first,digits,onClose}:{cards:ClassCardView[];years:number[];first:number;digits:Digits;onClose:()=>void}){
  const t=useTranslations('classAdmin'),tl=useTranslations('leads'),router=useRouter();
  const dialog=useRef<HTMLDialogElement>(null);
  const [year,setYear]=useState(first),[picked,setPicked]=useState<string[]>([]);
  const [state,action,pending]=useActionState(async(previous:ClassActionState,form:FormData)=>{
    const next=await setupClassYearAction(previous,form);
    if(next.status==='ok'){
      showRecycleToast({state:{status:'ok'},success:String(next.message||''),error:''});
      router.refresh();dialog.current?.close();
    }
    return next;
  },{status:'idle'});
  useEffect(()=>{if(dialog.current&&!dialog.current.open)dialog.current.showModal()},[]);
  const classes=cards.map(yearClass);
  const taken=yearCohorts(classes,year),last=lastYearRows(classes,year);
  const exists=(key:string)=>taken.has(cohortOf(key,year));
  const label=(key:string)=>{
    const exam=/^(ssc|hsc)-/.exec(key)?.[1];
    return exam?tl(`classBatches.${exam as 'ssc'|'hsc'}ModelTest`):(t.raw('levels') as string[])[Number(key.slice(1))-1];
  };
  const tick=(keys:string[])=>setPicked(current=>[...new Set([...current,...keys.filter(key=>!exists(key))])]);
  return <dialog ref={dialog} className="cm-modal" aria-labelledby="class-setup-title" onClose={onClose} data-class-setup-dialog>
    <header className="cm-modal-head">
      <span className="cm-modal-icon" aria-hidden="true"><ListPlus size={20}/></span>
      <h2 id="class-setup-title">{t('setup.title')}</h2>
      <button type="button" className="cm-close" onClick={()=>dialog.current?.close()} aria-label={t('close')}><X size={18} aria-hidden="true"/></button>
    </header>
    <div className="cm-modal-scroll">
      {/* A refused save keeps every tick and fee: only the operator empties this form. */}
      <form className="cm-form" action={action} onReset={event=>event.preventDefault()}>
        <label className="cm-field">{t('yearLabel')}
          <select className="admin-select" name="year" value={year} onChange={event=>{setYear(Number(event.target.value));setPicked([])}}>
            {years.map(option=><option key={option} value={option}>{formatNumber(option,digits)}</option>)}
          </select></label>
        <div className="cm-setup-quick">
          <button type="button" className="cm-btn cm-btn-soft cm-btn-sm" onClick={()=>tick(TAUGHT_GRADES.map(grade=>`c${grade}`))}>{t('setup.allGrades')}</button>
          <button type="button" className="cm-btn cm-btn-soft cm-btn-sm" onClick={()=>tick([`ssc-${year}`])}>{label(`ssc-${year}`)}</button>
          <button type="button" className="cm-btn cm-btn-soft cm-btn-sm" onClick={()=>tick([`hsc-${year}`])}>{label(`hsc-${year}`)}</button>
          {last.size>0&&<button type="button" className="cm-btn cm-btn-soft cm-btn-sm" onClick={()=>tick([...last.keys()])}>{t('setup.copyLast')}</button>}
        </div>
        <ul className="cm-setup-rows" key={year}>
          {setupKeys(year).map(key=><li key={key} data-class-setup-row={key}>
            <label className="admin-check">
              <input type="checkbox" name="keys" value={key} disabled={exists(key)} checked={exists(key)||picked.includes(key)}
                onChange={event=>setPicked(current=>event.target.checked?[...current,key]:current.filter(item=>item!==key))}/>
              {label(key)}</label>
            {exists(key)?<small className="admin-help">{t('setup.already')}</small>
              :picked.includes(key)&&<input className="admin-input" name={`fee:${key}`} inputMode="numeric" maxLength={9}
                aria-label={`${t('feeLabel')}: ${label(key)}`}
                placeholder={last.get(key)?t('setup.lastFee',{amount:formatNumber(last.get(key)||0,digits)}):t('feePlaceholder')}/>}
          </li>)}
        </ul>
        <fieldset className="admin-check-group cm-group"><legend>{t('shiftsLabel')}</legend>
          {CLASS_SHIFT_KEYS.map(key=><label className="admin-check cm-chip-check" key={key}>
            <input type="checkbox" name="shifts" value={key}/>{t(SHIFT_LABEL[key])}</label>)}
        </fieldset>
        {state.status!=='idle'&&state.status!=='ok'&&<p className="admin-feedback error" role="alert">
          {state.status==='invalid'?t('invalid'):state.status==='duplicate'?t('duplicate'):t('saveFailed')}</p>}
        <div className="routine-form-actions cm-actions">
          <SubmitButton pending={pending} disabled={!picked.length} busyLabel={t('saving')} label={t('setup.save',{count:formatNumber(picked.length,digits)})} data-class-setup-save/>
        </div>
      </form>
    </div>
  </dialog>;
}
