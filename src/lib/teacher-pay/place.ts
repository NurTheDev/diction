/** Is this phone at the centre? The wall code is always the same, so the phone's internet and place must say it too. */
import {createHmac,timingSafeEqual} from 'node:crypto';
import type {ITeacherPaySettings,Scan} from '@/models/TeacherPay';

/** IPv4 must be the same address; with IPv6 every phone has its own, so the router's half is compared. */
export function networkOf(ip:string):string{
  const plain=ip.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/,'');
  if(!plain.includes(':'))return /^\d{1,3}(\.\d{1,3}){3}$/.test(plain)?plain:'';
  const [head,tail='']=plain.split('::'),left=head.split(':').filter(Boolean),right=tail.split(':').filter(Boolean);
  const all=plain.includes('::')?[...left,...Array<string>(Math.max(0,8-left.length-right.length)).fill('0'),...right]:left;
  return all.slice(0,4).map(part=>part.replace(/^0+(?=.)/,'')).join(':');
}
export interface Spot{lat:number;lng:number;accuracy?:number}
export function metresBetween(a:Spot,b:Spot):number{
  const rad=Math.PI/180,dLat=(b.lat-a.lat)*rad,dLng=(b.lng-a.lng)*rad;
  const h=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLng/2)**2;
  return Math.round(2*6371000*Math.asin(Math.min(1,Math.sqrt(h))));
}
/** Inside a building a phone can be off by this much and still say so honestly. */
const ROOM_ERROR=100;
type Check=Pick<ITeacherPaySettings,'checkWifi'|'checkPlace'|'place'|'metres'|'devices'>;
/** The centre's computer says its address every five minutes. Quiet for longer, the address may be an old one. */
export const QUIET_MINUTES=20;
/**
 * A check that is switched off is not asked (null). One that is on but not set up yet does not match. While the
 * centre's computer is quiet the internet is not asked either, and the place alone must match: a new address from
 * the internet company never stops a teacher who is standing in the building.
 */
export function checkScan(settings:Check,via:'wall'|'screen',ip:string,spot:Spot|null,now=new Date()):Scan{
  // The code on the screen is new every half minute, so whoever has it stood in front of it.
  if(via==='screen')return {via,ok:true,wifi:null,metres:null};
  const network=networkOf(ip),metres=settings.checkPlace&&settings.place&&spot?metresBetween(settings.place,spot):null;
  const near=settings.checkPlace?metres!==null&&metres<=settings.metres+Math.min(ROOM_ERROR,Math.max(0,spot?.accuracy||0)):null;
  const awake=settings.devices.some(device=>now.getTime()-device.seenAt.getTime()<QUIET_MINUTES*60000);
  const match=!!network&&settings.devices.some(device=>networkOf(device.ip)===network);
  const wifi=!settings.checkWifi||near&&settings.devices.length&&!awake&&!match?null:match;
  return {via,ok:wifi!==false&&near!==false,wifi,metres};
}

const sign=(text:string)=>createHmac('sha256',process.env.NEXTAUTH_SECRET!).update(text).digest('hex').slice(0,24);
const same=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export const SCREEN_SECONDS=30;
const step=(now:number)=>Math.floor(now/1000/SCREEN_SECONDS);
/** The code the office screen shows now. It starts with `s`, a wall code never does. */
export const screenCode=(now=Date.now()):string=>`s${sign(`class-screen:${step(now)}`).slice(0,11)}`;
/** Which code a phone opened, or null. A screen code lives a minute more, for a slow phone. */
export function readCode(code:string,settings:Pick<ITeacherPaySettings,'wallCode'|'screenOn'>,now=Date.now()):'wall'|'screen'|null{
  if(settings.wallCode&&same(code,settings.wallCode))return 'wall';
  if(settings.screenOn&&[0,1,2].some(back=>same(code,screenCode(now-back*SCREEN_SECONDS*1000))))return 'screen';
  return null;
}
/** What the opened page carries to its button: who scanned which code, for ten minutes. */
export function makePass(user:string,via:'wall'|'screen',now=Date.now()):string{
  const until=now+600000;
  return `${via}.${until}.${sign(`class-pass:${user}:${via}:${until}`)}`;
}
export function readPass(pass:string,user:string,now=Date.now()):'wall'|'screen'|null{
  const [via,until,mark]=pass.split('.');
  if(via!=='wall'&&via!=='screen'||!mark||!(Number(until)>now))return null;
  return same(mark,sign(`class-pass:${user}:${via}:${until}`))?via:null;
}
