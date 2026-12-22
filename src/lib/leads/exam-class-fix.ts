import 'server-only';
import {connectDB} from '@/lib/db';
import {audit} from '@/lib/admin/helpers';
import {dhakaCalendar} from '@/lib/center/month-status';
import {Lead} from '@/models/Lead';

/**
 * One-time correction. The old reader put exam batches one class too low before their exam year (SSC 2027
 * was class 9 in 2026, it is class 10). Returns the right class, or null when this visitor must not change.
 * Only a value that is exactly the old reader's answer is touched, so a class a person set by hand stays,
 * and a second run finds nothing.
 */
export function correctedExamClass(row:{classGroup?:number|null;exam?:string|null;examYear?:number|null;createdAt?:Date|null}):number|null{
  if(!row.classGroup||!row.examYear||!row.createdAt||(row.exam!=='ssc'&&row.exam!=='hsc'))return null;
  const ahead=row.examYear-dhakaCalendar(row.createdAt).year;
  const old=(row.exam==='ssc'?10:12)-ahead;
  return ahead>0&&row.classGroup===old?old+1:null;
}

type Row={_id:unknown;classGroup:number;exam:string;examYear:number;createdAt:Date;deletedAt?:Date|null};
export type ExamClassGroup={label:string;from:number;to:number;count:number};

/** Visitors in the Recycle Bin are included, so a restored one is right too. */
async function wrongRows():Promise<(Row&{to:number})[]>{
  await connectDB();
  const rows=await Lead.find({exam:{$in:['ssc','hsc']},examYear:{$ne:null},classGroup:{$ne:null}})
    .select('classGroup exam examYear createdAt deletedAt').setOptions({recycleAny:true} as never).lean<Row[]>();
  return rows.flatMap(row=>{const to=correctedExamClass(row);return to?[{...row,to}]:[]});
}

/** Counts only: "SSC 2027: 9 -> 10, 14 visitors". Writes nothing and returns no person. */
export async function previewExamClassFix():Promise<ExamClassGroup[]>{
  const groups=new Map<string,ExamClassGroup>();
  for(const row of await wrongRows()){
    const label=`${row.exam.toUpperCase()} ${row.examYear}`,key=`${label}:${row.classGroup}`;
    const group=groups.get(key)||{label,from:row.classGroup,to:row.to,count:0};
    group.count++;groups.set(key,group);
  }
  return [...groups.values()].sort((a,b)=>a.label.localeCompare(b.label)||a.from-b.from);
}

/** Changes classGroup and nothing else. The old value is in the filter, so an edit made meanwhile wins. */
export async function applyExamClassFix(actorId:string):Promise<number>{
  const rows=await wrongRows();
  if(!rows.length)return 0;
  const result=await Lead.bulkWrite(rows.map(row=>({updateOne:{
    filter:{_id:row._id,classGroup:row.classGroup,exam:row.exam,examYear:row.examYear,deletedAt:row.deletedAt??null},
    update:{$set:{classGroup:row.to}},timestamps:false}})) as never);
  await audit(actorId,'lead.examClassFix',String(result.modifiedCount));
  return result.modifiedCount;
}
