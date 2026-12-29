import type {RollStatus} from './rules';
/** Never infer marks for an already-saved day, or for an uneditable sheet. A new editable
 * roll starts present for every active student, absent for one whose guardian said so beforehand; held students have no radio/posted mark. */
export function initialRollMarks<T extends {id:string;onHold:boolean;mark:RollStatus|null;leave?:unknown}>(
 students:readonly T[],revision:number,editable:boolean):Record<string,RollStatus|null>{
 return Object.fromEntries(students.map(student=>[student.id,
  editable&&revision<0&&!student.onHold?student.leave?'absent':'present':student.mark]));
}
