import 'server-only';
import mongoose from 'mongoose';
import {ParentCallback} from '@/models/ParentCallback';
import {User} from '@/models/User';
import {normalizePhone} from '@/lib/center/phone';
import {portalResultStudents} from '@/lib/exams/student-results';
import {dhakaDay} from '@/lib/admin/today';
import {nextFollowUpDay} from '@/lib/leads/vocab';

export type CallbackRow={id:string;name:string;phone:string;nextFollowUp:string;createdAt:string};
export async function pendingParentCallback(parent:string){return mongoose.isValidObjectId(parent)&&!!await ParentCallback.exists({parent,open:true})}
/** Never trust a phone, child id or day supplied by the browser. Concurrent taps share one open row. */
export async function requestCallback(parent:string,now=new Date()):Promise<'created'|'existing'|'unavailable'>{
  if(!mongoose.isValidObjectId(parent))return 'unavailable';
  const account=await User.findOne({_id:parent,role:'parent',active:true,mustChangePassword:{$ne:true}}).select('name phone').lean<{name:string;phone?:string}|null>();
  const phone=normalizePhone(account?.phone||'');
  if(!account||!phone||!(await portalResultStudents({id:parent,role:'parent'})).length)return 'unavailable';
  if(await ParentCallback.exists({parent,open:true}))return 'existing';
  await ParentCallback.init();
  try{await ParentCallback.create({parent,name:account.name,phone,nextFollowUp:dhakaDay(now),open:true});return 'created'}
  catch(e){if((e as {code?:number}).code===11000&&await ParentCallback.exists({parent,open:true}))return 'existing';throw e}
}
export async function parentCallbackQueue(now=new Date()):Promise<CallbackRow[]>{
  const rows=await ParentCallback.find({open:true,nextFollowUp:{$lte:dhakaDay(now)}}).sort({nextFollowUp:1,createdAt:1,_id:1}).limit(1001).lean();
  if(rows.length>1000)throw Error('TOO_MANY_PARENT_CALLBACKS');
  return rows.map(row=>({id:String(row._id),name:row.name,phone:row.phone,nextFollowUp:row.nextFollowUp,createdAt:row.createdAt.toISOString()}));
}
/** Stale and future requests cannot be completed from an old tab. Follow-up is a future Dhaka day. */
export async function handleParentCallback(id:string,actor:string,outcome:'done'|'again',day?:string,now=new Date()):Promise<boolean>{
  if(!mongoose.isValidObjectId(id)||!mongoose.isValidObjectId(actor))return false;
  const today=dhakaDay(now);
  const next=outcome==='again'?nextFollowUpDay('custom',now,day):null;
  if(outcome==='again'&&(!next||next<=today))return false;
  const updated=await ParentCallback.findOneAndUpdate({_id:id,open:true,nextFollowUp:{$lte:today}},{$set:outcome==='again'?{nextFollowUp:next}:{open:false,handledBy:actor,handledAt:now}},{runValidators:true}).select('_id');
  return !!updated;
}
