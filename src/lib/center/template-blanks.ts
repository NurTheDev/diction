/** Named blanks belong only to saved templates; arbitrary chips in free text remain invalid. */
import {SMS_VARIABLES} from './sms-templates';

const BUILT_IN=new Set<string>(SMS_VARIABLES);
const TOKEN=/\{([a-z][a-z0-9_]{0,29})\}/g;
export function allTemplateChips(body:string):string[]{
  return [...new Set([...body.matchAll(TOKEN)].map(match=>match[1]))];
}
export function namedTemplateBlanks(body:string):string[]{
  return allTemplateChips(body).filter(key=>!BUILT_IN.has(key));
}
/** Reject malformed braces instead of saving a template that can never be filled. */
export function validSavedTemplate(body:string):boolean{
  const withoutTokens=body.replace(TOKEN,'');
  return !/[{}]/.test(withoutTokens)&&namedTemplateBlanks(body).length<=8;
}
export function fillNamedBlanks(body:string,blanks:Record<string,string>):string{
  return body.replace(TOKEN,(match,key:string)=>
    !BUILT_IN.has(key)&&Object.hasOwn(blanks,key)?blanks[key].trim():match);
}
export function validatedBlankValues(input:unknown,keys:string[]):Record<string,string>|null{
  if(input===undefined)return {};
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const entries=Object.entries(input);
  if(entries.length>8||entries.some(([key,value])=>!keys.includes(key)||typeof value!=='string'||value.length>120))return null;
  return Object.fromEntries(entries.map(([key,value])=>[key,(value as string).trim()]));
}
