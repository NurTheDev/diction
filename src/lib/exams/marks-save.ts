import type {ExamState} from './exam-state';
import {isAbsentToken} from './vocab';

/** Only the rows the server confirms are saved may lose their dirty flag. A top-level action
 * refusal has no per-row refusals, but it is NOT a successful batch of every row. */
export function confirmedMarkRows(attempted:readonly string[],outcome:ExamState):string[]{
  if(outcome.status!=='ok'&&!(outcome.status==='error'&&outcome.refusals?.length))return [];
  const refused=new Set((outcome.refusals||[]).map(row=>row.studentId));
  const confirmed=attempted.filter(id=>!refused.has(id));
  return outcome.saved===confirmed.length?confirmed:[];
}

/** A successful response acknowledges the submitted version, not edits typed while it was in flight.
 * Those later edits must remain dirty and be sent again against the newly stored revision. */
export function unchangedConfirmedMarkRows(attempted:readonly string[],outcome:ExamState,
  submitted:Readonly<Record<string,number>>,current:Readonly<Record<string,number>>):string[]{
  return confirmedMarkRows(attempted,outcome).filter(id=>submitted[id]===current[id]);
}

export interface MissingRowCell{subjectId:string;part:number|null}

/** The cells a partly typed row still lacks before the grid will write it. A row is written whole or
 * not at all, so an empty component (or a subject without components) keeps even the numbers already
 * typed off the server until it is filled or replaced with `A`. A subject already marked absent for
 * the row does not ask for its components. */
export function missingRowCells(input:{
  student:{id:string;applicable?:string[]};
  subjects:{id:string;parts:{name:string}[]}[];
  cells:Record<string,Record<string,string>>;
  partCells:Record<string,Record<string,Record<number,string>>>;
}):MissingRowCell[]{
  const {student,subjects,cells,partCells}=input;
  const values=cells[student.id]||{};
  const missing:MissingRowCell[]=[];
  for(const subject of subjects){
    if(student.applicable&&!student.applicable.includes(subject.id))continue;
    const whole=String(values[subject.id]??'').trim();
    if(isAbsentToken(whole))continue;
    if(!subject.parts.length){
      if(whole==='')missing.push({subjectId:subject.id,part:null});
      continue;
    }
    const key=`${student.id}::${subject.id}`;
    for(let slot=0;slot<subject.parts.length;slot+=1){
      const raw=partCells[student.id]?.[key]?.[slot]??'';
      if(String(raw).trim()==='')missing.push({subjectId:subject.id,part:slot});
    }
  }
  return missing;
}
