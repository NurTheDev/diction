'use client';
/**
 * The centre's routine maker: who teaches what in every class, one button, and the whole week on screen.
 *
 * The plan (times, rooms, days, teachers) is kept as soon as a week is made, so it is typed once a year. The
 * routine itself is written only by Save. In the week, two taps change places, and a tapped period can be
 * given another teacher; whoever is busy then says so in the list.
 */
import {useMemo,useRef,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {useRouter} from 'next/navigation';
import {AlertTriangle,CheckCircle2,Plus,Printer,Shuffle,Sparkles,Trash2} from 'lucide-react';
import {Link} from '@/i18n/navigation';
import {makeCentreAction,saveCentreClassAction} from '@/actions/routine';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {shiftIn,shiftLabelsOf} from '@/lib/classes/class-shared';
import {STUDENT_GROUPS,isStudentGroup} from '@/lib/exams/subject-groups';
import {JOINT,WEEK_ORDER,activeTracks,classDays,groupsOf,jointOf,slotsFrom,weekCount,type ClassPlan,type Department,type PlanJoint,type PlanSubject,type PlanTrack} from '@/lib/routine/centre-plan';
import type {MadeLesson} from '@/lib/routine/centre-solver';
import type {AwayTime,CentreBoard,CentreClass,MadeCentre} from '@/lib/routine/centre-week';
import type {RoutineClash} from '@/lib/routine/conflicts';
import type {SubjectName} from '@/lib/routine/subject-names';
import {clockOfMinutes,clockWord,overlaps,rangeWord} from '@/lib/routine/time';
import {DepartmentBadge} from '@/components/admin/department-badge';
import {useClashSentence} from './routine-drawer';
import {SubmitButton} from '@/components/admin/submit-button';

const TIMES=Array.from({length:91},(_,index)=>clockOfMinutes(7*60+index*10));
const subjectColour=(names:string[],bn:string)=>Math.max(0,names.indexOf(bn))%8;
/** Periods that may change places: the same class, the same shifts, and on a joint day the same day. */
const rowOf=(lesson:MadeLesson)=>[lesson.classId,lesson.shifts.join('+'),lesson.group,lesson.shifts.length>1?lesson.weekday:''].join('|');

export function RoutineCentre({board,known,weekdays,digits,openClass}:{board:CentreBoard;known:SubjectName[];weekdays:string[];digits:Digits;openClass:string}){
  const t=useTranslations('routine.centre'),r=useTranslations('routine'),tc=useTranslations('classAdmin'),router=useRouter(),sentence=useClashSentence();
  const english=useLocale()==='en',labels=shiftLabelsOf(tc);
  const shown=(name:SubjectName)=>(english&&name.en)||name.bn,number=(value:number)=>formatNumber(value,digits);
  const shiftName=(word:string)=>shiftIn(word,labels)||r('master.noShift');
  const [plans,setPlans]=useState<Record<string,ClassPlan>>(()=>Object.fromEntries(board.classes.map(item=>[item.id,item.plan])));
  const [away,setAway]=useState<AwayTime[]>(board.away);
  const [week,setWeek]=useState<MadeCentre|null>(null),[picked,setPicked]=useState<number|null>(null);
  const [busy,setBusy]=useState<''|'make'|'save'>(''),[step,setStep]=useState(0),[problem,setProblem]=useState(''),[clashes,setClashes]=useState<RoutineClash[]>([]);
  const [saved,setSaved]=useState<string[]>([]),[done,setDone]=useState(false);
  const result=useRef<HTMLElement>(null);
  const nameOf=(id:string)=>board.teachers.find(teacher=>teacher.id===id)?.name||'',className=(id:string)=>board.classes.find(item=>item.id===id)?.name||'';
  const change=(id:string,next:ClassPlan)=>{setPlans(all=>({...all,[id]:next}));setDone(false)};
  const chosen=board.classes.filter(item=>plans[item.id].on);

  /** Subjects of a class that still need a teacher somewhere. */
  const missing=(plan:ClassPlan)=>plan.subjects.filter(row=>{
    const tracks=activeTracks(plan).filter(track=>track.group===row.group),joint=jointOf(plan,row.group);
    return row.bn.trim()&&(row.perWeek>0&&tracks.some(track=>!row.teachers[track.shift])||joint.some(day=>day.weekday===6?row.sat:row.fri)&&tracks.length>0&&!row.teachers[JOINT]);
  }).length;

  const make=async(ids:string[],seed:number)=>{
    setBusy('make');setProblem('');setClashes([]);setPicked(null);setDone(false);setSaved([]);
    const answer=await makeCentreAction({plans:board.classes.map(item=>({id:item.id,plan:{...plans[item.id],subjects:plans[item.id].subjects.filter(row=>row.bn.trim())}})),
      away:away.filter(row=>row.teacher),make:ids,seed}).catch(()=>({status:'error' as const}));
    setBusy('');
    if(answer.status!=='ok'){setProblem(t(answer.status==='invalid'?'check':'failed'));return}
    setWeek(answer.week);requestAnimationFrame(()=>result.current?.scrollIntoView({block:'start'}));
  };
  const made=useMemo(()=>week?[...new Set(week.lessons.map(lesson=>lesson.classId))]:[],[week]);
  const save=async()=>{
    if(!week)return;
    setBusy('save');setProblem('');setClashes([]);
    const kept=[...saved];
    for(const id of made.filter(item=>!kept.includes(item))){
      setStep(kept.length+1);
      const answer=await saveCentreClassAction({classId:id,pending:made.filter(item=>item!==id&&!kept.includes(item)),
        lessons:week.lessons.filter(lesson=>lesson.classId===id).map(({classId:_,...lesson})=>lesson)}).catch(()=>({status:'error' as const}));
      if(answer.status!=='ok'){
        setBusy('');setSaved(kept);
        if(answer.status==='clash')setClashes(answer.clashes);
        setProblem(t(answer.status==='clash'?'clash':answer.status==='invalid'?'changed':'failed',{class:className(id)}));return;
      }
      kept.push(id);
    }
    setBusy('');setSaved([]);setWeek(null);setDone(true);router.refresh();
  };

  /** Who is wanted in two places in the week on screen. */
  const twice=useMemo(()=>{
    const out=new Set<number>(),by=new Map<string,number[]>();
    week?.lessons.forEach((lesson,index)=>{if(lesson.teacher)by.set(lesson.teacher,[...(by.get(lesson.teacher)||[]),index])});
    for(const [teacher,list] of by)for(const at of list){const here=week!.lessons[at];
      if(list.some(other=>other!==at&&meets(here,week!.lessons[other]))||week!.taken.some(slot=>slot.teacher===teacher&&meets(here,slot)))out.add(at)}
    return out;
  },[week]);
  const freeFor=(at:number,teacher:string)=>!!week&&!week.lessons.some((lesson,index)=>index!==at&&lesson.teacher===teacher&&meets(week.lessons[at],lesson))
    &&!week.taken.some(slot=>slot.teacher===teacher&&meets(week.lessons[at],slot));
  const edit=(patches:Map<number,Partial<MadeLesson>>)=>week&&setWeek({...week,lessons:week.lessons.map((lesson,index)=>patches.has(index)?{...lesson,...patches.get(index)}:lesson)});
  const tap=(at:number|null,place:{weekday:number;start:string;end:string},row:string)=>{
    if(!week)return;
    const from=picked===null?null:week.lessons[picked];
    if(picked===null||!from||rowOf(from)!==row||at===picked){setPicked(at===picked?null:at);return}
    const moves=new Map<number,Partial<MadeLesson>>([[picked,{weekday:place.weekday,start:place.start,end:place.end}]]);
    if(at!==null)moves.set(at,{weekday:from.weekday,start:from.start,end:from.end});
    edit(moves);setPicked(null);
  };
  const without=week?.lessons.map((lesson,index)=>({lesson,index})).filter(({lesson})=>!lesson.teacher)||[];
  const load=useMemo(()=>{const map=new Map<string,number>();for(const lesson of week?.lessons||[])if(lesson.teacher)map.set(lesson.teacher,(map.get(lesson.teacher)||0)+1);
    return [...map].sort((a,b)=>b[1]-a[1])},[week]);
  const replaced=made.filter(id=>board.classes.find(item=>item.id===id)?.written).length;
  const lessonLine=(lesson:MadeLesson)=>[className(lesson.classId),lesson.shifts.length===1?shiftName(lesson.shifts[0]):t('together'),weekdays[lesson.weekday],rangeWord(lesson.start,lesson.end,digits),shown({bn:lesson.subjectBn,en:lesson.subjectEn})].filter(Boolean).join(' · ');

  return <div className="rcm" data-routine-centre>
    <ol className="rcm-steps"><li>{t('step1')}</li><li>{t('step2')}</li><li>{t('step3')}</li></ol>
    <datalist id="rcm-subjects">{known.map(name=><option key={name.bn} value={shown(name)}/>)}</datalist>
    <datalist id="rcm-rooms">{board.rooms.map(room=><option key={room} value={room}/>)}</datalist>

    <div className="rcm-classes">{board.classes.map(item=>{
      const plan=plans[item.id],left=missing(plan),off=activeTracks(plan).filter(track=>{const count=weekCount(plan,track);return count.asked!==count.cells});
      return <div key={item.id} className="rcm-class" data-centre-class={item.id} data-on={plan.on||undefined}>
        <label className="rcm-tick"><input type="checkbox" checked={plan.on} onChange={event=>change(item.id,{...plan,on:event.target.checked})} aria-label={t('include',{class:item.name})}/></label>
        <details open={openClass===item.id||undefined}>
          <summary><strong>{item.name}</strong>
            <span>{activeTracks(plan).map(track=>track.shift).filter((shift,index,all)=>all.indexOf(shift)===index).map(shiftName).join(', ')}</span>
            {left?<em data-left={left}>{t('teachersLeft',{count:number(left)})}</em>:off.length?<em>{t('countOff')}</em>:<em data-ready><CheckCircle2 size={15} aria-hidden="true"/>{t('ready')}</em>}</summary>
          <ClassEditor item={item} plan={plan} teachers={board.teachers} weekdays={weekdays} digits={digits} known={known} shown={shown} shiftName={shiftName} onChange={next=>change(item.id,next)}/>
          <div className="rcm-only"><button type="button" className="rm-btn rm-btn-soft" disabled={!!busy} onClick={()=>void make([item.id],0)} data-centre-only>
            <Sparkles size={16} aria-hidden="true"/>{t('onlyThis',{class:item.name})}</button></div>
        </details></div>})}</div>

    <details className="rcm-away" data-centre-away><summary>{t('awayTitle')}{away.length>0&&<em>{number(away.length)}</em>}</summary>
      <p className="rm-help">{t('awayHelp')}</p>
      {away.map((row,index)=>{const write=(patch:Partial<AwayTime>)=>setAway(away.map((one,at)=>at===index?{...one,...patch}:one));return <div className="rcm-away-row" key={index}>
        <TeacherSelect teachers={board.teachers} value={row.teacher} label={r('period.teacher')} onChange={teacher=>write({teacher})}/>
        <select className="admin-select" aria-label={r('period.day')} value={row.weekday} onChange={event=>write({weekday:Number(event.target.value)})}>{WEEK_ORDER.map(day=><option key={day} value={day}>{weekdays[day]}</option>)}</select>
        <TimeSelect value={row.start} label={t('from')} digits={digits} first={['00:00',t('dayStart')]} onChange={start=>write({start})}/>
        <TimeSelect value={row.end} label={t('until')} digits={digits} last={['23:59',t('dayEnd')]} onChange={end=>write({end})}/>
        <button type="button" className="rm-btn rm-btn-ghost" aria-label={t('remove')} onClick={()=>setAway(away.filter((_,at)=>at!==index))}><Trash2 size={16} aria-hidden="true"/></button></div>})}
      <button type="button" className="rm-btn rm-btn-soft" onClick={()=>setAway([...away,{teacher:'',weekday:0,start:'00:00',end:'23:59'}])} data-centre-away-add><Plus size={16} aria-hidden="true"/>{t('awayAdd')}</button>
    </details>

    {problem&&!week&&<p role="alert" className="rm-note rm-note-error" data-centre-problem>{problem}</p>}
    {done&&<div className="rcm-done" role="status" data-centre-done><CheckCircle2 size={22} aria-hidden="true"/><strong>{t('saved')}</strong>
      <Link className="button button-navy" href="/admin/routine/print"><Printer size={17} aria-hidden="true"/> {t('print')}</Link><Link className="rm-btn rm-btn-soft" href="/admin/routine/master">{t('see')}</Link></div>}
    <form className="rcm-go" onSubmit={event=>{event.preventDefault();void make(chosen.map(item=>item.id),week?week.seed:0)}}>
      <p>{t('goHelp')}</p>
      <SubmitButton pending={busy==='make'} disabled={!chosen.length||!!busy} busyLabel={t('making')} data-centre-make
        label={<><Sparkles size={18} aria-hidden="true"/> {t('make',{count:number(chosen.length)})}</>}/></form>

    {week&&<section className="rcm-result" ref={result} aria-live="polite" data-centre-week={week.lessons.length}>
      <header><h2>{t('weekTitle')}</h2><button type="button" className="rm-btn rm-btn-soft" disabled={!!busy} onClick={()=>void make(made,week.seed+1)} data-centre-again><Shuffle size={16} aria-hidden="true"/>{t('again')}</button></header>
      {!without.length&&!week.over.length&&!twice.size?<p className="rcm-good" data-centre-good><CheckCircle2 size={18} aria-hidden="true"/>{t('allGood',{count:number(week.lessons.length)})}</p>
        :<div className="rm-warn" data-centre-warnings><div className="rm-warn-head"><AlertTriangle size={18} aria-hidden="true"/><strong>{t('fixTitle')}</strong></div><ul>
          {week.over.map((row,index)=><li key={`o${index}`}>{t('over',{class:[className(row.classId),row.shift&&shiftName(row.shift)].filter(Boolean).join(' · '),count:number(row.count)})}</li>)}
          {without.map(({lesson,index})=>{const wanted=week.unplaced.find(row=>row.at===index);return <li key={index} data-centre-without>
            <span>{lessonLine(lesson)}<small>{wanted?t(wanted.away?'wantedAway':'wantedBusy',{name:nameOf(wanted.teacher)}):t('noneChosen')}</small></span>
            <FreeTeacher week={week} at={index} teachers={board.teachers} first={wanted?.free||[]} freeFor={freeFor} label={r('period.teacher')} pick={t('pickFree')} onChange={teacher=>edit(new Map([[index,{teacher}]]))}/></li>})}
          {[...twice].map(at=><li key={`t${at}`} data-centre-twice>{t('twice',{name:nameOf(week.lessons[at].teacher),lesson:lessonLine(week.lessons[at])})}</li>)}
        </ul></div>}
      {week.rooms.length>0&&<details className="rm-warn" data-centre-rooms><summary>{t('roomsTitle',{count:number(week.rooms.length)})}</summary><ul>{week.rooms.slice(0,30).map((row,index)=>{
        const who=(text:string)=>text.split('|').map((part,at)=>at?shiftName(part):part).join(' · ');
        return <li key={index}>{t('roomLine',{room:row.room,day:weekdays[row.weekday],first:who(row.first),second:who(row.second)})}</li>})}</ul></details>}
      <p className="rm-help">{t('swapHelp')}</p>

      {made.map(id=>{const plan=plans[id],names=[...new Set(plan.subjects.map(row=>row.bn))];return <article key={id} className="rcm-week" data-centre-made={id}>
        <h3>{className(id)}</h3>
        <div className="rcm-tables">{activeTracks(plan).map(track=>{
          const mine=week.lessons.map((lesson,index)=>({lesson,index})).filter(({lesson})=>lesson.classId===id&&lesson.group===track.group&&lesson.shifts.includes(track.shift));
          if(!mine.length)return null;
          const own=classDays(plan,track),joint=jointOf(plan,track.group).map(day=>day.weekday),slots=slotsFrom(track.start,plan.minutes,plan.perDay);
          const row=(day:number)=>own.includes(day)?slots.map(slot=>({slot,hit:mine.find(({lesson})=>lesson.weekday===day&&lesson.start===slot.start)}))
            :mine.filter(({lesson})=>lesson.weekday===day).sort((a,b)=>a.lesson.start.localeCompare(b.lesson.start)).map(hit=>({slot:{start:hit.lesson.start,end:hit.lesson.end},hit}));
          const key=[id,track.shift,track.group,''].join('|');
          return <div className="rcm-table" key={track.shift+track.group} data-centre-track={`${track.shift}${track.group}`}><table>
            <caption>{shiftName(track.shift)} <DepartmentBadge group={track.group}/>{track.room&&<small>{r('master.roomWord',{room:track.room})}</small>}</caption>
            <thead><tr><th scope="col">{t('day')}</th>{slots.map(slot=><th scope="col" key={slot.start}>{rangeWord(slot.start,slot.end,digits)}</th>)}</tr></thead>
            <tbody>{WEEK_ORDER.map(day=>{const cells=row(day),together=joint.includes(day)&&cells.length>0;return <tr key={day} data-joint={together||undefined}>
              <th scope="row">{weekdays[day]}{together&&<small>{rangeWord(cells[0].slot.start,cells[cells.length-1].slot.end,digits)}</small>}</th>
              {day===track.exam?<td colSpan={slots.length} className="rcm-exam">{r('day.type.exam')}</td>:!cells.length?<td colSpan={slots.length} className="rcm-off">{r('day.type.off')}</td>
                :cells.map(({slot,hit},at)=><td key={at}><button type="button" className={`rmk-cell${hit?` rmk-c${subjectColour(names,hit.lesson.subjectBn)}`:' rmk-free'}`} aria-pressed={!!hit&&hit.index===picked}
                  data-busy={!!hit&&(twice.has(hit.index)||!hit.lesson.teacher)||undefined} aria-label={hit?undefined:r('maker.free')} data-centre-cell={hit?hit.index:'free'}
                  onClick={()=>tap(hit?hit.index:null,{weekday:day,...slot},hit?rowOf(hit.lesson):key)}>
                  {hit?<><strong>{shown({bn:hit.lesson.subjectBn,en:hit.lesson.subjectEn})}</strong><span>{nameOf(hit.lesson.teacher)||r('master.noTeacher')}</span></>:'—'}</button></td>)}
            </tr>})}</tbody></table></div>})}</div>
        {picked!==null&&week.lessons[picked]?.classId===id&&<div className="rcm-picked" data-centre-picked><strong>{lessonLine(week.lessons[picked])}</strong><span>{r('maker.swapNow')}</span>
          <FreeTeacher week={week} at={picked} teachers={board.teachers} first={[]} freeFor={freeFor} label={r('period.teacher')} pick={r('period.teacherNone')} value={week.lessons[picked].teacher}
            onChange={teacher=>edit(new Map([[picked,{teacher}]]))}/></div>}
      </article>})}

      {load.length>0&&<details className="rcm-load"><summary>{t('loadTitle')}</summary><ul>{load.map(([teacher,count])=><li key={teacher}><span>{nameOf(teacher)}</span><b>{t('loadCount',{count:number(count)})}</b></li>)}</ul></details>}
      {clashes.length>0&&<div className="rm-warn" role="alert" data-clash-warning><ul>{clashes.slice(0,8).map((clash,index)=><li key={index}>{weekdays[clash.weekday]} · {sentence(clash,digits)}</li>)}</ul></div>}
      {problem&&<p role="alert" className="rm-note rm-note-error" data-centre-problem>{problem}</p>}
      <form className="rcm-go rcm-save" onSubmit={event=>{event.preventDefault();void save()}}>
        <p>{busy==='save'?t('progress',{now:number(step),all:number(made.length)}):replaced?t('replaces',{count:number(replaced)}):t('saveHelp')}</p>
        <SubmitButton pending={busy==='save'} disabled={!!busy||twice.size>0} busyLabel={t('saving')} label={t('save')} data-centre-save/></form>
    </section>}
  </div>;
}

type Spot={weekday:number;start:string;end:string};
const meets=(a:Spot,b:Spot)=>a.weekday===b.weekday&&overlaps(a.start,a.end,b.start,b.end);

function TeacherSelect({teachers,value,label,onChange}:{teachers:{id:string;name:string}[];value:string;label:string;onChange:(id:string)=>void}){
  return <select className="admin-select" aria-label={label} value={value} data-empty={!value||undefined} onChange={event=>onChange(event.target.value)}>
    <option value="">{label}…</option>{teachers.map(teacher=><option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}</select>;
}

/** Everybody who is free at this period; the ones who teach the subject first. */
function FreeTeacher({week,at,teachers,first,freeFor,label,pick,value='',onChange}:{week:MadeCentre;at:number;teachers:{id:string;name:string}[];first:string[];
  freeFor:(at:number,teacher:string)=>boolean;label:string;pick:string;value?:string;onChange:(id:string)=>void}){
  const free=teachers.filter(teacher=>teacher.id===value||freeFor(at,teacher.id)).sort((a,b)=>Number(first.includes(b.id))-Number(first.includes(a.id)));
  return <select className="admin-select" aria-label={label} value={week.lessons[at].teacher} onChange={event=>onChange(event.target.value)} data-centre-free>
    <option value="">{pick}</option>{free.map(teacher=><option key={teacher.id} value={teacher.id}>{first.includes(teacher.id)?`★ ${teacher.name}`:teacher.name}</option>)}</select>;
}

function TimeSelect({value,label,digits,first,last,onChange}:{value:string;label:string;digits:Digits;first?:[string,string];last?:[string,string];onChange:(value:string)=>void}){
  const options=[...new Set([...TIMES,...([first?.[0],last?.[0]].includes(value)?[]:[value])])].sort();
  return <select className="admin-select rcm-time" aria-label={label} value={value} onChange={event=>onChange(event.target.value)}>
    {first&&<option value={first[0]}>{first[1]}</option>}{options.map(time=><option key={time} value={time}>{clockWord(time,digits)}</option>)}{last&&<option value={last[0]}>{last[1]}</option>}</select>;
}

/** One class: its subjects with a teacher for each shift, and folded below them the times, rooms and days. */
function ClassEditor({item,plan,teachers,weekdays,digits,known,shown,shiftName,onChange}:{item:CentreClass;plan:ClassPlan;teachers:{id:string;name:string}[];weekdays:string[];digits:Digits;
  known:SubjectName[];shown:(name:SubjectName)=>string;shiftName:(word:string)=>string;onChange:(plan:ClassPlan)=>void}){
  const t=useTranslations('routine.centre'),r=useTranslations('routine'),number=(value:number)=>formatNumber(value,digits);
  const shifts=[...new Set(plan.tracks.map(track=>track.shift))];
  const track=(at:number,patch:Partial<PlanTrack>)=>onChange({...plan,tracks:plan.tracks.map((row,index)=>index===at?{...row,...patch}:row)});
  const joint=(at:number,patch:Partial<PlanJoint>)=>onChange({...plan,joint:plan.joint.map((row,index)=>index===at?{...row,...patch}:row)});
  const subject=(row:PlanSubject,patch:Partial<PlanSubject>)=>onChange({...plan,subjects:plan.subjects.map(one=>one===row?{...one,...patch}:one)});
  /** One choice fills every box of the row that is still empty, so a teacher of all shifts is picked once. */
  const teach=(row:PlanSubject,column:string,teacher:string,columns:string[])=>subject(row,{teachers:{...Object.fromEntries(teacher?columns.map(key=>[key,row.teachers[key]||teacher]):[]),
    ...Object.fromEntries(Object.entries(row.teachers).filter(([,value])=>value)),[column]:teacher}});
  const split=(next:boolean)=>onChange(next===item.fresh.split?{...item.fresh,on:plan.on}:{...plan,split:next,
    ...(next?{}:{tracks:plan.tracks.filter((row,index,all)=>all.findIndex(other=>other.shift===row.shift)===index).map(row=>({...row,group:'' as const,on:true})),
      joint:plan.joint.filter(row=>row.group==='science').map(row=>({...row,group:'' as const})),subjects:plan.subjects.filter(row=>row.group==='science').map(row=>({...row,group:'' as const}))})});
  const groups:Department[]=plan.split?[...STUDENT_GROUPS]:[''],live=groupsOf(plan);
  return <div className="rcm-editor">
    {item.departments&&<label className="rcm-check"><input type="checkbox" checked={plan.split} onChange={event=>split(event.target.checked)} data-centre-split/><span>{t('split')}</span></label>}
    {groups.map(group=>{
      const tracks=plan.tracks.filter(row=>row.group===group),on=live.includes(group),rows=plan.subjects.filter(row=>row.group===group),days=jointOf(plan,group);
      const columns=[...tracks.filter(row=>row.on).map(row=>row.shift),...(days.length?[JOINT]:[])];
      return <section key={group||'all'} className="rcm-group" data-centre-group={group||'all'}>
        {group&&<h4><DepartmentBadge group={group}/>{tracks.map(row=><label key={row.shift} className="rcm-check"><input type="checkbox" checked={row.on} onChange={event=>track(plan.tracks.indexOf(row),{on:event.target.checked})}/><span>{shiftName(row.shift)}</span></label>)}</h4>}
        {on&&<div className="rcm-scroll" tabIndex={0} role="region" aria-label={t('subjects')}><table className="rcm-subjects">
          <thead><tr><th scope="col">{r('assignment.headSubject')}</th><th scope="col">{t('perWeek')}</th>{days.map(day=><th scope="col" key={day.weekday}>{weekdays[day.weekday]}</th>)}
            {columns.map(column=><th scope="col" key={column}>{column===JOINT?t('jointTeacher'):t('teacherOf',{shift:shiftName(column)})}</th>)}<th/></tr></thead>
          <tbody>{rows.map((row,index)=><tr key={index} data-centre-subject>
            <td><input className="admin-input" list="rcm-subjects" maxLength={200} aria-label={r('assignment.headSubject')} value={shown(row)} onChange={event=>{
              const text=event.target.value,match=known.find(name=>name.bn===text.trim()||name.en===text.trim());subject(row,match||{bn:text,en:''})}}/></td>
            <td><Count value={row.perWeek} max={15} label={t('perWeek')} digits={digits} onChange={perWeek=>subject(row,{perWeek})}/></td>
            {days.map(day=><td key={day.weekday}><Count value={day.weekday===6?row.sat:row.fri} max={8} label={weekdays[day.weekday]} digits={digits} onChange={value=>subject(row,day.weekday===6?{sat:value}:{fri:value})}/></td>)}
            {columns.map(column=><td key={column}><TeacherSelect teachers={teachers} value={row.teachers[column]||''} label={r('period.teacher')} onChange={teacher=>teach(row,column,teacher,columns)}/></td>)}
            <td><button type="button" className="rm-btn rm-btn-ghost" aria-label={r('maker.dropSubject')} onClick={()=>onChange({...plan,subjects:plan.subjects.filter(one=>one!==row)})}><Trash2 size={16} aria-hidden="true"/></button></td></tr>)}</tbody></table></div>}
        {on&&<div className="rcm-foot"><button type="button" className="rm-btn rm-btn-soft" onClick={()=>onChange({...plan,subjects:[...plan.subjects,{group,bn:'',en:'',perWeek:1,sat:0,fri:0,teachers:{}}]})}><Plus size={16} aria-hidden="true"/>{r('maker.addSubject')}</button>
          {tracks.filter(row=>row.on).map(row=>{const count=weekCount(plan,row);return <span key={row.shift} data-over={count.asked!==count.cells||undefined}>{t('sum',{shift:shiftName(row.shift),asked:number(count.asked),cells:number(count.cells)})}</span>})}</div>}
      </section>})}

    <details className="rcm-times" data-centre-times><summary>{t('timesTitle')}</summary>
      <div className="rcm-pair"><label>{r('maker.count')}<Count value={plan.perDay} min={1} max={8} label={r('maker.count')} digits={digits} onChange={perDay=>onChange({...plan,perDay})}/></label>
        <label>{r('maker.minutes')}<select className="admin-select" value={plan.minutes} onChange={event=>onChange({...plan,minutes:Number(event.target.value)})}>
          {[...new Set([30,35,40,45,50,60,75,90,plan.minutes])].sort((a,b)=>a-b).map(value=><option key={value} value={value}>{number(value)}</option>)}</select></label></div>
      {plan.tracks.map((row,at)=>row.on&&<div className="rcm-track" key={at} data-centre-track-row={`${row.shift}${row.group}`}>
        <strong>{shiftName(row.shift)} {isStudentGroup(row.group)&&<DepartmentBadge group={row.group}/>}</strong>
        <label>{r('maker.start')}<TimeSelect value={row.start} label={r('maker.start')} digits={digits} onChange={start=>track(at,{start})}/></label>
        <label>{r('period.room')}<input className="admin-input" list="rcm-rooms" maxLength={80} value={row.room} onChange={event=>track(at,{room:event.target.value})}/></label>
        <label>{r('day.type.exam')}<select className="admin-select" value={row.exam} onChange={event=>track(at,{exam:Number(event.target.value)})}><option value={-1}>{t('noExam')}</option>{WEEK_ORDER.map(day=><option key={day} value={day}>{weekdays[day]}</option>)}</select></label>
        <fieldset><legend>{r('day.type.off')}</legend>{WEEK_ORDER.map(day=><label key={day} className="rcm-day"><input type="checkbox" checked={row.off.includes(day)}
          onChange={event=>track(at,{off:event.target.checked?[...row.off,day]:row.off.filter(one=>one!==day)})}/><span>{weekdays[day]}</span></label>)}</fieldset></div>)}
      <h4>{t('jointTitle')}</h4><p className="rm-help">{t('jointHelp')}</p>
      {plan.joint.map((row,at)=>live.includes(row.group)&&<div className="rcm-track" key={at}>
        <label className="rcm-check"><input type="checkbox" checked={row.on} onChange={event=>joint(at,{on:event.target.checked})}/><span>{weekdays[row.weekday]}</span><DepartmentBadge group={row.group}/></label>
        {row.on&&<><label>{r('maker.start')}<TimeSelect value={row.start} label={r('maker.start')} digits={digits} onChange={start=>joint(at,{start})}/></label>
          <label>{r('period.room')}<input className="admin-input" list="rcm-rooms" maxLength={80} value={row.room} onChange={event=>joint(at,{room:event.target.value})}/></label></>}</div>)}
    </details>
  </div>;
}

function Count({value,min=0,max,label,digits,onChange}:{value:number;min?:number;max:number;label:string;digits:Digits;onChange:(value:number)=>void}){
  return <select className="admin-select rcm-count" aria-label={label} value={value} onChange={event=>onChange(Number(event.target.value))}>
    {Array.from({length:Math.max(max,value)-min+1},(_,index)=><option key={index} value={index+min}>{formatNumber(index+min,digits)}</option>)}</select>;
}
