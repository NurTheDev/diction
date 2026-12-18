'use server';
import {revalidatePath} from 'next/cache';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {saveDueContact,saveDueFamilyContact} from '@/lib/center/due-follow-ups';
import {takeDueCallClaim,renewDueCallClaim,releaseDueCallClaim,claimHeldByOther} from '@/lib/center/due-call-claims';

export type DueContactActionState={status:'idle'|'ok'|'invalid'|'not_due'|'busy'|'error'};
function refreshDues(){for(const locale of ['bn','en']){
  revalidatePath(`/${locale}/admin/students/dues`);
  revalidatePath(`/${locale}/admin`);
}}
export async function recordDueContact(_:DueContactActionState,form:FormData):Promise<DueContactActionState>{
  // A read-only payments grant may see the worklist, but may not write private contact notes.
  const actor=await requireFeaturePermission('payments','write');
  try{
    const studentId=String(form.get('student')||'');
    if(await claimHeldByOther(studentId,actor.id))return {status:'busy'};
    const status=await saveDueContact({studentId,actorId:actor.id,
      outcome:String(form.get('outcome')||''),nextDay:String(form.get('nextDay')||''),
      note:String(form.get('note')||'')});
    if(status==='ok'){try{await releaseDueCallClaim(studentId,actor.id)}catch{/* Contact is saved; lease expires if cleanup fails. */}refreshDues()}
    return {status};
  }catch{return {status:'error'}}
}

/** Apply one conversation to explicitly checked students, never to all siblings by default. */
export async function recordDueFamilyContact(_:DueContactActionState,form:FormData):Promise<DueContactActionState>{
  const actor=await requireFeaturePermission('payments','write');
  try{
    const studentIds=form.getAll('students').map(String);
    if(studentIds.length&&await claimHeldByOther(studentIds[0],actor.id))return {status:'busy'};
    const status=await saveDueFamilyContact({studentIds,actorId:actor.id,
      outcome:String(form.get('outcome')||''),nextDay:String(form.get('nextDay')||''),
      note:String(form.get('note')||'')});
    if(status==='ok'){try{await releaseDueCallClaim(studentIds[0],actor.id)}catch{/* Saved contact remains valid. */}refreshDues()}
    return {status};
  }catch{return {status:'error'}}
}

/** Atomic, server-gated coordination for the displayed calling card. */
export async function claimDueCall(studentId:string){
  const actor=await requireFeaturePermission('payments','write');
  try{const status=await takeDueCallClaim(studentId,actor.id);if(status==='ok')refreshDues();return status}
  catch{return 'error' as const}
}
export async function renewDueCall(studentId:string){
  const actor=await requireFeaturePermission('payments','write');
  try{
    const result=await renewDueCallClaim(studentId,actor.id);
    if(result.status==='ok')refreshDues();
    return result;
  }catch{return {status:'error' as const}}
}
export async function releaseDueCall(studentId:string){
  const actor=await requireFeaturePermission('payments','write');
  try{const status=await releaseDueCallClaim(studentId,actor.id);if(status==='ok')refreshDues();return status}
  catch{return 'error' as const}
}
