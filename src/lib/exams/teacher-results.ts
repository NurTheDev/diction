/**
 * #16 · A teacher's results at a glance: one row per published exam, newest first, with the pass-rate
 * change against the exam before it. Pure, so the arithmetic is tested without a database.
 */
export interface TeacherResultInput{
  id:string;name:string;date:string;
  fullMarks:number;average:number|null;counted:number;passRate:number|null;
}
export interface TeacherResultRow{
  id:string;name:string;date:string;counted:number;
  averagePercent:number|null;passRate:number|null;change:number|null;
}

const round1=(value:number)=>Math.round(value*10)/10;

export function teacherResultRows(exams:TeacherResultInput[]):TeacherResultRow[]{
  const sorted=[...exams].sort((a,b)=>b.date.localeCompare(a.date));
  return sorted.map((exam,index)=>{
    const older=sorted.slice(index+1).find(row=>row.passRate!==null);
    return {
      id:exam.id,name:exam.name,date:exam.date,counted:exam.counted,
      averagePercent:exam.average!==null&&exam.fullMarks>0?round1(exam.average/exam.fullMarks*100):null,
      passRate:exam.passRate,
      change:exam.passRate!==null&&older?.passRate!=null?round1(exam.passRate-older.passRate):null,
    };
  });
}
