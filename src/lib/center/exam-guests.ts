/** Exam-only participants live outside coaching enrollment; use their current exam-only admission consent and contact for SMS. */
import 'server-only';
import mongoose from 'mongoose';
import {CenterExamParticipant,CenterExamAdmission} from '@/models/CenterRecords';
import type {SmsCandidateStudent} from './sms-recipients';
export async function examGuestSmsCandidates(exam:string,classGroup:string):Promise<SmsCandidateStudent[]>{
  if(!mongoose.isValidObjectId(exam)||!mongoose.isValidObjectId(classGroup))return [];
  const rows=await CenterExamParticipant.find({exam,classGroup}).select('name guardianPhone smsOptOut admission').limit(1001)
    .lean<{_id:mongoose.Types.ObjectId;name:string;guardianPhone:string;smsOptOut?:boolean;admission?:mongoose.Types.ObjectId}[]>();
  if(rows.length>1000)throw Error('TOO_MANY_PARTICIPANTS');
  const admissions=await CenterExamAdmission.find({_id:{$in:rows.map(row=>row.admission).filter(Boolean)}}).select('guardianPhone smsOptOut').lean<{_id:mongoose.Types.ObjectId;guardianPhone:string;smsOptOut?:boolean}[]>();
  const byId=new Map(admissions.map(row=>[String(row._id),row]));
  return rows.map(row=>({id:String(row._id),nameBn:row.name,status:'active' as const,
    guardianPhone:row.admission?byId.get(String(row.admission))?.guardianPhone||'':row.guardianPhone,studentPhone:'',altPhone:'',smsOptOut:!!row.smsOptOut||!!(row.admission&&byId.get(String(row.admission))?.smsOptOut),values:{}}));
}
