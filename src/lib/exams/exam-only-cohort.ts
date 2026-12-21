/** A classless legacy exam-only admission may inherit a cohort only when every existing
 * registration already belongs to that exact class and its shift (or a class-wide exam).
 * This is about preserving historical marks, not inferring a new class from a name. */
export function historicalExamOnlyCohortMatches(
  registrations:{exam:unknown;classGroup:unknown}[],
  exams:{_id:unknown;classGroups:unknown[];examShift?:string|null}[],
  classGroup:string,examShift:string,
):boolean{
  if(!registrations.length)return true;
  const byId=new Map(exams.map(exam=>[String(exam._id),exam]));
  return registrations.every(row=>{
    const exam=byId.get(String(row.exam));
    return !!exam&&String(row.classGroup)===classGroup&&
      Array.isArray(exam.classGroups)&&exam.classGroups.some(id=>String(id)===classGroup)&&
      (!exam.examShift||exam.examShift===examShift);
  });
}
