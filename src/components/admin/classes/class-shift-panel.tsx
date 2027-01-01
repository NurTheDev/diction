'use client';
import {useState,useTransition} from 'react';
import {useTranslations} from 'next-intl';
import {Moon,Plus,Sun,Sunrise,Sunset,Users,X} from 'lucide-react';
import {changeShiftAction,putInShiftAction,type ClassActionState} from '@/actions/class-admin';
import {Link,useRouter} from '@/i18n/navigation';
import {formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import {CLASS_SHIFT_KEYS,shiftLabelsOf,type ClassShiftKey} from '@/lib/classes/class-shared';
import {FormBox} from '@/components/admin/form-box';
import {showRecycleToast} from '@/components/admin/recycle-toast-host';
import {SubmitButton} from '@/components/admin/submit-button';

export type ShiftPupil={id:string;name:string;roll:string;shift:string};
const ICON={morning:Sunrise,day:Sun,evening:Sunset,night:Moon};

/** The four shifts of one class: one tap adds one, each says how many sit in it, and students are put in by ticking names. */
export function ClassShiftPanel({classId,runs,pupils,chosen,home,digits,canEdit,canMove}:{
  classId:string;runs:string[];pupils:ShiftPupil[];chosen:string;home:string;digits:Digits;canEdit:boolean;canMove:boolean;
}){
  const t=useTranslations('classAdmin'),p=useTranslations('classAdmin.shiftPanel'),router=useRouter();
  const labels=shiftLabelsOf(key=>t(key)),many=runs.length>1;
  const [busy,start]=useTransition(),[filling,setFilling]=useState<ClassShiftKey|null>(null),[picked,setPicked]=useState<string[]>([]);
  const number=(value:number)=>formatNumber(value,digits);
  const inShift=(shift:string)=>pupils.filter(pupil=>many?pupil.shift===shift:runs[0]===shift);
  const none=many?pupils.filter(pupil=>!runs.includes(pupil.shift)):[];
  const save=(work:()=>Promise<ClassActionState>,done?:()=>void)=>start(async()=>{
    const reply=await work().catch(():ClassActionState=>({status:'error'})),ok=reply.status==='ok';
    showRecycleToast({state:{status:ok?'ok':'error'},success:reply.message||'',error:reply.message||t('saveFailed')});
    if(ok)done?.();
    router.refresh();
  });
  const fill=(shift:ClassShiftKey)=>{setPicked([]);setFilling(shift)};
  const others=filling?pupils.filter(pupil=>pupil.shift!==filling):[];
  return <section className="cs-panel" aria-labelledby="cs-title" data-class-shift-panel>
    <header><h2 id="cs-title">{p('title')}</h2><p>{p(many?'helpMany':'help')}</p></header>
    <ul>{CLASS_SHIFT_KEYS.map(shift=>{
      const Icon=ICON[shift],on=runs.includes(shift),count=inShift(shift).length;
      if(!on)return canEdit?<li key={shift}><button type="button" className="cs-add" disabled={busy} data-shift-add={shift}
        onClick={()=>save(()=>changeShiftAction(classId,shift,true))}><Plus size={17} aria-hidden="true"/>{p('add',{shift:labels[shift]})}</button></li>:null;
      const body=<><Icon size={20} aria-hidden="true"/><span><strong>{labels[shift]}</strong><small>{p('students',{count:number(count)})}</small></span></>;
      return <li key={shift} className="cs-on" data-shift-on={shift} data-count={count} data-chosen={chosen===shift||undefined}>
        {many?<Link href={chosen===shift?home:`${home}?shift=${shift}`} scroll={false} className="cs-name" aria-current={chosen===shift?'true':undefined} data-shift-show={shift}>{body}</Link>
          :<span className="cs-name">{body}</span>}
        {many&&canMove&&count<pupils.length&&<button type="button" className="cs-icon" disabled={busy} onClick={()=>fill(shift)} data-shift-fill={shift}
          aria-label={p('fill',{shift:labels[shift]})} title={p('fill',{shift:labels[shift]})}><Users size={17} aria-hidden="true"/></button>}
        {many&&canEdit&&!count&&<button type="button" className="cs-icon" disabled={busy} data-shift-remove={shift} aria-label={p('remove',{shift:labels[shift]})}
          title={p('remove',{shift:labels[shift]})} onClick={()=>save(()=>changeShiftAction(classId,shift,false))}><X size={17} aria-hidden="true"/></button>}
      </li>;
    })}</ul>
    {none.length>0&&<p className="cs-none" data-shift-none>{p('none',{count:number(none.length)})}</p>}
    {filling&&<FormBox title={p('fill',{shift:labels[filling]})} help={p('fillHelp')} closeOnSave={false} onClose={()=>setFilling(null)}>
      <form className="cs-fill" onSubmit={event=>{event.preventDefault();save(()=>putInShiftAction(classId,filling,picked),()=>setFilling(null))}}>
        <label className="admin-check cs-all"><input type="checkbox" checked={picked.length===others.length} data-shift-all
          onChange={event=>setPicked(event.target.checked?others.map(pupil=>pupil.id):[])}/>{p('all',{count:number(others.length)})}</label>
        <ul>{others.map(pupil=><li key={pupil.id}><label className="admin-check">
          <input type="checkbox" checked={picked.includes(pupil.id)} data-shift-pupil={pupil.id}
            onChange={event=>setPicked(current=>event.target.checked?[...current,pupil.id]:current.filter(id=>id!==pupil.id))}/>
          <span>{pupil.roll&&<small>{formatDigits(pupil.roll,digits)}</small>} {pupil.name}</span>
          <em>{runs.includes(pupil.shift)?labels[pupil.shift as ClassShiftKey]||pupil.shift:p('noShift')}</em></label></li>)}</ul>
        <div className="form-box-foot"><SubmitButton pending={busy} disabled={!picked.length} busyLabel={t('saving')} data-shift-fill-save
          label={p('put',{count:number(picked.length),shift:labels[filling]})}/></div>
      </form>
    </FormBox>}
  </section>;
}
