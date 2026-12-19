import 'server-only';
import {createHmac,timingSafeEqual,createHash} from 'node:crypto';
import mongoose from 'mongoose';
import {CenterSmsLog} from '@/models/CenterRecords';
import {estimateSms} from './sms-provider';
import {estimatedSmsCost,loadSmsSettings} from './sms-send';

export interface RetryQuote{count:number;segments:number;cost:number;approval:string}
async function snapshot(batchId:string){
  if(!mongoose.isValidObjectId(batchId))return null;
  const rows=await CenterSmsLog.find({batch:batchId,status:'failed'}).select('_id phone message').limit(20000).lean<{_id:unknown;phone:string;message:string}[]>();
  const messages=[...new Set(rows.map(row=>`${row.phone}\0${row.message}`))];
  const segments=messages.reduce((sum,key)=>sum+estimateSms(key.split('\0').slice(1).join('\0')).segments,0);
  const settings=await loadSmsSettings();
  return {count:messages.length,segments,cost:estimatedSmsCost(segments,settings.unitCost),
    digest:createHash('sha256').update(JSON.stringify(rows.map(row=>[String(row._id),row.phone,row.message]).sort((a,b)=>a[0].localeCompare(b[0])))).digest('hex'),unitCost:settings.unitCost};
}
function signature(batchId:string,actor:string,expires:number,data:NonNullable<Awaited<ReturnType<typeof snapshot>>>):string{
  const secret=process.env.NEXTAUTH_SECRET;
  if(!secret)throw Error('AUTH_UNCONFIGURED');
  return `${expires}.${createHmac('sha256',secret).update(JSON.stringify({batchId,actor,expires,...data})).digest('hex')}`;
}
export async function quoteFailedSms(batchId:string,actor:string,now=new Date()):Promise<RetryQuote|null>{
  const data=await snapshot(batchId);
  if(!data)return null;
  return {count:data.count,segments:data.segments,cost:data.cost,approval:signature(batchId,actor,now.getTime()+5*60_000,data)};
}
export async function approvedFailedSms(batchId:string,actor:string,value:unknown,now=new Date()):Promise<boolean>{
  if(typeof value!=='string'||!/^[0-9]{13}\.[a-f0-9]{64}$/.test(value))return false;
  const expires=Number(value.slice(0,13));
  if(expires<now.getTime()||expires>now.getTime()+10*60_000)return false;
  const data=await snapshot(batchId);
  if(!data)return false;
  const expected=signature(batchId,actor,expires,data);
  return timingSafeEqual(Buffer.from(value),Buffer.from(expected));
}
