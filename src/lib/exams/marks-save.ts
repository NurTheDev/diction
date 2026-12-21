import type {ExamState} from './exam-state';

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
