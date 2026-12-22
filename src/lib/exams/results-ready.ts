import type {ExamDetailView} from './exam-view';
/** A publish prompt is 'ready' only when every currently eligible roster/guest row has
 * a saved result with a mark (or explicit absence) for every subject and component. */
export function resultsReadiness(view:Pick<ExamDetailView,'students'|'results'|'subjects'|'tooMany'>){
 const saved=new Map(view.results.map(result=>[result.studentId,result]));
 const complete=(student:ExamDetailView['students'][number])=>{
  const result=saved.get(student.id);
  if(student.subjectsAssigned===false||!result||!result.grade||Object.keys(result.marks).length!==(student.applicable||view.subjects.map(subject=>subject.id)).length)return false;
  return (student.applicable||view.subjects.map(subject=>subject.id)).length>0&&view.subjects.filter(subject=>(!student.applicable||student.applicable.includes(subject.id))).every(subject=>{
   const mark=result.marks[subject.id];
   if(!mark||(!mark.absent&&mark.obtained===null))return false;
   if(mark.absent)return true;
   // Saved component labels may be in the exam's original language while the view is localized.
   // The marks engine stores them in subject-part order, so compare positions, not translated names.
   // Single-score subjects have no components; older stored results may omit `parts` entirely.
   // The marks engine treats that as an empty component list, and publication must agree.
   const parts=mark.parts||[];
   return parts.length===subject.parts.length&&subject.parts.every((_,index)=>{
    const part=parts[index];return part.absent||part.obtained!==null;
   });
  });
 };
 const incomplete=view.students.filter(student=>!complete(student));
 const missing=incomplete.length;
 return {ready:!view.tooMany&&view.students.length>0&&view.subjects.length>0&&missing===0,
  missing,students:view.students.length,
  blockers:incomplete.map(student=>({id:student.id,name:student.name,reason:student.subjectsAssigned===false?'subjects':'marks' as 'subjects'|'marks'}))};
}
