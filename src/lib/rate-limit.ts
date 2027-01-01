import {headers} from 'next/headers';
import {createHmac} from 'node:crypto';
import {RateLimit} from '@/models/Intake';

const WINDOW=600000;
const keyOf=(scope:string,window:number)=>createHmac('sha256',process.env.NEXTAUTH_SECRET!).update(`${scope}:${window}`).digest('hex');
/** The visitor's address. Proxy headers must be set by a trusted platform. */
export const addressOf=(h:Pick<Headers,'get'>|undefined):string=>h?.get('x-real-ip')||h?.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown';

/** Count one try in the shared ten-minute window and return how many there are now. */
export async function takeTry(scope:string):Promise<number>{
  await RateLimit.init();
  const window=Math.floor(Date.now()/WINDOW),key=keyOf(scope,window);
  const expiresAt=new Date((window+1)*WINDOW+60000);
  try{return (await RateLimit.findOneAndUpdate({key},{$inc:{count:1},$setOnInsert:{expiresAt}},{upsert:true,new:true})).count}
  catch(error){
    if((error as {code?:number}).code!==11000)throw error;
    return (await RateLimit.findOneAndUpdate({key},{$inc:{count:1}},{new:true}))?.count??Infinity;
  }
}
/** Take one counted try back, never below zero. */
export async function giveTryBack(scope:string):Promise<void>{
  await RateLimit.updateOne({key:keyOf(scope,Math.floor(Date.now()/WINDOW)),count:{$gt:0}},{$inc:{count:-1}});
}
/** Shared MongoDB fixed window, per visitor address. */
export async function checkRateLimit(scope:string,maximum=8):Promise<boolean>{
  return await takeTry(`${scope}:${addressOf(await headers())}`)<=maximum;
}
