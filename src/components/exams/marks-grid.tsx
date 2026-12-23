'use client';
/**
 * R5 · Exams — the marks grid.
 *
 * A class of marks is typed, not clicked: a teacher with 60 students and 8 subjects is 480 numbers, and
 * every one of them is a trip to the mouse if the grid does not behave like the spreadsheet the numbers
 * came from. So this grid is keyboard-first, and the rules it keeps are the ones that make that safe:
 *
 *   • **Tab and Enter both move on.** Tab follows the browser's own order (across a row), Enter goes down
 *     a column, and the arrow keys move one cell in any direction — a teacher who never touches the mouse
 *     never loses their place, and the cell they are standing in is always the one that scrolls into view.
 *   • **`A` means absent.** Typing the letter (or the Bangla word) in a cell marks that subject absent for
 *     that student; a whole-row toggle does it for every subject at once. Absence is stored as absence, so
 *     it is never averaged into the class as a zero.
 *   • **A mark is validated the moment it is typed, against that subject's full marks.** 90 in a subject
 *     out of 80 is refused in the cell, with the reason and the full mark in the sentence — not clipped,
 *     because clipping would write a number nobody typed into a result somebody reads.
 *   • **Autosave is batched and debounced.** Edits collect for a moment and then travel in ONE request,
 *     so typing a whole class is one round trip rather than 480. A row that another person has since
 *     changed comes back stale and is named: the grid will not overwrite a mark it did not read.
 *   • **A block pasted from Excel lands where the teacher is standing.** Tab-separated or comma-separated,
 *     it is laid over the grid from the focused cell and cut at the grid's edge, and the screen says how
 *     many cells were filled and how many were refused.
 *   • **Totals, grades and positions update as the teacher types**, from the same engine the server uses
 *     (`lib/exams/grading`), so the number on screen while marking is the number that will be stored.
 */
