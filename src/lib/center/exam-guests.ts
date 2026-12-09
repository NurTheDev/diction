/** Exam-only participants live outside the admission/fee ledger. This is the SMS projection only. */
import 'server-only';
import mongoose from 'mongoose';
import {CenterExamParticipant} from '@/models/CenterRecords';
import type {SmsCandidateStudent} from './sms-recipients';
export async function examGuestSmsCandidates(exam:string,classGroup:string):Promise<SmsCandidateStudent[]>{
  if(!mongoose.isValidObjectId(exam)||!mongoose.isValidObjectId(classGroup))return [];
  const rows=await CenterExamParticipant.find({exam,classGroup}).select('name guardianPhone smsOptOut').limit(1001)
    .lean<{_id:mongoose.Types.ObjectId;name:string;guardianPhone:string;smsOptOut?:boolean}[]>();
  if(rows.length>1000)throw Error('TOO_MANY_PARTICIPANTS');
  return rows.map(row=>({id:String(row._id),nameBn:row.name,status:'active' as const,
    guardianPhone:row.guardianPhone,studentPhone:'',altPhone:'',smsOptOut:!!row.smsOptOut,values:{}}));
}
