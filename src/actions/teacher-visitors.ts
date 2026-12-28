'use server';
/** A teacher's visitor calls. Every write rechecks the live permission; the rules stay in lib/leads. */
import {revalidatePath} from 'next/cache';
import {requireTeacherVisitors} from '@/lib/portal/teacher-visitor-access';
import {addLeadNote,recordVisitorCall} from '@/lib/leads/leads';
import {resolveCallAppointment} from '@/lib/leads/call-appointments-db';

export type TeacherVisitorState={status:'idle'|'ok'|'invalid'|'gone'|'denied'};
const text=(form:FormData,key:string)=>String(form.get(key)??'').trim();
const refresh=()=>{for(const lang of ['bn','en'])for(const page of ['teacher','teacher/visitors','admin/leads'])revalidatePath(`/${lang}/${page}`)};
const answer=(result:{ok:true}|{ok:false;code:string}):TeacherVisitorState=>{
  if(result.ok)refresh();
  return {status:result.ok?'ok':result.code==='MISSING'||result.code==='NOT_PENDING'?'gone':'invalid'};
};

export async function saveTeacherVisitorCall(_:TeacherVisitorState,form:FormData):Promise<TeacherVisitorState>{
  try{
    const {teacher}=await requireTeacherVisitors('write');
    const outcome=text(form,'outcome');
    if(outcome!=='interested'&&outcome!=='again'&&outcome!=='not_interested')return {status:'invalid'};
    return answer(await recordVisitorCall(text(form,'id'),outcome,teacher.id,new Date(),text(form,'day'),text(form,'reason'),{due:text(form,'due')||null}));
  }catch{return {status:'denied'}}
}
export async function saveTeacherVisitorNote(_:TeacherVisitorState,form:FormData):Promise<TeacherVisitorState>{
  try{
    const {teacher}=await requireTeacherVisitors('write');
    return answer(await addLeadNote(text(form,'id'),text(form,'text'),'',teacher.id));
  }catch{return {status:'denied'}}
}
/** Only a call that was given to this teacher. */
export async function finishTeacherCall(_:TeacherVisitorState,form:FormData):Promise<TeacherVisitorState>{
  try{
    const {teacher}=await requireTeacherVisitors('write');
    return answer(await resolveCallAppointment(text(form,'lead'),text(form,'id'),'done',teacher.id,new Date(),teacher.id));
  }catch{return {status:'denied'}}
}
