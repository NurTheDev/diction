import type {FamilyChildDues} from './family-briefing';
/** Never turn an unreadable child's statement into a false 'nothing owed'. */
export function parentHomeRows(knownChildren:readonly {id:string;name:string}[],dues:readonly FamilyChildDues[]){
  const byId=new Map(dues.map(child=>[child.id,child]));
  return knownChildren.map(child=>byId.get(child.id)||{...child,outstanding:null,dueMonths:[]});
}
