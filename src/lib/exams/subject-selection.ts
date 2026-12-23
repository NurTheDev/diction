export interface SubjectChoice{student:string;subjects:string[];offered?:string[]}
/** The hand choices saved on an exam, with plain ids. */
export const choicesOf=(exam:{subjectSelections?:{student:unknown;subjects:unknown[];offered?:unknown[]}[]}):SubjectChoice[]=>
  (exam.subjectSelections||[]).map(entry=>({student:String(entry.student),subjects:entry.subjects.map(String),offered:(entry.offered||[]).map(String)}));

/** An explicit exam selection takes precedence, then the student's group, then their reusable subject names.
 * Existing marked rows retain their own subject IDs when a draft is expanded, so adding a
 * subject never silently converts a previously saved result into an absence.
 * `group` is what `groupSubjectIds` answered; leave it out for a student without a group. */
export function applicableSubjects(subjects:{id:string;name:string}[],studentId:string,
  selections:SubjectChoice[]=[],defaults:string[]=[],savedMarks:string[]=[],group?:string[]):string[]{
  const pick=(wanted:(id:string)=>boolean)=>subjects.map(subject=>subject.id).filter(wanted);
  const selected=selections.find(entry=>entry.student===studentId);
  // A choice whose subjects are all gone from the exam says nothing any more.
  if(selected&&pick(id=>selected.subjects.includes(id)).length){
    // A subject added after the hand choice was not on that screen: the group decides it.
    const later=(id:string)=>!!group?.includes(id)&&!!selected.offered?.length&&!selected.offered.includes(id);
    return pick(id=>selected.subjects.includes(id)||later(id));
  }
  if(group)return pick(id=>group.includes(id)||savedMarks.includes(id));
  if(savedMarks.length)return pick(id=>savedMarks.includes(id));
  if(defaults.length){
    const names=new Set(defaults.map(name=>name.trim().toLocaleLowerCase()));
    return subjects.filter(subject=>names.has(subject.name.trim().toLocaleLowerCase())).map(subject=>subject.id);
  }
  return subjects.map(subject=>subject.id);
}

/** A previously saved subject set is already an explicit choice in the marks register.
 * Only a student with neither saved marks, a group nor an exam override must choose manually after
 * a marked draft is expanded. This rule is shared by the publish read and its transaction. */
export function subjectSelectionConfirmed(required:boolean,overridden:boolean,savedMarks:readonly unknown[]=[]):boolean{
  return !required||overridden||savedMarks.length>0;
}
