import 'server-only';
import mongoose from 'mongoose';
import {acquireCenterLocks} from '@/lib/center/import-locks';
import {dhakaCalendar} from '@/lib/center/month-status';
import {CenterActivityLog,CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterSessionMove} from '@/models/CenterSessionMove';
import {classNeedsOf,type ClassNeeds,type NeedClass} from './class-needs-rules';
import {settleNewYearFees} from './new-year';
import {newYearAsk} from './new-year-choices';
import {sessionUndoMs} from './new-year-rules';

/** What the classes still need from a person: a fee, a decision, or a look at what the site moved. */
export async function classNeeds(now:Date=new Date()):Promise<ClassNeeds>{
  const {year}=dhakaCalendar(now);
  const [groups,rolls,moves,ask]=await Promise.all([
    CenterClassGroup.find({active:true,academicYear:{$gte:year-1,$lte:year+1}}).select('name level academicYear monthlyFee feeFree').sort({order:1,_id:1})
      .lean<{_id:unknown;name:NeedClass['name'];level?:string;academicYear:number;monthlyFee?:number;feeFree?:boolean}[]>(),
    CenterStudent.aggregate<{_id:unknown;count:number}>([{$match:{status:{$in:['active','on_hold']}}},{$group:{_id:'$classGroup',count:{$sum:1}}}]),
    CenterSessionMove.aggregate<{count:number}>([{$match:{auto:true,status:'applied',createdAt:{$gt:new Date(now.getTime()-sessionUndoMs(true))}}},
      {$group:{_id:null,count:{$sum:{$size:'$rows'}}}}]),
    newYearAsk('bn',now),
  ]);
  const count=new Map(rolls.map(row=>[String(row._id),row.count]));
  const needs=classNeedsOf(groups.map(group=>({id:String(group._id),name:group.name,level:group.level,year:group.academicYear,
    fee:Number(group.monthlyFee)||0,free:group.feeFree===true,students:count.get(String(group._id))||0})),dhakaCalendar(now));
  // Asked about by its own line, so not counted twice.
  return {...needs,behind:{...needs.behind,count:Math.max(0,needs.behind.count-(ask&&ask.year===year?ask.openBelow:0))},deciding:ask?.open||0,moved:moves[0]?.count||0};
}

/** Write the fee of classes that have none yet. A class that got a fee meanwhile keeps it. Returns how many were written. */
export async function saveMissingFees(fees:{id:string;fee:number}[],actorId:string,now:Date=new Date()):Promise<number>{
  const session=await mongoose.startSession();
  let saved=0;
  try{
    await session.withTransaction(async()=>{
      saved=0;
      await acquireCenterLocks(fees.map(row=>`class:${row.id.toLowerCase()}`),session);
      for(const {id,fee} of fees){
        const written=await CenterClassGroup.updateOne({_id:id,active:true,feeFree:{$ne:true},monthlyFee:{$in:[0,null]}},{$set:{monthlyFee:fee}},{session});
        if(!written.modifiedCount)continue;
        saved++;
        await CenterActivityLog.create([{actor:actorId,action:'class.update',target:id,after:{monthlyFee:fee,feeFree:false}}],{session});
      }
    });
  }finally{await session.endSession()}
  // Students who came up at New Year wait for this fee; the daily job tries again if this fails.
  await settleNewYearFees(now).catch(error=>console.error('[classes] new year fees',error));
  return saved;
}
