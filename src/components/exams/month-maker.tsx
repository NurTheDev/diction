'use client';
/**
 * A month of exams for every class at once. The dates come from each shift's weekly exam day and the subjects
 * from the centre's own order; everything on screen can be changed, and nothing is saved before Save.
 * A syllabus is typed once: the same exam of the other shifts of that class shows it too.
 */
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from 'next/navigation';
import {CalendarCheck,CheckCircle2,Plus,Printer,Trash2} from 'lucide-react';
import {Link} from '@/i18n/navigation';
import {saveExamMonth} from '@/actions/exam-routine';
import {DepartmentBadge} from '@/components/admin/department-badge';
import {SubmitButton} from '@/components/admin/submit-button';
import {formatDate,formatNumber,type Digits} from '@/lib/admin/format';
import {ANY_DAY,MOST_A_DAY,fillMonth,monthDates,numbered,type MonthRow} from '@/lib/exam-routine/month-plan';
import type {MonthClass} from '@/lib/exam-routine/month-data';

interface Card{on:boolean;weekday:number;dates:string[];perDay:number;full:string;pass:string;rows:MonthRow[]}
const idOf=(item:MonthClass)=>`${item.id}|${item.shift}`;
const WEEK=[6,0,1,2,3,4,5];

export function ExamMonthMaker({board,month,today,weekdays,digits,language,shiftNames}:{board:MonthClass[];month:string;today:string;weekdays:string[];digits:Digits;language:'bn'|'en';shiftNames:Record<string,string>}){
  const t=useTranslations('examRoutine'),a=useTranslations('examRoutine.auto'),router=useRouter(),number=(value:number)=>formatNumber(value,digits);
  const usual=(item:MonthClass,weekday:number)=>weekday===ANY_DAY?[]:monthDates(month,weekday).filter(date=>date>today&&!item.holidays.includes(date));
  const fresh=(item:MonthClass,weekday:number,dates:string[],perDay:number)=>({weekday,dates,perDay,rows:fillMonth(item.order,dates,perDay)});
  const [cards,setCards]=useState<Record<string,Card>>(()=>Object.fromEntries(board.map(item=>{
    const own=fresh(item,item.weekday,usual(item,item.weekday),3);
    return [idOf(item),{...own,on:own.rows.length>0&&!item.written,full:'30',pass:'10'}];
  })));
  const [syllabus,setSyllabus]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(0),[problem,setProblem]=useState(''),[saved,setSaved]=useState<string[]>([]),[done,setDone]=useState(0);
  const change=(item:MonthClass,patch:Partial<Card>)=>{setCards(all=>({...all,[idOf(item)]:{...all[idOf(item)],...patch}}));setDone(0)};
  const chosen=board.filter(item=>cards[idOf(item)].on&&cards[idOf(item)].rows.some(row=>row.name.trim())&&!saved.includes(idOf(item)));
  const titleOf=(item:MonthClass)=>[item.name,shiftNames[item.shift]].filter(Boolean).join(' · ');

  const save=async()=>{
    setProblem('');let made=0;const kept=[...saved];
    for(const [at,item] of chosen.entries()){
      setBusy(at+1);const card=cards[idOf(item)];
      const answer=await saveExamMonth({classId:item.id,shift:item.shift,month,fullMarks:Number(card.full),passMarks:Number(card.pass),
        rows:numbered(card.rows.filter(row=>row.name.trim())).map(row=>({date:row.date,subject:row.name.trim(),syllabus:syllabus[`${item.id}|${row.key}`]||''}))}).catch(()=>({status:'error' as const}));
      if(answer.status!=='ok'){setBusy(0);setSaved(kept);setProblem(`${titleOf(item)}: ${a(answer.status==='invalid'?'check':answer.status==='denied'?'denied':'failed')}`);return}
      made+=answer.made;kept.push(idOf(item));
    }
    setBusy(0);setSaved(kept);setDone(made||-1);router.refresh();
  };

  return <div className="rcm xmm" data-exam-month-maker>
    <ol className="rcm-steps"><li>{a('step1')}</li><li>{a('step2')}</li><li>{a('step3')}</li></ol>
    <div className="rcm-classes">{board.map(item=>{
      const id=idOf(item),card=cards[id],isSaved=saved.includes(id),rows=numbered(card.rows.map((row,at)=>({...row,at})));
      return <div key={id} className="rcm-class" data-month-class={id} data-on={card.on||undefined}>
        <label className="rcm-tick"><input type="checkbox" checked={card.on} disabled={isSaved} onChange={event=>change(item,{on:event.target.checked})} aria-label={a('include',{class:titleOf(item)})}/></label>
        <details><summary><strong>{item.name}</strong><span>{shiftNames[item.shift]}</span>
          <span>{card.weekday===ANY_DAY?'':a('every',{day:weekdays[card.weekday]})}</span>
          {isSaved?<em data-ready data-month-saved><CheckCircle2 size={15} aria-hidden="true"/>{a('savedOne')}</em>:item.written?<em>{a('written',{count:number(item.written)})}</em>
            :card.rows.length?<em data-ready>{a('count',{days:number(card.dates.length),count:number(card.rows.length)})}</em>:<em>{a('noDay')}</em>}</summary>
        {!isSaved&&<div className="rcm-editor">
          <div className="rcm-track">
            <label>{a('examDay')}<select className="admin-select" value={card.weekday} data-month-weekday onChange={event=>{const weekday=Number(event.target.value);change(item,{...fresh(item,weekday,usual(item,weekday),card.perDay),on:weekday!==ANY_DAY})}}>
              <option value={ANY_DAY}>{a('anyDay')}</option>{WEEK.map(day=><option key={day} value={day}>{weekdays[day]}</option>)}</select></label>
            <label>{a('perDay')}<select className="admin-select" value={card.perDay} data-month-per-day onChange={event=>change(item,fresh(item,card.weekday,card.dates,Number(event.target.value)))}>
              {Array.from({length:MOST_A_DAY},(_,index)=><option key={index} value={index+1}>{number(index+1)}</option>)}</select></label>
            <label>{t('fullMarks')}<input className="admin-input" type="number" min={1} max={10000} value={card.full} onChange={event=>change(item,{full:event.target.value})}/></label>
            <label>{t('passMarks')}<input className="admin-input" type="number" min={0} max={10000} value={card.pass} onChange={event=>change(item,{pass:event.target.value})}/></label>
            <fieldset><legend>{a('dates')}</legend>{monthDates(month,card.weekday).map(date=><label key={date} className="rcm-day" data-holiday={item.holidays.includes(date)||undefined}><input type="checkbox" checked={card.dates.includes(date)} data-month-date={date}
              onChange={event=>{const dates=event.target.checked?[...card.dates,date].sort():card.dates.filter(one=>one!==date);change(item,{...fresh(item,card.weekday,dates,card.perDay),on:dates.length>0})}}/><span>{number(Number(date.slice(8)))}</span></label>)}</fieldset></div>
          {card.dates.map(date=><section key={date} className="xmm-date" data-month-day={date}><h4>{formatDate(date,digits,language)}<small>{weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()]}</small></h4>
            {rows.filter(row=>row.date===date).map(row=>{const key=`${item.id}|${row.key}`;return <div className="xmm-row" key={row.at} data-month-row>
              <span className="xmm-subject"><input className="admin-input" maxLength={100} aria-label={t('subject')} value={row.name} onChange={event=>change(item,{rows:card.rows.map((one,at)=>at===row.at?{...one,name:event.target.value}:one)})}/>
                {row.groups.map(group=><DepartmentBadge key={group} group={group}/>)}</span>
              <input className="admin-input" maxLength={1200} aria-label={`${t('syllabus')}: ${row.name}`} placeholder={a('syllabusLater')} value={syllabus[key]||''} data-month-syllabus={row.key} onChange={event=>setSyllabus(all=>({...all,[key]:event.target.value}))}/>
              <button type="button" className="rm-btn rm-btn-ghost" aria-label={a('drop',{subject:row.name})} onClick={()=>change(item,{rows:card.rows.filter((_,at)=>at!==row.at)})}><Trash2 size={16} aria-hidden="true"/></button></div>})}
            <button type="button" className="rm-btn rm-btn-ghost" onClick={()=>change(item,{rows:[...card.rows,{date,name:'',groups:[]}]})}><Plus size={16} aria-hidden="true"/>{a('addSubject')}</button></section>)}
          {!card.dates.length&&<p className="rm-help">{a('pickDates')}</p>}
        </div>}</details></div>})}</div>
    {problem&&<p role="alert" className="rm-note rm-note-error" data-month-problem>{problem}</p>}
    {done!==0&&<div className="rcm-done" role="status" data-month-done={Math.max(done,0)}><CheckCircle2 size={22} aria-hidden="true"/><strong>{a('saved',{count:number(Math.max(done,0))})}</strong>
      <Link className="button button-navy" href={`/admin/students/exam-routine/print?month=${month}`}><Printer size={17} aria-hidden="true"/> {a('print')}</Link></div>}
    <form className="rcm-go rcm-save" onSubmit={event=>{event.preventDefault();void save()}}><p>{busy?a('progress',{now:number(busy),all:number(chosen.length)}):a('saveHelp')}</p>
      <SubmitButton pending={busy>0} disabled={!chosen.length||busy>0} busyLabel={a('saving')} data-month-save label={<><CalendarCheck size={18} aria-hidden="true"/> {a('save',{count:number(chosen.length)})}</>}/></form>
  </div>;
}
