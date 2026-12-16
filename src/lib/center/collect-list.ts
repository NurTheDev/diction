import type {DueMonth} from './dues';

/** One line of the "students with dues" list on the collect screen. Totals come from the dues engine unchanged. */
export type CollectDueRow={
  id:string;name:{bn:string;en:string};studentId:string;phone:string;
  classId:string;className:{bn:string;en?:string};
  months:number;total:number;oldest:{year:number;month:number};
};

type Row={student:{_id:unknown;name:{bn:string;en:string};studentId:string;guardianPhone:string};months:DueMonth[];total:number};

/** A student who owes nothing is not on the list; the oldest owed month is the one the desk collects first. */
export function collectRow(row:Row,cls:{id:string;name:{bn:string;en?:string}}):CollectDueRow|null{
  const owed=row.months.filter(m=>m.due>0).sort((a,b)=>a.year-b.year||a.month-b.month);
  if(!owed.length||!(row.total>0))return null;
  return {
    id:String(row.student._id),name:row.student.name,studentId:row.student.studentId,phone:row.student.guardianPhone||'',
    classId:cls.id,className:cls.name,months:owed.length,total:row.total,
    oldest:{year:owed[0].year,month:owed[0].month},
  };
}
