import 'server-only';
import {dhakaDay} from '@/lib/admin/today';
import {notifyNotice} from '@/lib/push/portal';
import {PortalNotice} from '@/models/PortalNotice';

/** The morning job: class notices whose day has come go out, each one once. A day the job missed goes out on the next run. */
export async function sendDueNotices({now=new Date(),deadline=Infinity}:{now?:Date;deadline?:number}={}){
  const due={published:false,sendOn:{$gt:'',$lte:dhakaDay(now)}};let sent=0;
  for(const {_id} of await PortalNotice.find(due).select('_id').sort({sendOn:1,_id:1}).limit(200).lean()){
    if(Date.now()>deadline)break;
    // The class reads notices newest first, so it is dated by the day it went out.
    const done=await PortalNotice.updateOne({...due,_id},{$set:{published:true,sendOn:'',createdAt:now,updatedAt:now}},{timestamps:false,overwriteImmutable:true});
    if(!done.modifiedCount)continue;
    sent++;await notifyNotice(String(_id));
  }
  return {sent};
}
