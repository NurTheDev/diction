import {monthKey,type DueMonth} from './dues';
import {DUE_CONTACT_OUTCOMES,type DueContactOutcome,type DueContact} from '@/models/CenterDueFollowUp';

/** A reminder is a promise about an existing unpaid month, never a new debt. */
export function applicableContact(months:readonly DueMonth[],latest:Pick<DueContact,'months'>|null|undefined):boolean{
  if(!latest||!months.length)return false;
  const stillOwed=new Set(months.map(month=>monthKey(month.year,month.month)));
  return latest.months.some(month=>stillOwed.has(month));
}
export function dueContactState(months:readonly DueMonth[],latest:Pick<DueContact,'months'|'nextDay'>|null|undefined,today:string):'new'|'scheduled'|'today'|'overdue'{
  if(!applicableContact(months,latest))return 'new';
  if(latest!.nextDay<today)return 'overdue';
  if(latest!.nextDay===today)return 'today';
  return 'scheduled';
}
export function validFollowUpDay(day:string,today:string):boolean{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<=today)return false;
  const parsed=new Date(`${day}T00:00:00Z`);
  const start=new Date(`${today}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===day&&
    parsed.getTime()-start.getTime()<=366*86400000;
}
export function validContactInput(outcome:string,day:string,note:string,today:string):outcome is DueContactOutcome{
  return (DUE_CONTACT_OUTCOMES as readonly string[]).includes(outcome)&&validFollowUpDay(day,today)&&note.length<=500&&
    (outcome!=='disputed'||note.length>=3);
}
