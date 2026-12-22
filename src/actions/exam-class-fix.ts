'use server';
import {revalidatePath} from 'next/cache';
import {getAdmin} from '@/lib/admin/guard';
import {applyExamClassFix} from '@/lib/leads/exam-class-fix';

export type ExamClassFixState={status:'idle'|'ok'|'error';count?:number};

/** The owner's one-time correction of old SSC/HSC visitors. Nothing else calls it. */
export async function fixExamClasses(_:ExamClassFixState,form:FormData):Promise<ExamClassFixState>{
  try{
    const admin=await getAdmin();
    if(!admin||admin.role!=='superadmin'||form.get('backedUp')!=='yes')return {status:'error'};
    const count=await applyExamClassFix(admin.id);
    for(const locale of ['bn','en'])for(const path of ['leads','backup'])revalidatePath(`/${locale}/admin/${path}`);
    return {status:'ok',count};
  }catch{return {status:'error'}}
}
