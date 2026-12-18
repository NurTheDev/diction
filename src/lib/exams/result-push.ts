import 'server-only';
import mongoose from 'mongoose';
import {CenterActivityLog,CenterExam,CenterExamResult,CenterStudent} from '@/models/CenterRecords';
import {User} from '@/models/User';
import {parentUserIds} from '@/lib/attendance/notify';
import {claimPush,pushConfigured,pushToUsers} from '@/lib/push/send';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';

/** The publish activity id changes on a confirmed unpublish/correct/republish, but a retry of
 * the same publish has the same id. It is the durable idempotency key for each recipient/result. */
export async function resultPublicationId(examId:string):Promise<string|null>{
 const row=await CenterActivityLog.findOne({action:'exam.publish',target:examId}).sort({createdAt:-1,_id:-1}).select('_id').lean<{_id:mongoose.Types.ObjectId}|null>();
 return row?String(row._id):null;
}
/** Best effort, no SMS fallback. Rechecks that this exact publication is still current before
 * sending: an unpublish while the background task waits cannot announce a draft result. */
export async function notifyPublishedResults(examId:string,publication:string):Promise<{students:number;sent:number;failed:number}>{
 let students=0,sent=0,failed=0;
 if(!pushConfigured()||!mongoose.isValidObjectId(examId)||!mongoose.isValidObjectId(publication))return {students,sent,failed};
 try{
  const exam=await CenterExam.findOne({_id:examId,status:'published'}).select('name').lean<{name:{bn:string;en?:string}}|null>();
  if(!exam||await resultPublicationId(examId)!==publication)return {students,sent,failed};
  const ids=await CenterExamResult.distinct('student',{exam:examId});
  const rows=await CenterStudent.find({_id:{$in:ids},status:'active'})
    .select('name guardianPhone altPhone').limit(501).lean<{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};guardianPhone?:string;altPhone?:string}[]>();
  if(rows.length>500)throw Error('TOO_MANY_RESULTS');
  for(const row of rows){
   if(!await CenterExam.exists({_id:examId,status:'published'})||await resultPublicationId(examId)!==publication)break;
   const own=await User.find({role:'student',active:true,centerStudent:row._id}).select('_id').limit(5).lean<{_id:mongoose.Types.ObjectId}[]>();
   const parent=await parentUserIds(row);
   const people=[...new Set([...own.map(user=>String(user._id)),...parent])];
   if(people.length)students++;
   for(const person of people){
    if(!await claimPush(`result:${examId}:${publication}:${row._id}:${person}`,person,'result'))continue;
    const result=await pushToUsers([person],locale=>{
     const words=(locale==='en'?en:bn).push;
     const name=(locale==='en'&&row.name.en)||row.name.bn;
     const title=(locale==='en'&&exam.name.en)||exam.name.bn;
     const userIsStudent=own.some(user=>String(user._id)===person);
     return {title:words.resultTitle.replace('{exam}',title),body:words.resultBody.replace('{name}',name),
      url:`/${locale}/${userIsStudent?'dashboard':'parent'}/results`,tag:`result-${examId}-${row._id}`};
    });sent+=result.sent;failed+=result.failed;
   }
  }
 }catch(error){console.error('[push] result alert failed:',(error as Error).message);failed++}
 return {students,sent,failed};
}
