'use server';

import {revalidatePath} from 'next/cache';
import {getTranslations} from 'next-intl/server';
import {requireArchiver} from '@/lib/admin/guard';
import {resolveCallAppointment,scheduleCallAppointment,type CallAppointmentError} from '@/lib/leads/call-appointments-db';

export type VisitorCallState={status:'idle'|'ok'|'error';message:string};
const text=(form:FormData,name:string)=>String(form.get(name)||'').trim();
const refresh=()=>{for(const locale of ['bn','en']){
  revalidatePath(`/${locale}/admin/leads/calls`);
  revalidatePath(`/${locale}/admin/leads`);
}};

async function error(code:CallAppointmentError):Promise<string>{
  const t=await getTranslations('leads.callAppointments');
  switch(code){
    case 'INVALID_DAY':return t('errors.invalidDay');
    case 'INVALID_TIME':return t('errors.invalidTime');
    case 'PAST_TIME':return t('errors.pastTime');
    case 'BAD_LEAD':return t('errors.badLead');
    case 'BAD_STAFF':return t('errors.badStaff');
    case 'CONTACT_BLOCKED':return t('errors.blocked');
    case 'CLOSED':return t('errors.closed');
    case 'NO_PHONE':return t('errors.noPhone');
    case 'ALREADY_PENDING':return t('errors.pending');
    case 'NOTE_TOO_LONG':return t('errors.noteLong');
    case 'NOT_PENDING':return t('errors.notPending');
  }
}

export async function scheduleVisitorCall(_:VisitorCallState,form:FormData):Promise<VisitorCallState>{
  const t=await getTranslations('leads.callAppointments');
  try{
    const user=await requireArchiver();
    const result=await scheduleCallAppointment({leadId:text(form,'leadId'),staffId:text(form,'staffId'),
      day:text(form,'day'),time:text(form,'time'),note:text(form,'note')},String(user.id));
    if(!result.ok)return {status:'error',message:await error(result.code)};
    refresh();return {status:'ok',message:t('saved')};
  }catch{return {status:'error',message:t('errors.failed')}}
}

export async function updateVisitorCall(leadId:string,appointmentId:string,kind:'done'|'cancelled'):
  Promise<VisitorCallState>{
  const t=await getTranslations('leads.callAppointments');
  try{
    const user=await requireArchiver();
    const result=await resolveCallAppointment(leadId,appointmentId,kind,String(user.id));
    if(!result.ok)return {status:'error',message:await error(result.code)};
    refresh();return {status:'ok',message:kind==='done'?t('completed'):t('cancelled')};
  }catch{return {status:'error',message:t('errors.failed')}}
}
