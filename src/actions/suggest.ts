'use server';

import type {PipelineStage} from 'mongoose';
import {requireAdmin,requireArchiver} from '@/lib/admin/guard';
import {connectDB} from '@/lib/db';
import {Lead} from '@/models/Lead';
import {CenterStudent} from '@/models/CenterRecords';
import {TeacherCandidate} from '@/models/TeacherCandidate';

type Kind='school'|'department'|'university'|'institute';

/** Names only, from live records. Never send a person, phone number or record ID to the client. */
export async function savedNames(kind:Kind):Promise<string[]>{
  if(kind==='school')await requireArchiver();
  else await requireAdmin();
  if(!['school','department','university','institute'].includes(kind))return [];
  await connectDB();
  const field=kind==='institute'?'currentInstitute':kind;
  const summarize=(source:string):PipelineStage[]=>[{$match:{deletedAt:null,[source]:{$type:'string',$ne:''}}},
    {$project:{name:{$trim:{input:`$${source}`}}}},{$match:{name:{$ne:''}}}];
  const pipeline:PipelineStage[]=[...summarize(field)];
  if(kind==='school')pipeline.push({$unionWith:{coll:CenterStudent.collection.name,
    pipeline:summarize('school') as never}});
  pipeline.push({$group:{_id:'$name',count:{$sum:1}}},
    {$sort:{count:-1,_id:1}},{$limit:500},{$project:{_id:0,name:'$_id'}});
  const model=kind==='school'?Lead:TeacherCandidate;
  const rows=await model.aggregate<{name:string}>(pipeline);
  return rows.map(row=>row.name);
}
