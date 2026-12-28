'use client';
/**
 * The routine maker's box: say when a day starts and who teaches what, look at the week it makes, save it.
 *
 * Nothing is written until Save. In the week it shows, two taps change places: the first picks a period,
 * the second says where it goes. Times and teachers are checked again on the server when it is saved.
 */
import {useContext,useRef,useState,type FormEvent} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {useRouter} from 'next/navigation';
import {Plus,Shuffle,Sparkles,Trash2} from 'lucide-react';
import {makeWeekAction,saveWeekAction,type RoutineActionState} from '@/actions/routine';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {busyWith,type RoutineSlot} from '@/lib/routine/conflicts';
import {daySlots,sharePeriods,type MadePeriod,type MadeWeek} from '@/lib/routine/maker';
import type {SubjectName} from '@/lib/routine/subject-names';
import {DEFAULT_PERIOD_MINUTES,rangeWord} from '@/lib/routine/time';
import {FormBoxContext} from './form-box-context';
import {TimeField,useClashSentence} from './routine-drawer';
import {SubmitButton} from './submit-button';

export interface MakerRow extends SubjectName{teacher:string;perWeek:number}
type Clock={start:string;minutes:string;count:string;breakAfter:string;breakMinutes:string};
type Cell={weekday:number;slot:number};

