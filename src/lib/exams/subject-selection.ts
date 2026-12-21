/** An explicit exam selection takes precedence over the student's reusable subject names.
 * Existing marked rows retain their own subject IDs when a draft is expanded, so adding a
 * subject never silently converts a previously saved result into an absence. */
export function applicableSubjects(subjects:{id:string;name:string}[],studentId:string,
  selections:{student:string;subjects:string[]}[]=[],defaults:string[]=[],savedMarks:string[]=[]):string[]{
  const selected=selections.find(entry=>entry.student===studentId);
  if(selected)return subjects.filter(subject=>selected.subjects.includes(subject.id)).map(subject=>subject.id);
  if(savedMarks.length)return subjects.filter(subject=>savedMarks.includes(subject.id)).map(subject=>subject.id);
  if(defaults.length){
    const names=new Set(defaults.map(name=>name.trim().toLocaleLowerCase()));
    const matched=subjects.filter(subject=>names.has(subject.name.trim().toLocaleLowerCase())).map(subject=>subject.id);
    return matched;
  }
  return subjects.map(subject=>subject.id);
}

/** A previously saved subject set is already an explicit choice in the marks register.
 * Only a student with neither saved marks nor an exam override must choose manually after
 * a marked draft is expanded. This rule is shared by the publish read and its transaction. */
export function subjectSelectionConfirmed(required:boolean,overridden:boolean,savedMarks:readonly unknown[]=[]):boolean{
  return !required||overridden||savedMarks.length>0;
}
