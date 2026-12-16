'use server';
/**
 * #23 · Front-desk self check-in. A tablet at the desk, signed in by staff, shows a big form the visitor
 * fills in. A new number becomes a walk-in visitor; a number already on file gets a "visited again" note
 * on that visitor instead of a duplicate. The visitor is never shown anything about other records.
 */
import {revalidatePath} from 'next/cache';
import {getTranslations} from 'next-intl/server';
import {requireArchiver} from '@/lib/admin/guard';
import {addLeadNote,createQuickLead} from '@/lib/leads/leads';

export type CheckInState={status:'idle'|'new'|'again'|'error';message:string;seq:number};

const field=(form:FormData,key:string,max=120)=>String(form.get(key)||'').trim().slice(0,max);

const refresh=()=>{for(const locale of ['bn','en'])revalidatePath(`/${locale}/admin/leads`)};

export async function selfCheckIn(prev:CheckInState,form:FormData):Promise<CheckInState>{
  const t=await getTranslations('leads.checkIn');
  const seq=prev.seq+1;
  try{
    const staff=await requireArchiver();
    const input={studentName:field(form,'studentName'),guardianName:field(form,'guardianName'),phone:field(form,'phone',40),
      classLabel:field(form,'classLabel',60),interestedIn:field(form,'interestedIn',200),
      referredBy:field(form,'referredBy',40),source:field(form,'referredBy',40)?'referral':'walk_in'};
    const result=await createQuickLead(input,String(staff.id));
    if(result.ok){refresh();return {status:'new',message:t('thanks'),seq};}
    if('holders' in result&&result.holders.length){
      const note=await addLeadNote(result.holders[0].id,t('againNote',{name:input.studentName,interest:input.interestedIn||'—'}),'interested',String(staff.id));
      if(note.ok){refresh();return {status:'again',message:t('welcomeBack'),seq};}
    }
    const code='code' in result?result.code:'';
    return {status:'error',message:code==='NO_NAME'?t('needName'):code==='NO_PHONE'||code==='BAD_PHONE'?t('needPhone'):t('failed'),seq};
  }catch{
    return {status:'error',message:t('failed'),seq};
  }
}
