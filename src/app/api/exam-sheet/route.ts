import {NextResponse} from 'next/server';
import {z} from 'zod';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {connectDB} from '@/lib/db';
import {dhakaDay} from '@/lib/admin/today';
import {addressOf,takeTry} from '@/lib/rate-limit';
import {siteOrigin} from '@/lib/seo/site-url';
import {askedMonth,checkExamSheet,examSheetSummary,startExamSheet} from '@/lib/exam-routine/sheet';
import {isStudentGroup} from '@/lib/exams/subject-groups';
import {keepDraft,sheetKnows} from '@/lib/routine/sheet';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

const MAX=2_000_000;
const schema=z.object({token:z.string().regex(/^[a-f0-9]{48}$/),action:z.enum(['start','check','send']),locale:z.enum(['bn','en']),month:z.string().max(40),grid:z.array(z.array(z.string().max(1300)).max(300)).max(2000)});
const answer=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

/**
 * The exam spreadsheet calls here with its own token, not with a login. It can read the exam routine and leave a
 * draft; only a signed-in person who may write the exam routine turns a draft into exams.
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
    if(!await sheetKnows(input.token,'exams')){
      const many=await takeTry(`routine-sheet-wrong:${addressOf(request.headers)}`)>20;
      return answer({error:'token'},many?429:401);
    }
    if(await takeTry('exam-sheet')>600)return answer({error:'busy'},429);
    if(input.action==='start'){
      const month=askedMonth(input.month,dhakaDay());
      return month?answer(await startExamSheet(month)):answer({error:'month'},422);
    }
    const check=await checkExamSheet(input.grid),words=input.locale==='en'?en:bn;
    if(input.action==='send')await keepDraft(input.grid,[],'exams');
    const word=(value='')=>isStudentGroup(value)?words.exams.groups[value]:value;
    return answer({...examSheetSummary(check),marks:check.marks.map(({row,col,kind,code,params})=>({row,col,kind,note:words.examRoutine.sheet.marks[code].replace(/\{(\w+)\}/g,(_,key:string)=>key==='group'?word(params[key]):params[key]||'')})),
      url:`${siteOrigin()}/${input.locale}/admin/students/exam-routine/sheet`});
  }catch(error){console.error('Exam sheet failed.',error);return answer({error:'unavailable'},503)}
}