import {useCallback,useEffect,useMemo,useRef,useState,useTransition,
  type ClipboardEvent,type KeyboardEvent,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {Link} from '@/i18n/navigation';
import {useTranslations} from 'next-intl';
import {formatNumber,inDigits,type Digits} from '@/lib/admin/format';
import {calculateResult,classSummary,positionOf,type ExamSubject,type MarkEntry,type SummaryRow} from '@/lib/exams/grading';
import {readMarkCell,parsePastedBlock} from '@/lib/exams/grid';
import {sumExamScores} from '@/lib/exams/score';
import {isAbsentToken} from '@/lib/exams/vocab';
import {saveMarksBatchAction,previewMarksAction,commitMarksAction,assignExamSubjectsAction} from '@/actions/center-exams';
import {SubmitButton} from '@/components/admin/submit-button';
import {ExamParticipationButton,LeftOutStudents} from './exam-participation';
/* The bus, not the host: this grid is also rendered on a teacher's own exam page, which ships the
   `exams` catalog alone and carries no host — see `admin/toast-bus.ts`. */
import {showRecycleToast} from '@/components/admin/toast-bus';
import type {ExamState,MarksImportState,GridRow} from '@/lib/exams/exam-state';
import {confirmedMarkRows,unchangedConfirmedMarkRows,missingRowCells,type MissingRowCell} from '@/lib/exams/marks-save';

export interface GridSubject{id:string;name:string;full:number;pass:number;parts:{name:string;marks:number}[]}
export interface GridStudent{
  id:string;name:string;studentId:string;
  /** The roll the class knows the child by. It is the first column of the grid and the order it is in:
      a teacher marking from a paper roll reads down a column of numbers, not a column of names. */
  roll:string;
  version:number;
  applicable?:string[];subjectsAssigned?:boolean;group?:string;needsGroup?:boolean;
  examOnly?:boolean;
  marks:Record<string,{obtained:number|null;absent:boolean;parts?:{name:string;obtained:number|null;absent?:boolean}[]}>;
}
/** One typed component score, as text: blank is untouched, digits are a mark. Keyed student::subject, then slot. */
type PartCells=Record<string,Record<string,Record<number,string>>>;
/** A column of the grid: a subject's component when it has them, otherwise the subject itself. */
interface GridColumn{subject:string;part:number|null}

/** A cell's text, as typed: `''` is untouched, `A` is absent, digits are a mark. */
type Cells=Record<string,Record<string,string>>;
type CellErrors=Record<string,{messageKey:string;params:Record<string,string|number>}>;

const cellKey=(student:string,subject:string):string=>`${student}::${subject}`;
const textOf=(student:GridStudent,subject:string):string=>{
  const mark=student.marks[subject];
  if(!mark)return '';
  return mark.absent?'A':String(mark.obtained??'');
};
const initialCells=(students:GridStudent[],subjects:GridSubject[]):Cells=>
  Object.fromEntries(students.map(student=>[student.id,Object.fromEntries(subjects.map(subject=>[subject.id,textOf(student,subject.id)]))]));
/* Stored component scores come back as the grid typed them: a number, or blank for a component nobody
   scored. The subject cell they add up to is derived, never stored twice. */
const initialPartCells=(students:GridStudent[],subjects:GridSubject[]):PartCells=>
  Object.fromEntries(students.map(student=>[student.id,Object.fromEntries(subjects.filter(subject=>subject.parts.length)
    .map(subject=>[cellKey(student.id,subject.id),Object.fromEntries((student.marks[subject.id]?.parts||[])
      .map((part,slot)=>[slot,part.absent?'A':part.obtained===null||part.obtained===undefined?'':String(part.obtained)]))]))]));
const columnsOf=(subjects:GridSubject[]):GridColumn[]=>
  subjects.flatMap((subject):GridColumn[]=>subject.parts.length?subject.parts.map((_,part)=>({subject:subject.id,part})):[{subject:subject.id,part:null}]);
/** Whatever keyboard typed it: Bangla digits count as digits, so a total can add up either way. */
const digitsOf=(text:string):number=>Number(String(text).replace(/[\u09e6-\u09ef]/g,c=>String(c.charCodeAt(0)-0x09e6)).trim());
const partText=(parts:PartCells,studentId:string,subjectId:string,slot:number):string=>parts[studentId]?.[cellKey(studentId,subjectId)]?.[slot]??'';
const missingCellKey=(subjectId:string,part:number|null):string=>`${subjectId}:${part===null?'all':part}`;
const subjectCellName=(subjects:GridSubject[],subjectId:string,part:number|null):string=>{
  const subject=subjects.find(entry=>entry.id===subjectId);
  if(!subject)return '';
  const partName=part===null?null:subject.parts[part]?.name;
  return partName?`${subject.name} · ${partName}`:subject.name;
};

const AUTO_SAVE_MS=900;

export interface GridLive{
  rows:{studentId:string;name:string;total:number|null;fullTotal:number|null;percentage:number|null;grade:string;point:number;position:number|null;absent:boolean;failed:boolean;complete:boolean}[];
  summary:ReturnType<typeof classSummary>;
  savedCount:number;
}

/**
 * The grid as it stands right now: what each row scores, whether it is complete, and the class summary.
 *
 * A row with an unreadable or empty cell scores nothing and is not in the summary — a half-typed row is
 * not a result, and showing a total for one would be a number the teacher did not enter.
 */
export function liveGrid(students:GridStudent[],subjects:GridSubject[],bands:{min:number;label:string;point:number}[],cells:Cells,partCells:PartCells={}):GridLive{
  const examSubjects:ExamSubject[]=subjects.map(subject=>({id:subject.id,full:subject.full,pass:subject.pass}));
  const rows:GridLive['rows']=[];
  const summaryRows:SummaryRow[]=[];
  for(const student of students){
    const values=cells[student.id]||{};
    const taken=subjects.filter(subject=>!student.applicable||student.applicable.includes(subject.id));
    const reads=taken.map(subject=>({subject:subject.id,read:readMarkCell(values[subject.id],subject.full)}));
    const complete=reads.length>0&&reads.every(entry=>entry.read.ok===true);
    if(!complete){
      rows.push({studentId:student.id,name:student.name,total:null,fullTotal:null,percentage:null,grade:'',point:0,position:null,absent:false,failed:false,complete:false});
      continue;
    }
    const marks:MarkEntry[]=reads.map(entry=>{
      const read=entry.read as {ok:true;obtained:number|null;absent:boolean};
      return {subject:entry.subject,obtained:read.obtained,absent:read.absent};
    });
    try{
      const calculated=calculateResult(examSubjects.filter(subject=>taken.some(entry=>entry.id===subject.id)),bands,marks);
      if(!calculated.absent&&taken.some(subject=>subject.parts.some((_,slot)=>isAbsentToken(partText(partCells,student.id,subject.id,slot))))){
        calculated.grade='FAIL';calculated.failed=true;calculated.point=0;
      }
      rows.push({
        studentId:student.id,name:student.name,total:calculated.total,fullTotal:calculated.fullTotal,percentage:calculated.percentage,
        grade:calculated.grade,point:calculated.point,position:null,absent:calculated.absent,
        failed:calculated.failed,complete:true,
      });
      summaryRows.push({total:calculated.total,grade:calculated.grade,marks});
    }catch{
      rows.push({studentId:student.id,name:student.name,total:null,fullTotal:null,percentage:null,grade:'',point:0,position:null,absent:false,failed:false,complete:false});
    }
  }
  // Position is a class fact: ties share it, the next one skips, and an absent student has none.
  const positions=positionOf(rows.filter(row=>row.complete&&!row.absent).map(row=>({student:row.studentId,total:row.percentage??0,grade:row.grade})));
  for(const row of rows)row.position=row.absent?null:positions.get(row.studentId)??null;
  // The grid knows every student on it, marked or not, so the summary is about all of them.
  return {rows,summary:classSummary(summaryRows,examSubjects,students.length),savedCount:summaryRows.length};
}

/** One cell's refusal, painted under the grid: the subject, the reason, and the full mark it broke. */
function CellErrors({errors,digits}:{errors:CellErrors;digits:Digits}){
  const t=useTranslations('exams');
  // A refusal sentence names a number — the full mark it broke — and next-intl would paint it in Latin
  // digits on a Bangla screen, so every numeric parameter goes through the operator's own digits.
  const localize=inDigits(digits);
  const list=Object.entries(errors);
  if(!list.length)return null;
  return <ul className="center-exam-cellerrors" data-grid-errors role="alert">
    {list.slice(0,6).map(([key,error])=><li key={key}>{t(error.messageKey,localize(error.params))}</li>)}
    {list.length>6&&<li>{t('grid.errors.more',{count:formatNumber(list.length-6,digits)})}</li>}
  </ul>;
}

export function MarksGrid({examId,subjects,students,bands,canWrite,digits,published,importDoor}:{
  examId:string;subjects:GridSubject[];students:GridStudent[];
  bands:{min:number;label:string;point:number}[];canWrite:boolean;digits:Digits;published:boolean;
  /** The upload door, handed in by the panel so the grid can offer it where the grid's own tools are —
      one fold in the bar above the table, never a step anybody has to take. */
  importDoor?:ReactNode;
}){
  const t=useTranslations('exams');
  const router=useRouter();
  const table=useRef<HTMLTableElement|null>(null);
  /* Whether the save about to happen is one an operator asked for by pressing the button. The grid also
     saves itself as a burst of typing settles, and its own status line says so; a corner message for
     every one of those would cover the grid the operator is reading. So the toast is raised for the
     write somebody is waiting on, and the autosave keeps its line.

     The toast lands in the admin shell, which carries the host that paints it. A teacher's own exam page
     ships the `exams` catalog alone — no admin copy, not even in the bytes behind the visible ones — so
     there is no host there and the grid's own status line is the answer, which is the same sentence. */
  const asked=useRef(false);
  /** One save at a time: a second request with the same row versions is refused as stale, and the operator is told nothing was saved. */
  const inFlight=useRef(false);
  const [cells,setCells]=useState<Cells>(()=>initialCells(students,subjects));
  const [partCells,setPartCells]=useState<PartCells>(()=>initialPartCells(students,subjects));
  const columns=useMemo(()=>columnsOf(subjects),[subjects]);
  const [errors,setErrors]=useState<CellErrors>({});
  const [dirty,setDirty]=useState<Record<string,boolean>>({});
  const [versions,setVersions]= useState<Record<string,number>>(()=>Object.fromEntries(students.map(student=>[student.id,student.version])));
  const [stale,setStale]=useState<Record<string,boolean>>({});
  const [status,setStatus]=useState<{key:string;params:Record<string,string|number>}|null>(null);
  const [pending,startTransition]=useTransition();
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  // A mirror of the dirty rows, so the prop-sync below can protect edits that have not been saved yet
  // without depending on state that a refresh would otherwise overwrite.
  const dirtyRef=useRef<Record<string,boolean>>({});
  // A refused row needs a correction or an explicit retry, not a request every 900 ms.
  const refusedRef=useRef<Set<string>>(new Set());
  // An edit made during a slow request belongs to the next request, not its older response.
  const editEpoch=useRef<Record<string,number>>({});
  const markEdited=useCallback((id:string)=>{editEpoch.current[id]=(editEpoch.current[id]??0)+1},[]);
  const retryRequested=useRef(false);
  const [saveAttempt,setSaveAttempt]=useState(0);
  const editable=canWrite&&!published;
  const live=useMemo(()=>liveGrid(students,subjects,bands,cells,partCells),[students,subjects,bands,cells,partCells]);
  const dirtyIds=useMemo(()=>Object.keys(dirty).filter(id=>dirty[id]),[dirty]);
  /* What each unfinished dirty row still lacks. Every required cell of a row has to exist before the
     row is written, so the grid flags the empty cells and can show them instead of letting a wide
     exam's off-screen columns swallow a row as a silent "nothing to save". */
  const missingByStudent=useMemo(()=>{
    const map=new Map<string,MissingRowCell[]>();
    for(const student of students)if(dirty[student.id])map.set(student.id,
      missingRowCells({student,subjects,cells,partCells}));
    return map;
  },[cells,dirty,partCells,students,subjects]);

  // Stored values arriving as new props (a publish, an import, another teacher's save) are taken as the
  // truth — except for rows this grid has not saved yet, which keep what the teacher typed. Losing an
  // unsaved mark to a refresh is losing work; showing a mark that was never stored is showing a lie.
  const signature=students.map(student=>`${student.id}:${student.version}`).join('|');
  useEffect(()=>{dirtyRef.current=dirty},[dirty]);
  useEffect(()=>{
    const unsaved=dirtyRef.current;
    setCells(current=>{
      const next=initialCells(students,subjects);
      for(const studentId of Object.keys(next))if(unsaved[studentId]&&current[studentId])next[studentId]=current[studentId];
      return next;
    });
    setPartCells(current=>{
      const next=initialPartCells(students,subjects);
      for(const studentId of Object.keys(next))if(unsaved[studentId]&&current[studentId])next[studentId]=current[studentId];
      return next;
    });
    setVersions(current=>{
      const next={...current};
      for(const student of students)if(!unsaved[student.id])next[student.id]=student.version;
      return next;
    });
    setDirty(current=>Object.fromEntries(Object.keys(current).filter(id=>unsaved[id]).map(id=>[id,true])));
    setStale({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[signature]);

  /** A student left out of the exam has no row to save: drop what was typed but never sent. */
  const forget=(studentId:string):void=>{
    setDirty(current=>{const next={...current};delete next[studentId];return next});
    setErrors(current=>Object.fromEntries(Object.entries(current).filter(([key])=>!key.startsWith(`${studentId}::`))));
  };

  /** Bring a cell into the grid's view — and, when asked, put the cursor in it — so a cell past the
      right edge of a wide exam is revealed instead of quietly holding a row back. An already
      visible cell is left where it is, so typing is never interrupted by a needless jump. */
  const revealCell=useCallback((studentId:string,subjectId:string,part:number|null=null,focusIt=false):void=>{
    const selector=part===null
      ?`[data-student="${studentId}"][data-subject="${subjectId}"]:not([data-part])`
      :`[data-student="${studentId}"][data-subject="${subjectId}"][data-part="${part}"]`;
    const input=table.current?.querySelector<HTMLInputElement>(selector);
    if(!input)return;
    if(focusIt)input.focus({preventScroll:true});
    const wrap=table.current?.parentElement;
    if(!wrap){input.scrollIntoView({block:'nearest',inline:'nearest'});return}
    const box=input.getBoundingClientRect(),frame=wrap.getBoundingClientRect();
    const sticky=table.current?.querySelector<HTMLElement>('tbody th')?.getBoundingClientRect().right??frame.left;
    const visibleLeft=Math.min(Math.max(frame.left,sticky),frame.right);
    const horizontal=box.left<visibleLeft+4||box.right>frame.right-4;
    const vertical=box.top<Math.max(frame.top,0)||box.bottom>Math.min(frame.bottom,window.innerHeight);
    if(horizontal||vertical)input.scrollIntoView({block:'nearest',inline:horizontal?'center':'nearest'});
  },[]);
  const focus=(studentId:string,subjectId:string,part:number|null=null):void=>revealCell(studentId,subjectId,part,true);

  const move=(from:{row:number;column:number},rowStep:number,columnStep:number):boolean=>{
    let row=from.row+rowStep,column=from.column+columnStep;
    while(row>=0&&row<students.length&&column>=0&&column<columns.length){
      const target=columns[column],student=students[row];
      if(!student.applicable||student.applicable.includes(target.subject)){
        focus(student.id,target.subject,target.part);return true;
      }
      row+=rowStep;column+=columnStep;
    }
    return false;
  };

  /**
   * A component score, typed: checked against the component's own ceiling, then folded into the subject's
   * cell as the sum of its parts — so the engine downstream learns no new shape and the row total moves
   * the moment a number lands.
   */
  const setPartValue=useCallback((studentId:string,subjectId:string,slot:number,value:string)=>{
    const subject=subjects.find(entry=>entry.id===subjectId);
    if(!subject)return;
    const part=subject.parts[slot];
    const text=value.trim(),key=cellKey(studentId,subjectId),cellErrorKey=`${key}::${slot}`;
    const read=readMarkCell(text,part.marks);
    const bad=text!==''&&read.ok===false&&read.code!=='OUT_OF_RANGE';
    const tooHigh=text!==''&&read.ok===false&&read.code==='OUT_OF_RANGE';
    const nextPartCells:PartCells={...partCells,[studentId]:{...(partCells[studentId]||{}),[key]:{...(partCells[studentId]?.[key]||{}),[slot]:text}}};
    markEdited(studentId);
    setPartCells(nextPartCells);
    setErrors(current=>{
      const next={...current},student=students.find(entry=>entry.id===studentId)?.name||'';
      if(bad)next[cellErrorKey]={messageKey:read.ok===false?read.messageKey:'grid.errors.notANumber',params:{student,subject:`${subject.name} · ${part.name}`,...(read.ok===false?read.messageParams:{})}};
      else if(tooHigh)next[cellErrorKey]={messageKey:'grid.errors.partTooHigh',params:{max:part.marks,part:part.name,student}};
      else delete next[cellErrorKey];
      return next;
    });
    if(bad||tooHigh)return;
    refusedRef.current.delete(studentId);
    const slots=subject.parts.map((_,index)=>index===slot?text:partText(nextPartCells,studentId,subjectId,index));
    const absent=isAbsentToken((cells[studentId]||{})[subjectId]||'');
    const every=slots.every(entry=>entry.trim()!=='');
    const sum=sumExamScores(slots.map(entry=>isAbsentToken(entry)?0:digitsOf(entry)));
    const nextCell=slots.every(entry=>entry.trim()==='')?(absent?'A':''):every?(slots.every(isAbsentToken)?'A':String(sum)):(absent?'A':'');
    setCells(current=>({...current,[studentId]:{...(current[studentId]||{}),[subjectId]:nextCell}}));
    if(every){
      setDirty(current=>({...current,[studentId]:true}));
      setStale(current=>({...current,[studentId]:false}));
    }
  },[cells,markEdited,partCells,subjects,students]);

  const setValue=useCallback((studentId:string,subjectId:string,value:string)=>{
    const subject=subjects.find(entry=>entry.id===subjectId);
    if(!subject)return;
    const text=value.trim()===''?'':value;
    const read=readMarkCell(text,subject.full);
    markEdited(studentId);
    setCells(current=>({...current,[studentId]:{...(current[studentId]||{}),[subjectId]:text}}));
    setErrors(current=>{
      const next={...current},key=cellKey(studentId,subjectId);
      if(read.ok===true)delete next[key];
      else next[key]={messageKey:read.messageKey,params:{...read.messageParams,subject:subject.name,student:students.find(entry=>entry.id===studentId)?.name||''}};
      return next;
    });
    if(read.ok===true){
      refusedRef.current.delete(studentId);
      setDirty(current=>({...current,[studentId]:true}));
      setStale(current=>({...current,[studentId]:false}));
    }
  },[markEdited,subjects,students]);

  const save=useCallback(async()=>{
    if(!editable)return;
    if(inFlight.current){retryRequested.current=true;return}
    const ids=Object.keys(dirty).filter(id=>dirty[id]&&(asked.current||!refusedRef.current.has(id)));
    if(!ids.length)return;
    const rows:GridRow[]=[];
    const missing:{studentId:string;cell:MissingRowCell}[]=[];
    for(const studentId of ids){
      const values=cells[studentId]||{};
      const student=students.find(entry=>entry.id===studentId);
      const marks=subjects.filter(subject=>!student?.applicable||student.applicable.includes(subject.id)).map(subject=>{
        const read=readMarkCell(values[subject.id]??'',subject.full);
        if(read.ok!==true)return null;
        /* The component scores travel with the mark they add up to, so a stored result can show how it
           was built. Blank stays blank: an unscored component is not a zero. */
        const parts=subject.parts.length&&!read.absent?subject.parts.map((part,slot)=>{
          const raw=partText(partCells,studentId,subject.id,slot).trim();
          const partRead=readMarkCell(raw,part.marks);
          return partRead.ok?{name:part.name,obtained:partRead.obtained,absent:partRead.absent}:null;
        }):undefined;
        // A stale aggregate must never hide an invalid or unfinished component. In particular,
        // do not turn a red component into null and accidentally save the previous total.
        if(parts?.some(part=>part===null))return null;
        return {subject:subject.id,obtained:read.obtained,absent:read.absent,...(parts?{parts}:{})};
      });
      // A row is written whole or not at all: a hole in a row is not a mark.
      if(marks.some(mark=>mark===null)){
        if(student)for(const cell of missingRowCells({student,subjects,cells,partCells}))missing.push({studentId,cell});
        continue;
      }
      rows.push({studentId,version:versions[studentId]??-1,marks:marks as MarkEntry[]});
    }
    if(!rows.length){
      const first=missing[0];
      if(first){
        const student=students.find(entry=>entry.id===first.studentId);
        setStatus({key:'grid.status.incomplete',params:{student:student?.name||'',subject:subjectCellName(subjects,first.cell.subjectId,first.cell.part)}});
        // An explicit Save takes the operator to the first empty cell; autosave only reveals it without
        // stealing the cursor from the cell being typed into.
        const wasAsked=asked.current;asked.current=false;
        revealCell(first.studentId,first.cell.subjectId,first.cell.part,wasAsked);
        return;
      }
      setStatus({key:'grid.status.nothingToSave',params:{}});return;
    }
    if(missing.length){
      // Complete rows travel now; reveal the unfinished row's first empty cell so its remaining work is
      // not left as a silent "not saved" at the far end of a clipped grid.
      const first=missing[0];revealCell(first.studentId,first.cell.subjectId,first.cell.part,false);
    }
    const submittedEpochs=Object.fromEntries(rows.map(row=>[row.studentId,editEpoch.current[row.studentId]??0]));
    setStatus({key:'grid.status.saving',params:{count:rows.length}});
    const form=new FormData();
    form.set('exam',examId);
    form.set('rows',JSON.stringify(rows));
    inFlight.current=true;
    startTransition(async()=>{
      let outcome:ExamState;
      try{outcome=await saveMarksBatchAction({status:'idle'},form)}
      catch{outcome={status:'error',messageKey:'errors.failed'}}
      finally{inFlight.current=false}
      if(retryRequested.current){retryRequested.current=false;setSaveAttempt(n=>n+1)}
      const savedIds=confirmedMarkRows(rows.map(row=>row.studentId),outcome);
      const unchangedIds=unchangedConfirmedMarkRows(rows.map(row=>row.studentId),outcome,submittedEpochs,editEpoch.current);
      const editedAgain=savedIds.length>unchangedIds.length;
      // A whole-action refusal (permission, unavailable exam, invalid payload, network failure) has
      // no row refusals. Never call it "saved", increment revisions or throw the typed cells away.
      if(outcome.status==='error'&&!outcome.refusals?.length||outcome.status==='ok'&&savedIds.length!==rows.length){
        const key=outcome.messageKey||'errors.failed';
        setStatus({key,params:outcome.messageParams||{}});
        if(asked.current){asked.current=false;showRecycleToast({state:{status:'error'},success:'',error:t(key,inDigits(digits)(outcome.messageParams||{}))})}
        return;
      }
      if(savedIds.length){
        setVersions(current=>{
          const next={...current};
          for(const id of savedIds)next[id]=(next[id]??0)+1;
          return next;
        });
        setDirty(current=>{
          const next={...current};
          for(const id of unchangedIds){
            // The updater can run after another keystroke; check the live epoch again.
            if(submittedEpochs[id]===editEpoch.current[id])delete next[id];
          }
          return next;
        });
        if(editedAgain)setSaveAttempt(n=>n+1);
      }
      for(const refusal of outcome.refusals||[]){
        if(refusal.reason==='STALE_RESULT'||submittedEpochs[refusal.studentId]===editEpoch.current[refusal.studentId])
          refusedRef.current.add(refusal.studentId);
        else setSaveAttempt(n=>n+1); // a newer correction was typed before the old refusal arrived
      }
      for(const id of savedIds)refusedRef.current.delete(id);
      setStale(current=>{
        const next={...current};
        for(const refusal of outcome.refusals||[])if(refusal.reason==='STALE_RESULT')next[refusal.studentId]=true;
        return next;
      });
      const refusedCount=(outcome.refusals||[]).length;
      const key=refusedCount?'grid.status.partial':editedAgain?'grid.status.unsaved':'grid.status.saved';
      const params:Record<string,string|number>=refusedCount
        ? {saved:outcome.saved??0,refused:refusedCount}
        :editedAgain?{count:savedIds.length-unchangedIds.length}:{saved:outcome.saved??rows.length};
      setStatus({key,params});
      const sentence=t(key,inDigits(digits)(params));
      // Keep a manual Save waiting for the edit typed during this request; its next
      // response is the one that can truthfully say the current marks were saved.
      if(asked.current&&(!editedAgain||refusedCount)){
        asked.current=false;
        showRecycleToast(refusedCount
          ? {state:{status:'error'},success:'',error:sentence}
          : {state:{status:'ok'},success:sentence,error:''});
      }
      if(savedIds.length)router.refresh();
    });
  },[cells,partCells,digits,dirty,editable,examId,revealCell,router,subjects,t,versions]);

  // Debounced autosave: one request for a burst of typing, and never while a save is in flight.
  useEffect(()=>{
    if(!editable||!dirtyIds.length)return;
    if(timer.current)clearTimeout(timer.current);
    timer.current=setTimeout(()=>{void save()},AUTO_SAVE_MS);
    return ()=>{if(timer.current)clearTimeout(timer.current)};
  },[dirtyIds,editable,save,saveAttempt]);

  const onKeyDown=(event:KeyboardEvent<HTMLInputElement>,rowIndex:number,columnIndex:number):void=>{
    if(!editable)return;
    const key=event.key;
    if(key==='Enter'){event.preventDefault();if(!move({row:rowIndex,column:columnIndex},1,0)&&rowIndex===students.length-1)setStatus({key:'grid.status.lastRow',params:{}})}
    else if(key==='ArrowDown'){event.preventDefault();move({row:rowIndex,column:columnIndex},1,0)}
    else if(key==='ArrowUp'){event.preventDefault();move({row:rowIndex,column:columnIndex},-1,0)}
    else if(key==='ArrowRight'&&(event.currentTarget.selectionStart??0)===(event.currentTarget.value.length)){event.preventDefault();move({row:rowIndex,column:columnIndex},0,1)}
    else if(key==='ArrowLeft'&&(event.currentTarget.selectionStart??0)===0){event.preventDefault();move({row:rowIndex,column:columnIndex},0,-1)}
  };

  /**
   * A block from the clipboard, laid over the grid from the cell the teacher is standing in.
   *
   * Excel and Google Sheets both copy tab-separated text; a CSV preview copies commas. Either is read
   * into rows of cells and each cell is validated by the same rule a typed cell is, so a paste can never
   * write a mark that typing would have refused.
   */
  const onPaste=(event:ClipboardEvent<HTMLTableElement>):void=>{
    if(!editable)return;
    const target=event.target as HTMLElement;
    const startRow=Number(target.getAttribute('data-gridrow')??-1),startColumn=Number(target.getAttribute('data-gridcolumn')??-1);
    if(startRow<0||startColumn<0)return;
    const block=parsePastedBlock(event.clipboardData.getData('text'));
    if(!block.length)return;
    event.preventDefault();
    let filled=0,cut=0,refused=0;
    const nextCells:Cells={...cells},nextErrors:CellErrors={...errors},nextDirty={...dirty};
    const nextPartCells:PartCells=JSON.parse(JSON.stringify(partCells)) as PartCells;
    block.forEach((line,rowOffset)=>{
      line.forEach((raw,columnOffset)=>{
        const rowIndex=startRow+rowOffset,columnIndex=startColumn+columnOffset;
        if(rowIndex>=students.length||columnIndex>=columns.length){cut+=1;return}
        const student=students[rowIndex],column=columns[columnIndex],subject=subjects.find(entry=>entry.id===column.subject);
        if(!subject||student.applicable&&!student.applicable.includes(subject.id)){cut+=1;return}
        const value=String(raw??'').trim();
        if(!value)return;
        markEdited(student.id);
        if(column.part!==null){
          const part=subject.parts[column.part],key=cellKey(student.id,subject.id),errorKey=`${key}::${column.part}`;
          const row={...(nextPartCells[student.id]||{}),[key]:{...(nextPartCells[student.id]?.[key]||{}),[column.part]:value}};
          nextPartCells[student.id]=row;
          const read=readMarkCell(value,part.marks);
          if(read.ok===false){
            refused+=1;
            nextErrors[errorKey]=read.code==='OUT_OF_RANGE'
              ?{messageKey:'grid.errors.partTooHigh',params:{max:part.marks,part:part.name,student:student.name}}
              :{messageKey:read.messageKey,params:{...read.messageParams,student:student.name,subject:`${subject.name} · ${part.name}`}};
            return;
          }
          filled+=1;nextDirty[student.id]=true;delete nextErrors[errorKey];
          const slots=subject.parts.map((_,slot)=>slot===column.part?value:(row[key]?.[slot]??''));
          if(slots.every(entry=>entry.trim()!=='')){
            nextCells[student.id]={...(nextCells[student.id]||{}),[subject.id]:slots.every(isAbsentToken)?'A':String(sumExamScores(slots.map(entry=>isAbsentToken(entry)?0:digitsOf(entry))))};
          }
          return;
        }
        const read=readMarkCell(value,subject.full);
        nextCells[student.id]={...(nextCells[student.id]||{}),[subject.id]:isAbsentToken(value)?'A':value};
        if(read.ok===true){
          filled+=1;nextDirty[student.id]=true;delete nextErrors[cellKey(student.id,subject.id)];
        }else{
          refused+=1;
          nextErrors[cellKey(student.id,subject.id)]={messageKey:read.messageKey,params:{...read.messageParams,subject:subject.name,student:student.name}};
        }
      });
    });
    for(const id of Object.keys(nextDirty))if(nextDirty[id])refusedRef.current.delete(id);
    setCells(nextCells);setErrors(nextErrors);setDirty(nextDirty);setPartCells(nextPartCells);
    setStatus({key:'grid.status.pasted',params:{filled,refused,cut}});
  };

  /** Absent for the whole row: the sheet's `A` column, as one click. */
  const toggleRowAbsent=(studentId:string):void=>{
    if(!editable)return;
    const values=cells[studentId]||{};
    const taken=subjects.filter(subject=>{const student=students.find(entry=>entry.id===studentId);return !student?.applicable||student.applicable.includes(subject.id)});
    const allAbsent=taken.every(subject=>isAbsentToken(values[subject.id]||''));
    // Absent for the row is absent for every subject: a student who was not there has no marks at all.
    const next=Object.fromEntries(taken.map(subject=>{
      if(!allAbsent)return [subject.id,'A'];
      // Coming back from absent, a subject with components re-adds itself from what was already typed.
      if(!subject.parts.length)return [subject.id,''];
      const slots=subject.parts.map((_,slot)=>partText(partCells,studentId,subject.id,slot).trim());
      return [subject.id,slots.every(entry=>entry!=='')?slots.every(isAbsentToken)?'A':String(sumExamScores(slots.map(entry=>isAbsentToken(entry)?0:digitsOf(entry)))):''];
    }));
    void values;
    markEdited(studentId);
    refusedRef.current.delete(studentId);
    setCells(current=>({...current,[studentId]:next}));
    setErrors(current=>{
      const copy={...current};
      for(const subject of taken)delete copy[cellKey(studentId,subject.id)];
      return copy;
    });
    setDirty(current=>({...current,[studentId]:true}));
    setStatus({key:allAbsent?'grid.status.present':'grid.status.absent',params:{student:students.find(entry=>entry.id===studentId)?.name||''}});
  };

  const summary=live.summary;
  const number=(value:number|null):string=>value===null?'—':formatNumber(Math.round(value*10)/10,digits);
  /**
   * One row's state, in the order an operator would ask about it: a row somebody else has changed
   * outranks everything (this grid will not overwrite it), absence outranks the marks, a row this
   * browser has not sent yet says so, a complete row says it is saved, and a row with something typed
   * but a hole in it says it is incomplete rather than looking finished.
   */
  const rowStatus=(student:GridStudent,row?:GridLive['rows'][number]):{value:string;key:string}=>{
    if(stale[student.id])return {value:'stale',key:'grid.rowStale'};
    // An invalid component can leave a previously stored subject total intact. Never show its old
    // saved tick while the operator has a red, unsaved number in that component.
    if(Object.keys(errors).some(key=>key.startsWith(`${student.id}::`)))return {value:'invalid',key:'grid.rowInvalid'};
    if(dirty[student.id])return {value:'unsaved',key:'grid.rowUnsaved'};
    if(row?.absent)return {value:'absent',key:'grid.rowAbsent'};
    if(row?.complete)return {value:'saved',key:'grid.rowSaved'};
    const typed=subjects.filter(subject=>!student.applicable||student.applicable.includes(subject.id)).some(subject=>String((cells[student.id]||{})[subject.id]||'').trim()!=='');
    return typed?{value:'incomplete',key:'grid.rowIncomplete'}:{value:'empty',key:'grid.rowEmpty'};
  };
  if(!students.length)return <p className="admin-help" data-grid-empty>{t('grid.noStudents')}</p>;
  return <div className="center-exam-gridwrap" data-exam-grid data-editable={editable?'yes':'no'}>
    <div className="center-exam-gridbar">
      <p className="admin-help">{editable?t('grid.help'):t('grid.readOnly')} {t('grid.rankByPercentage')}</p>
      {/* A save in flight is a disabled button with a spinner and the word "saving" on it: the grid
          autosaves as well, and an operator who cannot see the write is an operator who clicks again. */}
      {editable&&<SubmitButton type="button" className="admin-mini-button" data-grid-save
        onClick={()=>{asked.current=true;void save()}} disabled={!dirtyIds.length} pending={pending}
        busyLabel={t('grid.saving')}
        label={<>{t('grid.saveNow')}{dirtyIds.length?` (${formatNumber(dirtyIds.length,digits)})`:''}</>}/>}
      <span className="admin-help" data-grid-status role="status">{pending?t('grid.status.savingShort'):status?t(status.key,inDigits(digits)(status.params)):dirtyIds.length?t('grid.status.unsaved',{count:formatNumber(dirtyIds.length,digits)}):''}</span>
      {/* A spreadsheet is a second door, not the door: it stays folded until an operator opens it, and
          the grid above is complete and writable without it. */}
      {importDoor&&<details className="center-exam-importfold" data-import-fold>
        <summary className="admin-mini-button" data-grid-import-toggle>{t('grid.importToggle')}</summary>
        <div className="center-exam-importfold-body">
          <p className="admin-help" data-grid-import-help>{t('grid.importToggleHelp')}</p>
          {importDoor}
        </div>
      </details>}
    </div>
    <div className="admin-table-wrap"><table className="center-exam-grid" ref={table} onPaste={onPaste} data-grid-table>
      <caption>{t('grid.caption')}</caption>
      <thead><tr>
        <th scope="col">{t('col.roll')}</th>
        <th scope="col">{t('col.student')}</th>
        {columns.map(column=>{
          const subject=subjects.find(entry=>entry.id===column.subject);
          if(!subject)return null;
          const part=column.part===null?null:subject.parts[column.part];
          /* A subject with components gets a column per component, each named after the subject and the
             part, each with its own ceiling — the creator's split, visible where the marks are typed. */
          return <th scope="col" key={`${subject.id}:${column.part}`}>
            {part?`${subject.name} · ${part.name}`:subject.name}
            <small>{t('grid.fullOf',{full:formatNumber(part?part.marks:subject.full,digits)})}</small>
          </th>;
        })}
        <th scope="col">{t('col.total')}</th><th scope="col">{t('col.percentage')}</th>
        <th scope="col">{t('col.grade')}</th><th scope="col">{t('col.point')}</th><th scope="col">{t('col.rank')}</th>
        {editable&&<th scope="col">{t('col.absent')}</th>}
        <th scope="col">{t('col.status')}</th>
      </tr></thead>
      <tbody>{students.map((student,rowIndex)=>{
        const row=live.rows.find(entry=>entry.studentId===student.id);
        const missing=missingByStudent.get(student.id)||[];
        const missingKeys=new Set(missing.map(cell=>missingCellKey(cell.subjectId,cell.part)));
        const missingSubjects=[...new Set(missing.map(cell=>subjects.find(entry=>entry.id===cell.subjectId)?.name||''))].filter(Boolean).join(', ');
        return <tr key={student.id} id={`exam-row-${student.id}`} data-row={student.id} data-row-stale={stale[student.id]?'true':undefined} data-row-dirty={dirty[student.id]?'true':undefined}>
          <td data-cell-roll>{student.roll||'—'}</td>
          <th scope="row">{student.name}<small>{student.examOnly?t('guest.badge'):student.studentId}{student.group?` · ${t(`groups.${student.group}`)}`:''}</small>
            {student.needsGroup&&<small className="group-missing" data-needs-group>{t('groups.missing')}</small>}
            {student.subjectsAssigned===false&&<small>{t('grid.assignmentRequired')}</small>}
            {missing.length>0&&<small data-row-missing>{t('grid.rowMissing',{subjects:missingSubjects})}</small>}
            {editable&&<SubjectPicker key={student.applicable?.join(',')} examId={examId} student={student} subjects={subjects} disabled={!!dirty[student.id]||pending}/>}
            {editable&&<ExamParticipationButton examId={examId} studentId={student.id} name={student.name} takesPart={false} onDone={()=>forget(student.id)}/>}</th>
          {columns.map((column,columnIndex)=>{
            const subject=subjects.find(entry=>entry.id===column.subject);
            if(!subject)return null;
            if(student.applicable&&!student.applicable.includes(subject.id))return <td key={`${subject.id}:${column.part}`} data-not-applicable title={t('grid.notApplicable')}>—</td>;
            if(column.part!==null){
              const part=subject.parts[column.part],key=cellKey(student.id,subject.id),slot=column.part;
              const error=errors[`${key}::${slot}`],value=partText(partCells,student.id,subject.id,slot);
              const absent=isAbsentToken((cells[student.id]||{})[subject.id]||'');
              const isMissing=missingKeys.has(missingCellKey(subject.id,slot));
              return <td key={`${key}:${slot}`} data-cell={`${key}:${slot}`} data-cell-part={slot}>
                <input className="admin-input center-exam-cell" data-student={student.id} data-subject={subject.id} data-part={slot}
                  data-gridrow={rowIndex} data-gridcolumn={columnIndex} data-absent={absent?'true':undefined}
                  data-cell-missing={isMissing?'true':undefined}
                  type="text" inputMode="decimal" autoComplete="off" readOnly={!editable}
                  value={value} maxLength={6} placeholder={t('grid.placeholder')}
                  aria-label={t('grid.partCellLabel',{student:student.name,subject:subject.name,part:part.name})}
                  aria-invalid={error?'true':undefined}
                  onChange={event=>setPartValue(student.id,subject.id,slot,event.target.value)}
                  onKeyDown={event=>onKeyDown(event,rowIndex,columnIndex)}/>
              </td>;
            }
            const key=cellKey(student.id,subject.id),error=errors[key],value=(cells[student.id]||{})[subject.id]??'';
            const isMissing=missingKeys.has(missingCellKey(subject.id,null));
            return <td key={subject.id} data-cell={key}>
              <input className="admin-input center-exam-cell" data-student={student.id} data-subject={subject.id}
                data-gridrow={rowIndex} data-gridcolumn={columnIndex} data-absent={isAbsentToken(value)?'true':undefined}
                data-cell-missing={isMissing?'true':undefined}
                type="text" inputMode="decimal" autoComplete="off" readOnly={!editable}
                value={value} maxLength={6} placeholder={t('grid.placeholder')}
                aria-label={t('grid.cellLabel',{student:student.name,subject:subject.name})}
                aria-invalid={error?'true':undefined}
                onChange={event=>setValue(student.id,subject.id,event.target.value)}
                onKeyDown={event=>onKeyDown(event,rowIndex,columnIndex)}/>
            </td>;
          })}
          <td data-cell-total>{row?.total===null||row?.total===undefined?'—':`${formatNumber(row.total,digits)} / ${formatNumber(row.fullTotal??0,digits)}`}</td>
          <td data-cell-percentage>{number(row?.percentage??null)}</td>
          <td data-cell-grade>{!row?.grade?'—':row.grade==='ABSENT'?t('grades.absent'):row.grade==='FAIL'?t('grades.fail'):row.grade}</td>
          <td data-cell-point>{row?.point?formatNumber(row.point,digits):'—'}</td>
          <td data-cell-position>{row?.position?formatNumber(row.position,digits):'—'}</td>
          {editable&&<td><button type="button" className="admin-mini-button" data-absent-row={student.id} aria-pressed={subjects.filter(subject=>!student.applicable||student.applicable.includes(subject.id)).every(subject=>isAbsentToken((cells[student.id]||{})[subject.id]||''))} onClick={()=>toggleRowAbsent(student.id)}>{t('grid.absentToggle')}</button></td>}
          {/* Where this row stands, said in one word: the grid autosaves, so "not saved yet" and "saved"
              are facts an operator has to be able to read without watching the bar above the table. */}
          <td data-cell-status={rowStatus(student,row).value}>{['saved','absent'].includes(rowStatus(student,row).value)&&<span className="center-exam-saved-tick" data-row-saved-tick aria-hidden="true">✓ </span>}{t(rowStatus(student,row).key)}</td>
        </tr>;
      })}</tbody>
      <tfoot><tr>
        <th scope="row" colSpan={2}>{t('summary.title')}</th>
        {/* One average per SUBJECT, not per column: a subject split into components gets one cell that
            spans its own columns, so the footer lines up with a body that has a column per component.
            A footer counted in subjects under a body counted in columns is a summary printed under the
            wrong child's marks — the one mistake a marks grid must not make. */}
        {columns.map(column=>{
          if(column.part!==null&&column.part>0)return null;
          const subject=subjects.find(entry=>entry.id===column.subject);
          if(!subject)return null;
          const row=summary.subjects.find(entry=>entry.subject===subject.id);
          return <td key={`${subject.id}:${column.part}`} colSpan={column.part===null?1:Math.max(1,subject.parts.length)}
            data-summary-subject={subject.id} title={t('summary.subjectAverage')}>{number(row?.average??null)}</td>;
        })}
        <td colSpan={6+(editable?1:0)} data-summary-foot>{t('summary.average')}: {number(summary.average)} · {t('summary.passRate')}: {summary.passRate===null?'—':`${formatNumber(summary.passRate,digits)}%`} · {t('summary.counted')}: {formatNumber(summary.counted,digits)}</td>
      </tr></tfoot>
    </table></div>
    <CellErrors errors={errors} digits={digits}/>
    <dl className="center-exam-summary" data-exam-summary>
      <div><dt>{t('summary.students')}</dt><dd data-summary-students>{formatNumber(summary.students,digits)}</dd></div>
      <div><dt>{t('summary.counted')}</dt><dd data-summary-counted>{formatNumber(summary.counted,digits)}</dd></div>
      <div><dt>{t('summary.absent')}</dt><dd data-summary-absent>{formatNumber(summary.absent,digits)}</dd></div>
      <div><dt>{t('summary.passed')}</dt><dd data-summary-passed>{formatNumber(summary.passed,digits)}</dd></div>
      <div><dt>{t('summary.failed')}</dt><dd data-summary-failed>{formatNumber(summary.failed,digits)}</dd></div>
      <div><dt>{t('summary.average')}</dt><dd data-summary-average>{number(summary.average)}</dd></div>
      <div><dt>{t('summary.highest')}</dt><dd data-summary-highest>{number(summary.highest)}</dd></div>
      <div><dt>{t('summary.lowest')}</dt><dd data-summary-lowest>{number(summary.lowest)}</dd></div>
      <div><dt>{t('summary.passRate')}</dt><dd data-summary-passrate>{summary.passRate===null?'—':`${formatNumber(summary.passRate,digits)}%`}</dd></div>
    </dl>
  </div>;
}

/**
 * The upload door: preview a CSV or XLSX against the class roster, then commit exactly what was shown.
 *
 * The same file is posted twice and its hash is compared, so what the teacher reviewed is what lands —
 * and a row the sheet could not match to ONE student is listed as ambiguous rather than guessed at,
 * because a mark written onto the wrong child is the one mistake this screen must never make.
 */
export function MarksImport({examId,onImported,digits}:{examId:string;onImported:()=>void;digits:Digits}){
  const t=useTranslations('exams');
  const localize=inDigits(digits);
  const router=useRouter();
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState<MarksImportState|null>(null);
  const [busy,setBusy]=useState(false);
  const [outcome,setOutcome]=useState<MarksImportState|null>(null);
  const run=async(mode:'preview'|'commit'):Promise<void>=>{
    if(!file)return;
    setBusy(true);
    const form=new FormData();
    form.set('exam',examId);
    form.set('file',file);
    if(mode==='commit'&&preview?.hash)form.set('hash',preview.hash);
    const action=mode==='preview'?previewMarksAction:commitMarksAction;
    const state=await action({status:'idle'},form);
    if(mode==='preview')setPreview(state);
    else{
      setOutcome(state);
      if(state.status==='ok'){setPreview(null);setFile(null);router.refresh();onImported()}
    }
    setBusy(false);
  };
  return <div className="center-exam-import" data-marks-import>
    <label>{t('import.label')}<input type="file" accept=".csv,.txt,.xlsx,.xlsm" data-import-file
      onChange={event=>{setFile(event.target.files?.[0]||null);setPreview(null);setOutcome(null)}}/></label>
    <p className="admin-help">{t('import.help')}</p>
    <button type="button" className="admin-mini-button" data-import-preview disabled={!file||busy} onClick={()=>{void run('preview')}}>{t('import.preview')}</button>
    {preview&&preview.status==='ok'&&<>
      <p data-import-counts>{t('import.counts',localize({rows:preview.counts?.rows??0,ready:preview.counts?.ready??0,unmatched:preview.counts?.unmatched??0,ambiguous:preview.counts?.ambiguous??0,incomplete:preview.counts?.incomplete??0,invalid:preview.counts?.invalid??0}))}</p>
      {preview.unusedHeaders?.length?<p className="admin-help" data-import-unused>{t('import.unused',{columns:preview.unusedHeaders.join(', ')})}</p>:null}
      <div className="admin-table-wrap"><table className="center-exam-importpreview" data-import-table>
        <thead><tr><th>{t('import.col.row')}</th><th>{t('import.col.student')}</th><th>{t('import.col.status')}</th><th>{t('import.col.marks')}</th></tr></thead>
        <tbody>{(preview.rows||[]).map(row=><tr key={row.row} data-import-row={row.row} data-import-status={row.status}>
          <td>{formatNumber(row.row,digits)}</td>
          <td>{row.studentName||row.matches.join(' / ')||'—'}</td>
          <td>{t(row.statusKey)}</td>
          <td>{row.cells.map(cell=>cell.ok||!cell.messageKey?cell.raw:t(cell.messageKey,localize({subject:cell.subject,full:cell.full??0}))).join(' · ')}</td>
        </tr>)}</tbody>
      </table></div>
      <button type="button" className="button button-navy" data-import-confirm disabled={busy||!(preview.counts?.ready)} onClick={()=>{void run('commit')}}>{t('import.commit',{count:formatNumber(preview.counts?.ready??0,digits)})}</button>
    </>}
    {preview&&preview.status==='error'&&<p role="alert" className="admin-feedback error" data-import-error>{t(preview.messageKey||'errors.failed',localize(preview.messageParams||{}))}</p>}
    {outcome&&<p role="status" data-import-outcome>{outcome.status==='ok'
      ? t('import.saved',{count:formatNumber(outcome.saved??0,digits)})
      : t(outcome.messageKey||'errors.failed',localize(outcome.messageParams||{}))}</p>}
  </div>;
}

function SubjectPicker({examId,student,subjects,disabled}:{examId:string;student:GridStudent;subjects:GridSubject[];disabled:boolean}){
  const t=useTranslations('exams');
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  return <details className="exam-subject-picker" data-subject-picker={student.id}>
    <summary>{t('grid.chooseSubjects')}</summary>
    <form onSubmit={async event=>{
      event.preventDefault();setBusy(true);setMessage('');
      const data=new FormData(event.currentTarget);data.set('exam',examId);data.set('student',student.id);
      const out=await assignExamSubjectsAction({status:'idle'},data);
      setBusy(false);
      if(out.status==='ok')router.refresh();else setMessage(t(out.messageKey||'errors.failed'));
    }}>
      {subjects.map(subject=><label key={subject.id}><input type="checkbox" name="subject" value={subject.id}
        defaultChecked={!student.applicable||student.applicable.includes(subject.id)} disabled={disabled||busy}/>{subject.name}</label>)}
      {(!student.examOnly||student.group)&&<label><input type="checkbox" name="saveDefault" value="yes" disabled={disabled||busy}/>{t('grid.saveDefaultSubjects')}</label>}
      <button type="submit" className="admin-mini-button" disabled={disabled||busy}>{t('grid.applySubjects')}</button>
      {message&&<span role="alert">{message}</span>}
    </form>
  </details>;
}

/** The grid plus its upload door, wired to re-read the class after an import lands. */
/** Students whose group has no subject in this exam. Nothing waits for them; one can still be brought in by hand. */
function NotSitting({examId,students,subjects,editable,digits}:{examId:string;students:GridStudent[];subjects:GridSubject[];editable:boolean;digits:Digits}){
  const t=useTranslations('exams');
  if(!students.length)return null;
  return <details className="exam-left-out" data-not-sitting>
    <summary>{t('groups.notSitting',{count:formatNumber(students.length,digits)})}</summary>
    <p className="admin-help">{t('groups.notSittingHelp')}</p>
    <ul>{students.map(student=><li key={student.id} data-not-sitting-student={student.id}>
      <span>{student.roll?`${student.roll} · `:''}<strong>{student.name}</strong><small>{t(`groups.${student.group}`)}</small></span>
      {editable&&<SubjectPicker examId={examId} student={student} subjects={subjects} disabled={false}/>}
    </li>)}</ul>
  </details>;
}

export function ExamMarksPanel({examId,subjects,students,excluded,notSitting=[],unlisted=[],groupsHref,bands,canWrite,digits,published}:{
  notSitting?:GridStudent[];unlisted?:string[];
  /** Where a group or the subject list is changed; left out for a reader who may not. */
  groupsHref?:string;
  examId:string;subjects:GridSubject[];students:GridStudent[];excluded:{id:string;name:string;roll:string;hasMarks:boolean}[];
  bands:{min:number;label:string;point:number}[];canWrite:boolean;digits:Digits;published:boolean;
}){
  const router=useRouter();
  const t=useTranslations('exams');
  const [reload,setReload]=useState(0);
  const missing=students.filter(student=>student.needsGroup).length,open=canWrite&&!published;
  return <div className="center-exam-panel">
    {open&&missing>0&&<p className="notice-box" data-groups-missing>{t('groups.missingNotice',{count:formatNumber(missing,digits)})}{groupsHref&&<> <Link className="text-link" href={groupsHref}>{t('groups.missingLink')}</Link></>}</p>}
    {open&&unlisted.length>0&&students.some(student=>student.group)&&<p className="admin-help" data-unlisted-subjects>{t('groups.unlisted',{subjects:unlisted.join(', ')})}{groupsHref&&<> <Link className="text-link" href={`${groupsHref}#subjects`}>{t('groups.unlistedLink')}</Link></>}</p>}
    <MarksGrid key={reload} examId={examId} subjects={subjects} students={students} bands={bands}
      canWrite={canWrite} digits={digits} published={published}
      importDoor={!published&&canWrite
        ? <MarksImport examId={examId} digits={digits} onImported={()=>{setReload(count=>count+1);router.refresh()}}/>
        : null}/>
    <NotSitting examId={examId} students={notSitting} subjects={subjects} editable={canWrite&&!published} digits={digits}/>
    <LeftOutStudents examId={examId} students={excluded} editable={canWrite&&!published} digits={digits}/>
  </div>;
}
