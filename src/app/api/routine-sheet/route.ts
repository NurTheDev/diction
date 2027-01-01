import {NextResponse} from 'next/server';
import {z} from 'zod';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {connectDB} from '@/lib/db';
import {addressOf,takeTry} from '@/lib/rate-limit';
import {siteOrigin} from '@/lib/seo/site-url';
import {checkSheet,keepDraft,namesGridOf,sheetKnows,sheetSummary,startSheet} from '@/lib/routine/sheet';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

const MAX=2_000_000;
const grid=(rows:number,cols:number)=>z.array(z.array(z.string().max(400)).max(cols)).max(rows);
const schema=z.object({token:z.string().regex(/^[a-f0-9]{48}$/),action:z.enum(['start','check','send']),locale:z.enum(['bn','en']),grid:grid(2000,300),names:grid(2000,60)});
const answer=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

/**
 * The routine spreadsheet calls here with its own token, not with a login. It can read the routine and leave a
 * draft; only a signed-in person with the schedule permission turns a draft into the routine.
 */
export async function POST(request:Request){
  try{
    if(Number(request.headers.get('content-length')||0)>MAX)return answer({error:'large'},413);
    const body=await request.text();
    if(body.length>MAX)return answer({error:'large'},413);
    let raw:unknown;
    try{raw=JSON.parse(body)}catch{return answer({error:'invalid'},400)}
    const parsed=schema.safeParse(raw);
    if(!parsed.success)return answer({error:'invalid'},400);
    const input=parsed.data;
    await connectDB();
    // Google sends every spreadsheet from shared addresses, so only wrong tokens are counted by address.
    if(!await sheetKnows(input.token)){
      const many=await takeTry(`routine-sheet-wrong:${addressOf(request.headers)}`)>20;
      return answer({error:'token'},many?429:401);
    }
    if(await takeTry('routine-sheet')>600)return answer({error:'busy'},429);
    if(input.action==='start')return answer(await startSheet(input.names));
    const check=await checkSheet(input.grid,input.names),words=(input.locale==='en'?en:bn).routine.sheet.marks;
    if(input.action==='send')await keepDraft(input.grid,input.names);
    return answer({...sheetSummary(check),names:namesGridOf(check.names),marks:check.marks.map(({row,col,kind,code,params})=>({row,col,kind,note:words[code].replace(/\{(\w+)\}/g,(_,key:string)=>params[key]||'')})),
      url:`${siteOrigin()}/${input.locale}/admin/routine/sheet`});
  }catch(error){console.error('Routine sheet failed.',error);return answer({error:'unavailable'},503)}
}
