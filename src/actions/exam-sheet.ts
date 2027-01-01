'use server';
import {revalidatePath} from 'next/cache';
import {getLocale,getTranslations} from 'next-intl/server';
import {examSheetScope} from '@/lib/exam-routine/data';
import {applyExamSheet} from '@/lib/exam-routine/sheet';
import {examSheetScript,type ExamSheetWords} from '@/lib/exam-routine/sheet-script';
import {checkRateLimit} from '@/lib/rate-limit';
import {dropDraft,linkSheet} from '@/lib/routine/sheet';
import {siteOrigin} from '@/lib/seo/site-url';

const refresh=(...paths:string[])=>{for(const locale of ['bn','en'])for(const path of ['/admin/students/exam-routine/sheet',...paths])revalidatePath(`/${locale}${path}`)};
async function actor(){const scope=await examSheetScope();if(!scope)throw Error('INVALID_SCOPE');return scope.userId}

/** A new script with a token of its own. The one before it stops working. */
export async function makeExamSheetScript():Promise<{script?:string;error?:true}>{
  try{
    const id=await actor();
    if(!await checkRateLimit(`exam-sheet-link:${id}`,10))return {error:true};
    const locale=await getLocale(),t=await getTranslations('examRoutine.sheet');
    return {script:examSheetScript({token:await linkSheet(id,'exams'),url:`${siteOrigin()}/api/exam-sheet`,locale,words:t.raw('script') as ExamSheetWords})};
  }catch{return {error:true}}
}
export async function applyExamSheetAction(sign:string):Promise<{status:'ok'|'none'|'errors'|'changed'|'error'}>{
  try{
    const id=await actor();
    // Each class is written on its own, so some may be there even when the rest was refused.
    try{return {status:(await applyExamSheet({sign:String(sign),actor:id})).status}}
    finally{refresh('/admin/students/exam-routine','/teacher/exam-routine','/dashboard','/dashboard/exam-routine','/parent/exam-routine','/teacher/exams','/admin/center-exams')}
  }catch(error){
    console.error('The exam sheet was not used.',error);
    return {status:error instanceof Error&&['STALE','RESULTS_LOCKED','DUPLICATE','UNAVAILABLE'].includes(error.message)?'changed':'error'};
  }
}
export async function dropExamSheetAction():Promise<{status:'ok'|'error'}>{
  try{await dropDraft(await actor(),'exams');refresh();return {status:'ok'}}
  catch{return {status:'error'}}
}
