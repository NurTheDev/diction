import {matchClasses,type ClassLike} from '@/lib/classes/class-catalog';

/** A suggestion, NEVER a selection: the running classes that fit the public form's grade. */
export function admissionClassSuggestions(grade:string,classes:readonly ClassLike[]):string[]{
  return matchClasses(grade,classes).map(group=>group.id);
}
