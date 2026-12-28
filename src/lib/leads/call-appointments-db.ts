import mongoose from 'mongoose';
import {Lead} from '@/models/Lead';
import {User} from '@/models/User';
import {CenterSettings} from '@/models/CenterRecords';
import {audit} from '@/lib/admin/helpers';
import {telHref} from './lead-phone';
import {LEAD_CLOSED_STATUSES} from './vocab';
import {checkCallAppointment} from './call-appointments';
import {visitorTeachers} from './visitor-teachers';

export type CallAppointmentError='INVALID_DAY'|'INVALID_TIME'|'PAST_TIME'|'BAD_LEAD'|'BAD_STAFF'|
  'CONTACT_BLOCKED'|'CLOSED'|'NO_PHONE'|'ALREADY_PENDING'|'NOT_PENDING'|'NOTE_TOO_LONG';
export type CallAppointmentResult={ok:true;id:string}|{ok:false;code:CallAppointmentError};

const staffRoles=['admin','superadmin','staff'];
export async function callStaffOptions():Promise<{id:string;name:string}[]>{
  const settings=await CenterSettings.findOne({}).select('disabledRoles').lean<{disabledRoles?:string[]}|null>();
  const disabled=settings?.disabledRoles||[];
  const [users,teachers]=await Promise.all([User.find({active:true,mustChangePassword:{$ne:true},role:{$in:staffRoles.filter(role=>!disabled.includes(role))}})
    .select('name').sort({name:1}).lean<{_id:unknown;name:string}[]>(),visitorTeachers()]);
  return [...users.map(row=>({id:String(row._id),name:row.name})),...teachers];
}

export async function scheduleCallAppointment(input:{leadId:unknown;staffId:unknown;day:unknown;time:unknown;note:unknown},
  actorId:string,now:Date=new Date()):Promise<CallAppointmentResult>{
  const checked=checkCallAppointment(input.day,input.time,now);
  if(!checked.ok)return checked;
  if(!mongoose.isValidObjectId(input.leadId))return {ok:false,code:'BAD_LEAD'};
  if(!mongoose.isValidObjectId(input.staffId))return {ok:false,code:'BAD_STAFF'};
  const note=String(input.note??'').trim();
  if(note.length>500)return {ok:false,code:'NOTE_TOO_LONG'};
  const staff=(await callStaffOptions()).some(row=>row.id===String(input.staffId));
  if(!staff)return {ok:false,code:'BAD_STAFF'};
  const lead=await Lead.findById(input.leadId).select('status doNotContact phones callAppointments.status')
    .lean<{status:string;doNotContact?:boolean;phones?:{normalized:string}[];callAppointments?:{status:string}[]}|null>();
  if(!lead)return {ok:false,code:'BAD_LEAD'};
  if(lead.doNotContact||lead.status==='do_not_contact')return {ok:false,code:'CONTACT_BLOCKED'};
  if((LEAD_CLOSED_STATUSES as readonly string[]).includes(lead.status))return {ok:false,code:'CLOSED'};
  if(!lead.phones?.[0]?.normalized)return {ok:false,code:'NO_PHONE'};
  if(lead.callAppointments?.some(row=>row.status==='scheduled'))return {ok:false,code:'ALREADY_PENDING'};
  const id=new mongoose.Types.ObjectId();
  const updated=await Lead.updateOne({
    _id:input.leadId,doNotContact:{$ne:true},status:{$nin:LEAD_CLOSED_STATUSES},
    'phones.0':{$exists:true},callAppointments:{$not:{$elemMatch:{status:'scheduled'}}},
  },{$push:{callAppointments:{_id:id,day:checked.day,time:checked.time,scheduledAt:checked.at,
    assignedTo:new mongoose.Types.ObjectId(String(input.staffId)),note,status:'scheduled',
    createdBy:new mongoose.Types.ObjectId(actorId),createdAt:now}}});
  if(updated.modifiedCount!==1)return {ok:false,code:'ALREADY_PENDING'};
  await audit(actorId,'lead.call.schedule',String(id));
  return {ok:true,id:String(id)};
}

export async function resolveCallAppointment(leadId:unknown,appointmentId:unknown,kind:'done'|'cancelled',actorId:string,
  now:Date=new Date(),/** Set for a teacher, who may finish only a call given to them. */assignedTo?:string):Promise<CallAppointmentResult>{
  if(!mongoose.isValidObjectId(leadId)||!mongoose.isValidObjectId(appointmentId)||
    (kind!=='done'&&kind!=='cancelled'))return {ok:false,code:'NOT_PENDING'};
  const updated=await Lead.updateOne({_id:leadId,callAppointments:{$elemMatch:{_id:appointmentId,status:'scheduled',...(assignedTo?{assignedTo:new mongoose.Types.ObjectId(assignedTo)}:{})}}},
    {$set:{'callAppointments.$.status':kind,'callAppointments.$.completedAt':now,
      'callAppointments.$.completedBy':new mongoose.Types.ObjectId(actorId)}});
  if(updated.modifiedCount!==1)return {ok:false,code:'NOT_PENDING'};
  await audit(actorId,kind==='done'?'lead.call.done':'lead.call.cancelled',String(appointmentId));
  return {ok:true,id:String(appointmentId)};
}

