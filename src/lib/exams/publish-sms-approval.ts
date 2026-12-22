import {createHmac,timingSafeEqual} from 'node:crypto';

/** A publish-only envelope: a client cannot swap a class, exam or signed SMS plan. */
export interface PublishApproval{
  exam:string;actor:string;expires:number;classGroups:string[];
  classes:{classGroup:string;requestId:string;approval:string}[];
}
const ID=/^[a-f0-9]{24}$/i;
const UUID=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const APPROVAL=/^[0-9]{13}\.[a-f0-9]{64}$/;
function valid(value:PublishApproval):boolean{
  return !!value&&ID.test(value.exam)&&ID.test(value.actor)&&Number.isSafeInteger(value.expires)
    &&Array.isArray(value.classGroups)&&value.classGroups.length>0&&value.classGroups.length<=40
    &&value.classGroups.every(group=>ID.test(group))&&new Set(value.classGroups).size===value.classGroups.length
    &&Array.isArray(value.classes)&&value.classes.length>0&&value.classes.length<=value.classGroups.length
    &&value.classes.every(row=>ID.test(row.classGroup)&&UUID.test(row.requestId)&&APPROVAL.test(row.approval))
    &&new Set(value.classes.map(row=>row.classGroup)).size===value.classes.length
    &&value.classes.every(row=>value.classGroups.includes(row.classGroup));
}
export function signPublishApproval(value:PublishApproval,secret:string):string{
  if(!valid(value)||!secret)throw new Error('INVALID_APPROVAL');
  const data=Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${data}.${createHmac('sha256',secret).update(data).digest('hex')}`;
}
export function verifyPublishApproval(token:string,secret:string,exam:string,actor:string,classes:string[],now=Date.now()):PublishApproval|null{
  if(!secret||typeof token!=='string'||token.length>16_000||!/^[-_a-zA-Z0-9]+\.[a-f0-9]{64}$/.test(token))return null;
  const [data,signature]=token.split('.');
  const expected=createHmac('sha256',secret).update(data).digest('hex');
  if(!timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))return null;
  try{
    const value=JSON.parse(Buffer.from(data,'base64url').toString()) as PublishApproval;
    if(!valid(value)||value.exam!==exam||value.actor!==actor||value.expires<now||value.expires>now+5*60_000)return null;
    if(value.classGroups.length!==classes.length||value.classGroups.some((group,index)=>group!==classes[index]))return null;
    return value;
  }catch{return null}
}
