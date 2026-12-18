import {monthKey,type DueMonth} from './dues';
/** A real partial payment: valid monthly cash against a month still owed. The due engine labels
 * overdue months DUE even after a partial payment, so status alone cannot identify them. */
export function partlyPaidMonths(months:readonly DueMonth[],paid:Record<string,number>){
 return months.filter(month=>month.due>0&&(paid[monthKey(month.year,month.month)]||0)>0)
   .map(month=>({...month,paid:paid[monthKey(month.year,month.month)]}));
}
export function sortPartlyPaidFirst<T extends {partialMonths:readonly unknown[];total:number;student:{name:{bn:string}}}>(rows:T[]):T[]{
 return rows.sort((a,b)=>Number(b.partialMonths.length>0)-Number(a.partialMonths.length>0)||
   b.total-a.total||(a.student.name.bn||'').localeCompare(b.student.name.bn||''));
}
