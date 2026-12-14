'use server';
import {revalidatePath} from 'next/cache';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {saveDueContact,saveDueFamilyContact} from '@/lib/center/due-follow-ups';

export type DueContactActionState={status:'idle'|'ok'|'invalid'|'not_due'|'error'};
function refreshDues(){for(const locale of ['bn','en']){
  revalidatePath(`/${locale}/admin/students/dues`);
  revalidatePath(`/${locale}/admin`);
}}
export async function recordDueContact(_:DueContactActionState,form:FormData):Promise<DueContactActionState>{
  // A read-only payments grant may see the worklist, but may not write private contact notes.
  const actor=await requireFeaturePermission('payments','write');
  try{
    const status=await saveDueContact({studentId:String(form.get('student')||''),actorId:actor.id,
      outcome:String(form.get('outcome')||''),nextDay:String(form.get('nextDay')||''),
      note:String(form.get('note')||'')});
    if(status==='ok')refreshDues();
    return {status};
  }catch{return {status:'error'}}
}

/** Apply one conversation to explicitly checked students, never to all siblings by default. */
export async function recordDueFamilyContact(_:DueContactActionState,form:FormData):Promise<DueContactActionState>{
  const actor=await requireFeaturePermission('payments','write');
  try{
    const status=await saveDueFamilyContact({studentIds:form.getAll('students').map(String),actorId:actor.id,
      outcome:String(form.get('outcome')||''),nextDay:String(form.get('nextDay')||''),
      note:String(form.get('note')||'')});
    if(status==='ok')refreshDues();
    return {status};
  }catch{return {status:'error'}}
}
