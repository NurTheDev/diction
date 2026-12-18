import 'server-only';
import mongoose from 'mongoose';
import {CenterStudent,CenterPayment,CenterFeeWaiver,CenterSettings} from '@/models/CenterRecords';
import {dhakaCalendar,monthStatus,type FeeChange,type HoldPeriod,type YearMonth} from './month-status';

export type MonthRoll={_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};studentId:string;startMonth:YearMonth;feeHistory:FeeChange[];holds:HoldPeriod[]};
export type MonthUnpaidRow={student:MonthRoll;fee:number;paid:number;due:number};

/** Current Dhaka month, including pending (before due day) and partial balances. Never old arrears. */
export function unpaidForMonth(students:MonthRoll[],payments:Map<string,number>,waived:Set<string>,now:Date,dueDay:number):MonthUnpaidRow[]{
  const month=dhakaCalendar(now);
  return students.flatMap(student=>{
    const id=String(student._id);
    const result=monthStatus({month,startMonth:student.startMonth,feeHistory:student.feeHistory,holds:student.holds||[],paid:payments.get(id)||0,waived:waived.has(id),now,dueDay});
    return result.due>0&&result.status!=='HELD'&&result.status!=='NOT_APPLICABLE'
      ?[{student,fee:result.fee,paid:result.paid,due:result.due}]:[];
  });
}

/** Caller must authorize the class first. Only the active roll is printed for classroom use. */
export async function liveThisMonthUnpaid(classId:string,now=new Date()):Promise<MonthUnpaidRow[]>{
  if(!mongoose.isValidObjectId(classId))throw Error('INVALID_CLASS');
  const students=await CenterStudent.find({classGroup:new mongoose.Types.ObjectId(classId),status:'active'})
    .select('name studentId startMonth feeHistory holds').sort({'name.bn':1,_id:1}).limit(1001).lean<MonthRoll[]>();
  if(students.length>1000)throw Error('TOO_MANY_STUDENTS');
  const ids=students.map(s=>s._id),today=dhakaCalendar(now);
  const [payments,waivers,settings]=await Promise.all([
    CenterPayment.aggregate<{_id:mongoose.Types.ObjectId;amount:number}>([
      {$match:{student:{$in:ids},type:'monthly',status:'valid',academicYear:today.year,month:today.month}},
      {$group:{_id:'$student',amount:{$sum:'$amount'}}},
    ]),
    CenterFeeWaiver.find({student:{$in:ids},year:today.year,month:today.month,status:{$ne:'void'}}).select('student').lean<{student:mongoose.Types.ObjectId}[]>(),
    CenterSettings.findOne({key:'main'}).select('dueDay').lean<{dueDay?:number}>(),
  ]);
  return unpaidForMonth(students,new Map(payments.map(p=>[String(p._id),p.amount])),new Set(waivers.map(w=>String(w.student))),now,settings?.dueDay??10);
}
