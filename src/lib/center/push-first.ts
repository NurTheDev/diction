import 'server-only';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {createHmac, timingSafeEqual, createHash} from 'node:crypto';
import {User} from '@/models/User';
import {PushSubscription} from '@/models/PushSubscription';
import {CenterMessageDelivery} from '@/models/CenterMessageDelivery';
import {normalizePhone} from './phone';
import {pushConfigured,pushToUsers,claimPush} from '@/lib/push/send';
import type {SmsPlan,SmsPlanItem} from './sms-send';

export type PushChoice={item:SmsPlanItem;userId:string;role:string};
export type DeliverySplit={push:PushChoice[];sms:SmsPlan;configured:boolean};

/** Only active, subscribed accounts qualify. Prefer the parent when a number is shared. */
export async function splitDelivery(plan:SmsPlan):Promise<DeliverySplit>{
  const phones=[...new Set(plan.items.map(item=>item.phone))];
  const variants=phones.flatMap(phone=>[phone,`88${phone}`,`+88${phone}`]);
  const users=phones.length?await User.find({active:true,phone:{$in:variants},role:{$in:['parent','student','teacher']}})
    .select('_id phone role').limit(3000).lean<{_id:unknown;phone:string;role:string}[]>():[];
  if(users.length>=3000)throw new Error('PUSH_AUDIENCE_TOO_LARGE');
  const subscribed=users.length?await PushSubscription.distinct('user',{user:{$in:users.map(user=>user._id)},active:true}):[];
  const active=new Set(subscribed.map(String));
  const preferred=new Map<string,{id:string;rank:number;role:string}>();
  for(const user of users){
    const id=String(user._id),phone=normalizePhone(user.phone);
    if(!phone||!active.has(id))continue;
    const rank=user.role==='parent'?0:user.role==='student'?1:2;
    const old=preferred.get(phone);
    if(!old||rank<old.rank||rank===old.rank&&id<old.id)preferred.set(phone,{id,rank,role:user.role});
  }
  const push:PushChoice[]=[],smsItems:SmsPlanItem[]=[];
  for(const item of plan.items){
    const match=preferred.get(item.phone);
    if(match)push.push({item,userId:match.id,role:match.role});
    else smsItems.push(item);
  }
  const segments=smsItems.reduce((sum,item)=>sum+item.segments,0);
  const cost=Math.round(smsItems.reduce((sum,item)=>sum+item.cost,0)*100)/100;
  return {push,sms:{...plan,items:smsItems,recipientCount:smsItems.length,segmentCount:segments,estimatedCost:cost,
    lowBalance:plan.balance.ok&&cost>plan.balance.balance},configured:pushConfigured()};
}

/** A short-lived server-signed approval binds the exact delivery channels, texts, phones and price. */
export function deliveryApproval(split:DeliverySplit,actor:string,requestId:string,expires:number):string{
  const secret=process.env.NEXTAUTH_SECRET;
  if(!secret)throw new Error('AUTH_UNCONFIGURED');
  const payload=JSON.stringify({actor,requestId,expires,configured:split.configured,
    push:split.push.map(({item,userId,role})=>[item.phone,item.message,userId,role]),
    sms:split.sms.items.map(item=>[item.phone,item.message,item.segments,item.cost]),
    cost:split.sms.estimatedCost,unit:split.sms.unitCost});
  return `${expires}.${createHmac('sha256',secret).update(payload).digest('hex')}`;
}
export function approvalValid(value:unknown,split:DeliverySplit,actor:string,requestId:string,now:Date):boolean{
  if(typeof value!=='string'||!/^[0-9]{13}\.[a-f0-9]{64}$/.test(value))return false;
  const expires=Number(value.slice(0,13));
  if(expires<now.getTime()||expires>now.getTime()+10*60_000)return false;
  const expected=deliveryApproval(split,actor,requestId,expires);
  return timingSafeEqual(Buffer.from(value),Buffer.from(expected));
}

/** An approved request cannot be repriced or redirected by a later re-preview. */
export async function pinDelivery(split:DeliverySplit,actor:string,requestId:string):Promise<boolean>{
  const fingerprint=deliveryApproval(split,actor,requestId,0);
  const old=await CenterMessageDelivery.findOne({requestId}).select('fingerprint').lean<{fingerprint:string}|null>();
  if(old)return old.fingerprint===fingerprint;
  try{
    await CenterMessageDelivery.create({requestId,fingerprint,actor,pushCount:split.push.length,
      smsCount:split.sms.recipientCount,estimatedCost:split.sms.estimatedCost});
    return true;
  }catch(error){
    if((error as {code?:number}).code!==11000)throw error;
    const winner=await CenterMessageDelivery.findOne({requestId}).select('fingerprint').lean<{fingerprint:string}|null>();
    return winner?.fingerprint===fingerprint;
  }
}

/** Claim before delivery. Failure is visible, never billed as SMS and never retried automatically. */
export async function deliverPushChoices(split:DeliverySplit,requestId:string):Promise<{sent:number;failed:number}>{
  let sent=0,failed=0;
  for(const {item,userId,role} of split.push){
    const digest=createHash('sha256').update(`${item.phone}\0${item.message}`).digest('hex').slice(0,32);
    if(!await claimPush(`manual:${requestId}:${digest}`,userId,'manual_message'))continue;
    const result=await pushToUsers([userId],locale=>({
      title:(locale==='en'?en:bn).push.manualTitle,
      body:(locale==='en'?en:bn).push.manualBody,
      url:`/${locale}/${role}`,
      tag:`manual-${requestId}-${digest}`,
    }));
    if(result.sent)sent++;
    else failed++;
  }
  return {sent,failed};
}
