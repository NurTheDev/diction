import type {PaymentRow} from './collections';

export type DayReceipt={id:string;receiptNo:string;studentName:string;studentId:string;classLabel:string;
  operatorName:string;months:string[];extras:{type:string;otherLabel:string}[];amount:number};
/** A receipt may contain several lines. Never merge two students sharing a number, nor two distinct
 * receipt groups on one student's day; legacy imports use their number within their import batch. */
export function daySheetReceipts(rows:PaymentRow[]):{receipts:DayReceipt[];total:number}{
  const receipts=new Map<string,DayReceipt>();
  for(const row of rows){
    if(!Number.isSafeInteger(row.amount)||row.amount<0)throw Error('DAY_SHEET_INVALID_AMOUNT');
    // Missing receipt numbers cannot prove two lines belong to one receipt: keep each distinct.
    const key=row.receiptNo
      ?JSON.stringify([row.paidOn,row.receiptNo,row.studentKey||row.studentId||row.id,row.operatorId,row.groupId||row.id])
      :row.id;
    let receipt=receipts.get(key);
    if(!receipt){receipt={id:row.id,receiptNo:row.receiptNo,studentName:row.studentName,studentId:row.studentId,
      classLabel:row.classLabel,operatorName:row.operatorName,months:[],extras:[],amount:0};receipts.set(key,receipt)}
    if(row.monthKey&&!receipt.months.includes(row.monthKey))receipt.months.push(row.monthKey);
    if(!row.monthKey||row.type==='exam_only')receipt.extras.push({type:row.type,otherLabel:row.otherLabel});
    receipt.amount+=row.amount;
    if(!Number.isSafeInteger(receipt.amount))throw Error('DAY_SHEET_INVALID_AMOUNT');
  }
  const list=[...receipts.values()],total=list.reduce((n,r)=>n+r.amount,0);
  if(!Number.isSafeInteger(total))throw Error('DAY_SHEET_INVALID_AMOUNT');
  return {receipts:list,total};
}
