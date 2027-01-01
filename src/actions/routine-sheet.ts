'use server';
import {revalidatePath} from 'next/cache';
import {getLocale,getTranslations} from 'next-intl/server';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {checkRateLimit} from '@/lib/rate-limit';
import {dropDraft,linkSheet,applySheet} from '@/lib/routine/sheet';
import {sheetScript,type SheetWords} from '@/lib/routine/sheet-script';
import {siteOrigin} from '@/lib/seo/site-url';

const refresh=()=>{for(const locale of ['bn','en'])revalidatePath(`/${locale}/admin/routine/sheet`)};

/** A new script with a token of its own. The one before it stops working. */
export async function makeSheetScript():Promise<{script?:string;error?:true}>{
  try{
    const admin=await requireFeaturePermission('schedule');
    if(!await checkRateLimit(`routine-sheet-link:${admin.id}`,10))return {error:true};
    const locale=await getLocale(),t=await getTranslations('routine.sheet');
    const script=sheetScript({token:await linkSheet(admin.id),url:`${siteOrigin()}/api/routine-sheet`,locale,words:t.raw('script') as SheetWords});
    return {script};
  }catch{return {error:true}}
}
export async function applySheetAction(sign:string):Promise<{status:'ok'|'none'|'errors'|'changed'|'error';days?:number}>{
  try{
    const admin=await requireFeaturePermission('schedule');
    const answer=await applySheet({sign:String(sign),actor:admin.id});
    refresh();
    return answer;
  }catch(error){console.error('The routine sheet was not used.',error);return {status:'error'}}
}
export async function dropSheetAction():Promise<{status:'ok'|'error'}>{
  try{const admin=await requireFeaturePermission('schedule');await dropDraft(admin.id);refresh();return {status:'ok'}}
  catch{return {status:'error'}}
}
