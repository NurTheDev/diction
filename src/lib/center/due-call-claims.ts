import {createHmac} from 'node:crypto';
import mongoose from 'mongoose';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterDueCallClaim} from '@/models/CenterDueCallClaim';
import {User} from '@/models/User';
import {liveClassDues} from './dues-query';
import {normalizePhone} from './phone';
import {followUpsForDueRows} from './due-follow-ups';
import {dhakaDay} from '@/lib/admin/today';
import type {DueFollowUpFamily} from './due-follow-ups';

export const CALL_CLAIM_MINUTES=15;
export type DueCallClaimView={owner:string;name:string;expiresAt:string};
/** A keyed, short-lived coordination key; no raw phone number is stored. */
function digest(key:string){
  const secret=process.env.DUE_CLAIM_SECRET||process.env.NEXTAUTH_SECRET;
  if(!secret||secret.length<32)throw Error('CLAIM_SECRET_UNAVAILABLE');
  return createHmac('sha256',secret).update(`due-call:${key}`).digest('hex');
}
export function callFamilyKey(studentId:string,rawPhone:string):string{
  const phone=normalizePhone(rawPhone||'');
  return phone?`phone:${phone}`:`student:${studentId}`;
}
async function liveKey(studentId:string,now:Date):Promise<string|null>{
  if(!mongoose.isValidObjectId(studentId))return null;
  const student=await CenterStudent.findOne({_id:studentId,status:{$in:['active','on_hold']}})
    .select('classGroup guardianPhone').lean<{classGroup:mongoose.Types.ObjectId;guardianPhone:string}|null>();
  if(!student||!await CenterClassGroup.exists({_id:student.classGroup,active:true}))return null;
  const dues=await liveClassDues(String(student.classGroup),now);
  const row=dues.rows.find(item=>String(item.student._id)===studentId);
  if(!row)return null;
  const contacts=await followUpsForDueRows([row],dhakaDay(now));
  if(contacts.get(studentId)?.state==='scheduled')return null;
  // The correction worklist has no calling actions; a forged action cannot claim an uncallable number.
  const phone=normalizePhone(student.guardianPhone||'');
  return phone?`phone:${phone}`:null;
}
/** Only one active owner can claim a number; the unique index resolves concurrent first claims. */
export async function takeDueCallClaim(studentId:string,actorId:string,now=new Date()):Promise<'ok'|'busy'|'not_due'|'invalid'>{
  if(!mongoose.isValidObjectId(studentId)||!mongoose.isValidObjectId(actorId))return 'invalid';
  const familyKey=await liveKey(studentId,now);
  if(!familyKey)return 'not_due';
  const key=digest(familyKey),owner=new mongoose.Types.ObjectId(actorId);
  await CenterDueCallClaim.init();
  try{
    await CenterDueCallClaim.findOneAndUpdate({key,$or:[{owner},{expiresAt:{$lte:now}}]},
      {$set:{key,owner,startedAt:now,expiresAt:new Date(now.getTime()+CALL_CLAIM_MINUTES*60000)}},
      {upsert:true,new:true,runValidators:true});
    return 'ok';
  }catch(error){
    if((error as {code?:number}).code===11000)return 'busy';
    throw error;
  }
}
/** Renewal never creates or steals a lease: it only extends an unexpired claim
 * owned by this operator, with the current due student still on this card. */
export async function renewDueCallClaim(studentId:string,actorId:string,now=new Date()):Promise<
  {status:'ok';expiresAt:string}|{status:'not_owned'|'not_due'|'invalid'}>{
  if(!mongoose.isValidObjectId(studentId)||!mongoose.isValidObjectId(actorId))return {status:'invalid'};
  const familyKey=await liveKey(studentId,now);
  if(!familyKey)return {status:'not_due'};
  const expiresAt=new Date(now.getTime()+CALL_CLAIM_MINUTES*60000);
  const updated=await CenterDueCallClaim.findOneAndUpdate({
    key:digest(familyKey),owner:new mongoose.Types.ObjectId(actorId),expiresAt:{$gt:now},
  },{$set:{expiresAt}},{new:true,runValidators:true}).select('expiresAt').lean<{expiresAt:Date}|null>();
  return updated?{status:'ok',expiresAt:updated.expiresAt.toISOString()}:{status:'not_owned'};
}
/** A release or completed outcome may only clear the caller's own claim. */
export async function claimHeldByOther(studentId:string,actorId:string,now=new Date()):Promise<boolean>{
  const student=await CenterStudent.findById(studentId).select('guardianPhone').lean<{guardianPhone:string}|null>();
  if(!student)return false;
  return !!await CenterDueCallClaim.exists({key:digest(callFamilyKey(studentId,student.guardianPhone)),owner:{$ne:new mongoose.Types.ObjectId(actorId)},expiresAt:{$gt:now}});
}
export async function releaseDueCallClaim(studentId:string,actorId:string):Promise<'ok'|'not_owned'|'invalid'>{
  if(!mongoose.isValidObjectId(studentId)||!mongoose.isValidObjectId(actorId))return 'invalid';
  const student=await CenterStudent.findById(studentId).select('guardianPhone').lean<{guardianPhone:string}|null>();
  if(!student)return 'not_owned';
  const result=await CenterDueCallClaim.deleteOne({key:digest(callFamilyKey(studentId,student.guardianPhone)),owner:new mongoose.Types.ObjectId(actorId)});
  return result.deletedCount?'ok':'not_owned';
}
/** The same group keys are shared by Overview and the complete worklist. */
export async function claimsForFamilies(families:readonly DueFollowUpFamily[],now=new Date()):Promise<Map<string,DueCallClaimView>>{
  const result=new Map<string,DueCallClaimView>();
  if(!families.length)return result;
  const byDigest=new Map(families.map(family=>[digest(family.key),family.key]));
  const found=await CenterDueCallClaim.find({key:{$in:[...byDigest.keys()]},expiresAt:{$gt:now}})
    .select('key owner expiresAt').lean<{key:string;owner:mongoose.Types.ObjectId;expiresAt:Date}[]>();
  const users=await User.find({_id:{$in:found.map(row=>row.owner)}}).select('name').lean<{_id:mongoose.Types.ObjectId;name:string}[]>();
  const names=new Map(users.map(user=>[String(user._id),user.name]));
  for(const row of found){const family=byDigest.get(row.key);if(family)result.set(family,{
    owner:String(row.owner),name:names.get(String(row.owner))||'',expiresAt:row.expiresAt.toISOString(),
  })}
  return result;
}
