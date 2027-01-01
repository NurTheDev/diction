import type {FamilyChildDues} from './family-briefing';
export type NotYetDue={monthKey:string;due:number;payBy:string};
/** What is late, and what is only waiting for its due day. Together they are the whole amount owed. */
export function splitDues({outstanding,dueMonths,notYet}:{outstanding:number;dueMonths:string[];notYet?:NotYetDue|null}){
  return {overdue:outstanding-(notYet?.due||0),months:dueMonths.filter(month=>month!==notYet?.monthKey),notYet:notYet||null};
}
/** Never turn an unreadable child's statement into a false 'nothing owed'. */
export function parentHomeRows(knownChildren:readonly {id:string;name:string}[],dues:readonly FamilyChildDues[]){
  const byId=new Map(dues.map(child=>[child.id,child]));
  return knownChildren.map(child=>byId.get(child.id)||{...child,outstanding:null,dueMonths:[]});
}
