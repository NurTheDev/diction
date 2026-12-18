import type {MonthlyMatrix} from './collections';
import {profitSummary,type ExpenseRow} from './profit';
import {monthEndFamilies,type MonthEndRow} from '@/lib/center/month-end-snapshot';
import {dhakaCalendar} from '@/lib/center/month-status';

export function previousCompletedMonth(now=new Date()){
 const {year,month}=dhakaCalendar(now);
 return month===1?{year:year-1,month:12}:{year,month:month-1};
}
/** Do not allow a current/future selection to look like a completed month. */
export function completedMonth(year:number,month:number,now=new Date()){
 const previous=previousCompletedMonth(now);
 return Number.isInteger(year)&&year>=1900&&year<=2200&&Number.isInteger(month)&&month>=1&&month<=12&&
  (year<previous.year||(year===previous.year&&month<=previous.month));
}
export function ownerMonthEndSummary(matrix:MonthlyMatrix,expenses:ExpenseRow[],
 snapshot:{total:number;rows:MonthEndRow[]}|null,year:number,month:number){
 const money=profitSummary(matrix.grand,expenses,year,month);
 const monthlyCash=matrix.typeTotals.find(row=>row.type==='monthly')?.total||0;
 if(!Number.isSafeInteger(monthlyCash)||monthlyCash<0||monthlyCash>money.income)throw Error('MONTHLY_CASH_UNSAFE');
 const families=snapshot?monthEndFamilies(snapshot.rows):[];
 if(snapshot&&families.reduce((sum,f)=>sum+f.total,0)!==snapshot.total)throw Error('MONTH_END_TOTAL_MISMATCH');
 return {money,monthlyCash,stillOwed:snapshot?.total??null,families:families.slice(0,10)};
}