export function RoutineMaker({classId,shift,weekdays,open,filled,teachers,rows:first,known,busy,digits}:{
  classId:string;shift:string;weekdays:string[];
  /** Empty class days, and class days that already have periods. */
  open:number[];filled:number[];
  teachers:{id:string;name:string}[];rows:MakerRow[];known:SubjectName[];busy:RoutineSlot[];digits:Digits;
}){
  const t=useTranslations('routine'),router=useRouter(),done=useContext(FormBoxContext),sentence=useClashSentence();
  const english=useLocale()==='en',shown=(name:SubjectName)=>(english&&name.en)||name.bn;
  const [clock,setClock]=useState<Clock>({start:'08:00',minutes:String(DEFAULT_PERIOD_MINUTES),count:'4',breakAfter:'0',breakMinutes:'10'});
  // A week without an empty day can only be made by replacing.
  const [replace,setReplace]=useState(!open.length&&filled.length>0);
  const days=[...open,...(replace?filled:[])].sort((a,b)=>a-b);
  const slotsOf=(own:Clock)=>daySlots({start:own.start,minutes:Number(own.minutes),count:Number(own.count),breakAfter:Number(own.breakAfter),breakMinutes:Number(own.breakMinutes)});
  const slots=slotsOf(clock),cells=days.length*slots.length;
  // The site shares the periods out until somebody writes a number.
  const [own,setOwn]=useState(first.every(row=>row.perWeek>0));
  const [typed,setTyped]=useState<MakerRow[]>(first);
  const named=typed.filter(row=>row.bn.trim()).length,share=sharePeriods(cells,named);
  let at=0;
  const rows=own?typed:typed.map(row=>({...row,perWeek:row.bn.trim()?share[at++]:0}));
  const asked=rows.reduce((sum,row)=>sum+(row.bn.trim()?row.perWeek:0),0);
  const [seed,setSeed]=useState(0),[week,setWeek]=useState<MadeWeek|null>(null),[picked,setPicked]=useState<Cell|null>(null);
  const [pending,setPending]=useState<''|'make'|'save'>(''),[answer,setAnswer]=useState<RoutineActionState>({status:'idle'});
  const plan=useRef<HTMLElement>(null);
  const stale=()=>{setWeek(null);setPicked(null);setAnswer({status:'idle'})};
  const setTime=(patch:Partial<Clock>)=>{
    const next={...clock,...patch};
    setClock({...next,breakAfter:Number(next.breakAfter)<Number(next.count)?next.breakAfter:'0'});stale();
  };
  const setRow=(index:number,patch:Partial<MakerRow>)=>{setTyped(rows.map((row,i)=>i===index?{...row,...patch}:row));stale()};
  const number=(value:number)=>formatNumber(value,digits);
  const base=()=>({classId,shift,replace,subjects:rows.filter(row=>row.bn.trim()).map(row=>({...row,bn:row.bn.trim()}))});

  const make=async(next:number)=>{
    setPending('make');setPicked(null);
    const result=await makeWeekAction({...base(),...clock,seed:next}).catch(():RoutineActionState=>({status:'error'}));
    setPending('');setAnswer(result);
    if(result.week){setWeek(result.week);setSeed(next);requestAnimationFrame(()=>plan.current?.scrollIntoView({block:'start'}))}
  };
  const save=async()=>{
    if(!week)return;
    setPending('save');
    const result=await saveWeekAction({...base(),periods:week.periods}).catch(():RoutineActionState=>({status:'error'}));
    setPending('');setAnswer(result);
    if(result.status!=='ok')return;
    done?.(result.message||'');router.refresh();
  };
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();void(week?save():make(seed))};
  const periodAt=(cell:Cell)=>week?.periods.find(period=>period.weekday===cell.weekday&&period.start===slots[cell.slot]?.start);
  const tap=(cell:Cell)=>{
    if(!week)return;
    if(!picked){if(periodAt(cell))setPicked(cell);return}
    const from=periodAt(picked),to=periodAt(cell);
    const put=(period:MadePeriod,into:Cell):MadePeriod=>({...period,weekday:into.weekday,...slots[into.slot]});
    if(from&&from!==to)setWeek({...week,periods:week.periods.map(period=>period===from?put(from,cell):period===to?put(to,picked):period)});
    setPicked(null);setAnswer({status:'idle'});
  };
  const colour=(period:MadePeriod)=>rows.findIndex(row=>row.bn.trim()===period.subjectBn)%8;
  const problem=answer.status==='clash'?'':answer.status==='missing'?t('common.missing'):answer.status==='error'?t('common.failed')
    :answer.status!=='invalid'?'':answer.fields?.includes('days')?t('maker.daysChanged'):answer.fields?.includes('teacher')?t('maker.teacherGone'):t('maker.check');

  return <form className="rmk" onSubmit={submit} data-routine-maker>
    <fieldset className="rmk-clock"><legend>{t('maker.dayTitle')}</legend>
      <label className="rmk-start">{t('maker.start')}<TimeField name="start" value={clock.start} digits={digits} onChange={start=>setTime({start})}/></label>
      <label>{t('maker.count')}<select className="admin-select" value={clock.count} onChange={event=>setTime({count:event.target.value})} data-maker-count>
        {Array.from({length:10},(_,index)=><option key={index} value={index+1}>{number(index+1)}</option>)}</select></label>
      <label>{t('maker.minutes')}<select className="admin-select" value={clock.minutes} onChange={event=>setTime({minutes:event.target.value})} data-maker-minutes>
        {[30,35,40,45,50,60,75,90,120].map(value=><option key={value} value={value}>{number(value)}</option>)}</select></label>
      <label>{t('maker.breakAfter')}<select className="admin-select" value={clock.breakAfter} onChange={event=>setTime({breakAfter:event.target.value})} data-maker-break>
        <option value="0">{t('maker.noBreak')}</option>
        {Array.from({length:Math.max(0,Number(clock.count)-1)},(_,index)=><option key={index} value={index+1}>{t('maker.afterPeriod',{number:number(index+1)})}</option>)}</select></label>
      {clock.breakAfter!=='0'&&<label>{t('maker.breakMinutes')}<select className="admin-select" value={clock.breakMinutes} onChange={event=>setTime({breakMinutes:event.target.value})}>
        {[5,10,15,20,30,45,60].map(value=><option key={value} value={value}>{number(value)}</option>)}</select></label>}
    </fieldset>
    {filled.length>0&&<label className="rmk-replace"><input type="checkbox" checked={replace} onChange={event=>{setReplace(event.target.checked);stale()}} data-maker-replace/>
      <span>{t('maker.replace')}<small>{t('maker.replaceHelp')}</small></span></label>}
    {!days.length?<p className="rm-note" role="status" data-maker-no-days>{t('maker.noDays')}</p>:<>
      <fieldset className="rmk-rows"><legend>{t('maker.subjectsTitle')}</legend>
        <datalist id="rmk-known">{known.map(name=><option key={name.bn} value={shown(name)}/>)}</datalist>
        {rows.map((row,index)=><div className="rmk-row" key={index} data-maker-row>
          <input className="admin-input" list="rmk-known" maxLength={200} placeholder={t('assignment.headSubject')} aria-label={t('assignment.headSubject')} value={shown(row)}
            onChange={event=>{const text=event.target.value,match=known.find(name=>name.bn===text.trim()||name.en===text.trim());setRow(index,match||{bn:text,en:''})}}/>
          <select className="admin-select" aria-label={t('period.teacher')} value={row.teacher} onChange={event=>setRow(index,{teacher:event.target.value})}>
            <option value="">{t('period.teacherNone')}</option>
            {teachers.map(teacher=><option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}</select>
          <label className="rmk-week"><span>{t('assignment.headPeriods')}</span>
            <select className="admin-select" value={row.perWeek} onChange={event=>{setOwn(true);setRow(index,{perWeek:Number(event.target.value)})}} data-maker-per-week>
              {Array.from({length:Math.max(15,row.perWeek+1)},(_,value)=><option key={value} value={value}>{number(value)}</option>)}</select></label>
          <button type="button" className="rm-btn rm-btn-ghost rmk-drop" aria-label={t('maker.dropSubject')} disabled={rows.length<2}
            onClick={()=>{setTyped(rows.filter((_,i)=>i!==index));stale()}}><Trash2 size={16} aria-hidden="true"/></button>
        </div>)}
        <div className="rmk-sum">
          <button type="button" className="rm-btn rm-btn-soft" disabled={rows.length>=20} onClick={()=>{setTyped([...rows,{bn:'',en:'',teacher:'',perWeek:0}]);stale()}} data-maker-add>
            <Plus size={16} aria-hidden="true"/>{t('maker.addSubject')}</button>
          <span data-maker-sum data-over={asked>cells||undefined}>{t('maker.sum',{asked:number(asked),cells:number(cells),days:number(days.length)})}</span>
          {own&&<button type="button" className="rm-btn rm-btn-ghost" onClick={()=>{setOwn(false);stale()}} data-maker-share>{t('maker.shareOut')}</button>}
        </div>
      </fieldset>
      {week&&<section className="rmk-plan" aria-live="polite" data-maker-plan ref={plan}>
        <header><h3>{t('maker.planTitle')}</h3>
          <button type="button" className="rm-btn rm-btn-soft" disabled={!!pending} onClick={()=>void make(seed+1)} data-maker-again><Shuffle size={16} aria-hidden="true"/>{t('maker.again')}</button></header>
        <p className="rm-help">{t(picked?'maker.swapNow':'maker.swapHelp')}</p>
        <div className="rmk-scroll" tabIndex={0} role="region" aria-label={t('maker.planTitle')}><table>
          <thead><tr><th scope="col">{t('maker.time')}</th>{days.map(day=><th scope="col" key={day}>{weekdays[day]}</th>)}</tr></thead>
          <tbody>{slots.map((slot,slotAt)=><tr key={slot.start}><th scope="row">{rangeWord(slot.start,slot.end,digits)}</th>
            {days.map(weekday=>{
              const cell={weekday,slot:slotAt},period=periodAt(cell),chosen=picked?.weekday===weekday&&picked.slot===slotAt;
              const other=period?busyWith(period.teacher,{weekday,...slot},busy):'';
              return <td key={weekday}><button type="button" className={`rmk-cell${period?` rmk-c${colour(period)}`:' rmk-free'}`} aria-pressed={chosen} data-busy={!!other||undefined}
                aria-label={period?undefined:t('maker.free')} onClick={()=>tap(cell)} data-maker-cell={`${weekday}-${slotAt}`}>
                {period?<><strong>{shown({bn:period.subjectBn,en:period.subjectEn})}</strong>
                  <span>{other?t('maker.busyIn',{class:other}):teachers.find(teacher=>teacher.id===period.teacher)?.name||t('master.noTeacher')}</span></>:'—'}</button></td>})}
          </tr>)}</tbody></table></div>
        {week.left.length>0&&<p className="rm-note rmk-left" role="status" data-maker-left>{t('maker.left',{list:week.left.map(row=>`${shown(row)} × ${number(row.count)}`).join(', ')})}</p>}
      </section>}
    </>}
    {answer.status==='clash'&&<div className="rm-warn" role="alert" data-clash-warning><strong>{t('maker.clash')}</strong>
      <ul>{(answer.clashes||[]).slice(0,8).map((clash,index)=><li key={index}>{weekdays[clash.weekday]} · {sentence(clash,digits)}</li>)}</ul></div>}
    {problem&&<p role="alert" className="rm-note rm-note-error" data-maker-problem>{problem}</p>}
    <div className="form-box-foot">
      {week&&<button type="button" className="button button-outline" onClick={stale}>{t('maker.change')}</button>}
      <SubmitButton pending={!!pending} disabled={!days.length||!asked||!!week&&!week.periods.length} data-maker-go={week?'save':'make'}
        busyLabel={t(pending==='save'?'period.saving':'maker.making')} label={week?t('maker.save'):<><Sparkles size={17} aria-hidden="true"/> {t('maker.make')}</>}/>
    </div>
  </form>;
}
