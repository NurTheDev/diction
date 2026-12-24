'use server';
import {revalidatePath} from 'next/cache';
import {after} from 'next/server';
import {requirePortalUser} from '@/lib/portal-guard';
import {requireArchiver} from '@/lib/admin/guard';
import {notifyOffice} from '@/lib/push/office';
import {requestCallback,handleParentCallback} from '@/lib/portal/parent-callback';

export async function askParentCallback():Promise<{status:'created'|'existing'|'unavailable'}>{
  const parent=await requirePortalUser('parent');
  try{const status=await requestCallback(parent.id);if(status==='created')after(()=>notifyOffice('callback'));for(const lang of ['bn','en'])revalidatePath(`/${lang}/admin/leads`);return {status}}
  catch{return {status:'unavailable'}}
}
export async function respondParentCallback(id:string,outcome:'done'|'again',day?:string):Promise<{ok:boolean}>{
  const staff=await requireArchiver();
  if(!['done','again'].includes(outcome))return {ok:false};
  try{const ok=await handleParentCallback(id,staff.id,outcome,day);if(ok)for(const lang of ['bn','en'])revalidatePath(`/${lang}/admin/leads`);return {ok}}
  catch{return {ok:false}}
}
