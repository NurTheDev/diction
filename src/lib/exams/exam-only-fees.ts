/** Exam-program fees never enter coaching monthly dues. Amounts are integer taka. */
export type ExamOnlyPlan='one_time'|'monthly';
export type ExamOnlyAdmission={plan:ExamOnlyPlan;amount:number;startMonth:string;status:'active'|'closed';endMonth?:string};
export type ExamOnlyPayment={month:string;amount:number;status?:'valid'|'void'};
export type ExamOnlyFeeRow={month:string;charge:number;paid:number;due:number};
const monthIndex=(month:string):number=>{
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('INVALID_MONTH');
  return Number(month.slice(0,4))*12+Number(month.slice(5,7))-1;
};
const monthOf=(index:number):string=>`${Math.floor(index/12)}-${String(index%12+1).padStart(2,'0')}`;

/** Billed months through now; future prepayments stay recorded without creating future dues. */
export function examOnlyFees(admission:ExamOnlyAdmission,payments:ExamOnlyPayment[],currentMonth:string){
  const start=monthIndex(admission.startMonth),current=monthIndex(currentMonth);
  if(admission.plan!=='one_time'&&admission.plan!=='monthly')throw Error('INVALID_PLAN');
  if(!Number.isSafeInteger(admission.amount)||admission.amount<1||admission.amount>100000000||start>current+12)throw Error('INVALID_FEE');
  const end=admission.endMonth?monthIndex(admission.endMonth):current;
  if(admission.plan==='monthly'&&end-start>239)throw Error('FEE_RANGE_TOO_LARGE');
  const paidBy=new Map<string,number>();
  for(const payment of payments){
    if(payment.status==='void')continue;
    if(!Number.isSafeInteger(payment.amount)||payment.amount<1)throw Error('INVALID_PAYMENT');
    if(admission.plan==='one_time'&&payment.month||admission.plan==='monthly'&&!payment.month)throw Error('INVALID_PAYMENT_MONTH');
    if(payment.month)monthIndex(payment.month);
    paidBy.set(payment.month,(paidBy.get(payment.month)||0)+payment.amount);
  }
  const rows:ExamOnlyFeeRow[]=admission.plan==='one_time'
    ?[{month:'',charge:admission.amount,paid:paidBy.get('')||0,due:Math.max(0,admission.amount-(paidBy.get('')||0))}]
    :Array.from({length:Math.max(0,Math.min(current,end)-start+1)},(_,i)=>{
      const month=monthOf(start+i),paid=paidBy.get(month)||0;
      return {month,charge:admission.amount,paid,due:Math.max(0,admission.amount-paid)};
    });
  return {rows,charged:rows.reduce((n,row)=>n+row.charge,0),paid:[...paidBy.values()].reduce((n,value)=>n+value,0),due:rows.reduce((n,row)=>n+row.due,0)};
}
/** Prevent a stop date from silently turning an already-paid future month into an unbilled credit. */
export function examOnlyStopAllowed(admission:ExamOnlyAdmission,payments:ExamOnlyPayment[],stopMonth:string,currentMonth:string):boolean{
  if(admission.plan!=='monthly'||admission.status!=='active'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(stopMonth))return false;
  const stop=monthIndex(stopMonth);
  return stop>=monthIndex(admission.startMonth)&&stop<=monthIndex(currentMonth)+1
    &&!payments.some(payment=>payment.status!=='void'&&payment.month&&monthIndex(payment.month)>=stop);
}
export function examOnlyPaymentAllowed(admission:ExamOnlyAdmission,payments:ExamOnlyPayment[],month:string,amount:number,currentMonth:string):boolean{
  if(!Number.isSafeInteger(amount)||amount<1)return false;
  if(admission.plan==='one_time')return month===''&&examOnlyFees(admission,payments,currentMonth).rows[0].due>=amount;
  const start=monthIndex(admission.startMonth),target=monthIndex(month),current=monthIndex(currentMonth);
  if(target<start||target>current+12||admission.endMonth&&target>monthIndex(admission.endMonth))return false;
  const paid=payments.filter(row=>row.status!=='void'&&row.month===month).reduce((sum,row)=>sum+row.amount,0);
  return paid+amount<=admission.amount;
}