interface StoredCall{
  _id:unknown;day:string;time:string;scheduledAt:Date;assignedTo:unknown;note:string;status:string;
  createdAt:Date;completedAt?:Date|null;completedBy?:unknown;
}
interface StoredLead{_id:unknown;leadId:string;studentName:string;classLabel?:string;status:string;
  doNotContact?:boolean;phones?:{normalized:string}[];callAppointments:StoredCall}
export interface VisitorCallAppointmentView{
  id:string;leadId:string;visitorId:string;name:string;classLabel:string;staffName:string;
  day:string;time:string;scheduledAt:string;note:string;status:string;contactable:boolean;
  tel:string;phone:string;
}
export async function listCallAppointments(limit=100,page=1,assignedTo?:string):Promise<{rows:VisitorCallAppointmentView[];more:boolean}>{
  const skip=(Math.max(1,page)-1)*limit;
  const own=assignedTo?{'callAppointments.assignedTo':new mongoose.Types.ObjectId(assignedTo)}:{};
  const [leads,total]=await Promise.all([
    Lead.aggregate<StoredLead>([
      {$match:{'callAppointments.status':'scheduled',...own}},{$unwind:'$callAppointments'},
      {$match:{'callAppointments.status':'scheduled',...own}},{$sort:{'callAppointments.scheduledAt':1}},
      {$skip:skip},{$limit:limit},{$project:{leadId:1,studentName:1,classLabel:1,status:1,doNotContact:1,phones:1,callAppointments:1}},
    ]),
    Lead.countDocuments({'callAppointments.status':'scheduled'}),
  ]);
  const ids=[...new Set(leads.map(row=>String(row.callAppointments.assignedTo)))];
  const names=await User.find({_id:{$in:ids}}).select('name').lean<{_id:unknown;name:string}[]>();
  const byId=new Map(names.map(row=>[String(row._id),row.name]));
  return {rows:leads.map(row=>{
    const call=row.callAppointments,phone=row.phones?.[0]?.normalized||'';
    const contactable=!row.doNotContact&&!(LEAD_CLOSED_STATUSES as readonly string[]).includes(row.status)&&!!phone;
    return {id:String(call._id),leadId:String(row._id),visitorId:row.leadId,name:row.studentName,
      classLabel:row.classLabel||'',staffName:byId.get(String(call.assignedTo))||'',
      day:call.day,time:call.time,scheduledAt:new Date(call.scheduledAt).toISOString(),note:call.note||'',
      status:call.status,contactable,tel:contactable?telHref(phone):'',phone:contactable?phone:''};
  }),more:total>skip+leads.length};
}

export async function recentCallAppointments(limit=30):Promise<{
  id:string;leadId:string;name:string;day:string;time:string;status:string;staffName:string;completedBy:string;
}[]>{
  const leads=await Lead.aggregate<StoredLead>([
    {$match:{'callAppointments.status':{$in:['done','cancelled']}}},{$unwind:'$callAppointments'},
    {$match:{'callAppointments.status':{$in:['done','cancelled']}}},
    {$sort:{'callAppointments.completedAt':-1}},{$limit:limit},
    {$project:{studentName:1,callAppointments:1}},
  ]);
  const ids=[...new Set(leads.flatMap(row=>[String(row.callAppointments.assignedTo),String(row.callAppointments.completedBy||'')]))]
    .filter(id=>mongoose.isValidObjectId(id));
  const names=await User.find({_id:{$in:ids}}).select('name').lean<{_id:unknown;name:string}[]>();
  const byId=new Map(names.map(row=>[String(row._id),row.name]));
  return leads.map(row=>({id:String(row.callAppointments._id),leadId:String(row._id),name:row.studentName,
    day:row.callAppointments.day,time:row.callAppointments.time,status:row.callAppointments.status,
    staffName:byId.get(String(row.callAppointments.assignedTo))||'',
    completedBy:byId.get(String(row.callAppointments.completedBy))||'',
  }));
}

export async function selectedCallVisitor(leadId:unknown):Promise<{
  id:string;name:string;visitorId:string;phone:string;contactable:boolean;pending:boolean;
}|null>{
  if(!mongoose.isValidObjectId(leadId))return null;
  const lead=await Lead.findById(leadId).select('studentName leadId status doNotContact phones callAppointments.status')
    .lean<{_id:unknown;studentName:string;leadId:string;status:string;doNotContact?:boolean;
      phones?:{normalized:string}[];callAppointments?:{status:string}[]}|null>();
  if(!lead)return null;
  return {id:String(lead._id),name:lead.studentName,visitorId:lead.leadId,phone:lead.phones?.[0]?.normalized||'',
    contactable:!lead.doNotContact&&!(LEAD_CLOSED_STATUSES as readonly string[]).includes(lead.status)&&!!lead.phones?.[0]?.normalized,
    pending:!!lead.callAppointments?.some(row=>row.status==='scheduled')};
}
