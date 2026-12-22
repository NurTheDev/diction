'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { notifyAbsences } from '@/lib/attendance/notify';
import { covers, progressScope } from '@/lib/progress/data';
import { saveRoll } from '@/lib/attendance/data';
import {markTrial} from '@/lib/leads/trial-roll';
import {markAbsentCall} from '@/lib/attendance/absent-calls';
import {requireTeacherFeature} from '@/lib/portal/teacher-record-access';
import {requireArchiver} from '@/lib/admin/guard';

export type CallState={status:'idle'|'ok'|'error';code?:'UNAUTHORIZED'|'CONFLICT'|'FAILED';at?:number};
export type RollState = { status: 'idle' | 'ok' | 'error'; code?: string; revision?: number; marked?: number; at?: number };

/** Who may take a roll: the office (all classes) and a teacher (only the classes they teach). */
const ROLL_ROLES = ['superadmin', 'admin', 'staff', 'teacher'];

/** Form fields: `classId`, `day`, `revision`, `section` (admin|teacher) and one `mark:<studentId>` per student. */
export async function saveRollAction(_: RollState, form: FormData): Promise<RollState> {
  try {
    const scope = await progressScope();
    const section = String(form.get('section') || '');
    if (!scope || !ROLL_ROLES.includes(scope.role) || (scope.role === 'teacher') !== (section === 'teacher'))
      return { status: 'error', code: 'UNAUTHORIZED' };
    const classId = String(form.get('classId') || ''), day = String(form.get('day') || '');
    if (!covers(scope, classId)) return { status: 'error', code: 'UNAUTHORIZED' };
    const revision = Number(form.get('revision'));
    const marks = [...form.entries()].filter(([key]) => key.startsWith('mark:'))
      .map(([key, value]) => ({ student: key.slice(5), status: String(value) }));
    const result = await saveRoll({ actorId: scope.userId, role: scope.role, classId, day,
      revision: Number.isInteger(revision) ? revision : -1, marks });
    if (!result.ok) return { status: 'error', code: result.code };
    // Parents hear about a new absence after the reply is sent, so a slow push never slows the roll call.
    if (result.alertAbsent.length) after(() => notifyAbsences(result.alertAbsent, classId));
    for (const locale of ['bn', 'en'])
      revalidatePath(`/${locale}/${section === 'teacher' ? 'teacher' : 'admin/students'}/attendance`);
    return { status: 'ok', revision: result.revision, marked: result.marked, at: Date.now() };
  } catch {
    return { status: 'error', code: 'FAILED' };
  }
}

/** One tap on a trial student: `trialId`, `classId`, `day`, `section` and `present` (yes|no). Every check is in `markTrial`. */
export async function saveTrialMark(_:RollState,form:FormData):Promise<RollState>{
  try{
    const value=(key:string)=>String(form.get(key)||''),section=value('section'),present=value('present');
    if(present!=='yes'&&present!=='no')return {status:'error',code:'FAILED'};
    const result=await markTrial(await progressScope(),{section,trialId:value('trialId'),classId:value('classId'),day:value('day'),present:present==='yes'});
    if(!result.ok)return {status:'error',code:result.code};
    for(const locale of ['bn','en']){
      revalidatePath(`/${locale}/${section==='teacher'?'teacher':'admin/students'}/attendance`);
      revalidatePath(`/${locale}/admin/leads/${result.lead}/trial`);revalidatePath(`/${locale}/admin/leads`);
    }
    return {status:'ok',at:Date.now()};
  }catch{return {status:'error',code:'FAILED'}}
}

/** Record one call outcome against a saved, currently absent mark. No parent notification is sent. */
export async function saveAbsentCall(_:CallState,form:FormData):Promise<CallState>{
  try{
    const scope=await progressScope(),section=String(form.get('section')||'');
    if(!scope||!ROLL_ROLES.includes(scope.role)||(scope.role==='teacher')!==(section==='teacher'))return {status:'error',code:'UNAUTHORIZED'};
    if(scope.role==='teacher'){
      const {groups}=await requireTeacherFeature('students');
      if(!groups.includes(String(form.get('classId')||'')))return {status:'error',code:'UNAUTHORIZED'};
    }else await requireArchiver();
    const classId=String(form.get('classId')||''),studentId=String(form.get('studentId')||''),day=String(form.get('day')||'');
    if(!covers(scope,classId))return {status:'error',code:'UNAUTHORIZED'};
    const outcome=String(form.get('outcome')||'');
    if(!await markAbsentCall(classId,studentId,day,outcome,scope.userId))return {status:'error',code:'CONFLICT'};
    for(const locale of ['bn','en'])revalidatePath(`/${locale}/${section==='teacher'?'teacher':'admin/students'}/attendance`);
    return {status:'ok',at:Date.now()};
  }catch{return {status:'error',code:'FAILED'}}
}
