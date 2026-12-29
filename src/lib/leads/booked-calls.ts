import {Lead} from '@/models/Lead';

type Booked={_id:unknown;day:string;time:string;note:string;status:string;createdBy:unknown};
/**
 * Calls booked on the old Call schedule page (removed 2026-12-29) become ordinary follow-ups, so nobody waiting for a call is
 * lost. The earlier of the two days wins, the time and note go to the visitor's notes, and the booking stays on the record.
 */
export async function bookedCallsToFollowUps(now:Date=new Date()):Promise<number>{
  const leads=await Lead.find({'callAppointments.status':'scheduled'}).select('nextFollowUp callAppointments')
    .lean<{_id:unknown;nextFollowUp?:string|null;callAppointments:Booked[]}[]>();
  let moved=0;
  for(const lead of leads){
    const call=lead.callAppointments.find(row=>row.status==='scheduled')!;
    const due=lead.nextFollowUp&&lead.nextFollowUp<call.day?lead.nextFollowUp:call.day;
    const saved=await Lead.updateOne({_id:lead._id,nextFollowUp:lead.nextFollowUp??null,callAppointments:{$elemMatch:{_id:call._id,status:'scheduled'}}},{
      $set:{nextFollowUp:due,'callAppointments.$.status':'cancelled','callAppointments.$.completedAt':now},
      $push:{notes:{at:now,by:call.createdBy,text:[`${call.day} ${call.time}`,call.note].filter(Boolean).join(' · ')}},
    });
    moved+=saved.modifiedCount;
  }
  return moved;
}
