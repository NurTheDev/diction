import 'server-only';
import {monthRollTotals} from '@/lib/attendance/data';
import {studentResultHistory,type StudentResult} from '@/lib/exams/student-results';
import {liveClassDues} from './dues-query';

export type StudentGlance={due:number|null;came:number;held:number;exam:StudentResult|null};
/** The four answers the desk wants before anything else. One that cannot be read leaves the others standing. */
export async function studentGlance({id,classId,month,locale,withDues}:{id:string;classId:string;month:string;locale:string;withDues:boolean}):Promise<StudentGlance>{
  const [due,roll,history]=await Promise.all([
    withDues?liveClassDues(classId).then(data=>data.rows.find(row=>String(row.student._id)===id)?.total||0).catch(()=>null):null,
    monthRollTotals(id,classId,month).catch(()=>null),
    studentResultHistory(id,locale).catch(()=>null),
  ]);
  return {due,came:roll?.daysAttended||0,held:roll?.daysHeld||0,exam:history?.results[0]??null};
}
