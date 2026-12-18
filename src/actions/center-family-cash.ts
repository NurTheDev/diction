'use server';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {connectDB} from '@/lib/db';
import {revalidatePath} from 'next/cache';
import {receiptCheckCode} from '@/lib/center/receipt-check';
import {loadFamilyDraft,recordFamilyCash} from '@/lib/center/family-cash';

export async function familyCashDraft(id:string){await requireFeaturePermission('payments','read');await connectDB();return loadFamilyDraft(id)}
export async function collectFamilyCash(input:unknown){const actor=await requireFeaturePermission('payments');await connectDB();try{
 const result=await recordFamilyCash(input,actor.id);
 // All family members are on the same receipt. Refresh finance and student pages after the commit.
 for(const locale of ['bn','en']){revalidatePath(`/${locale}/admin/students/collect`);revalidatePath(`/${locale}/admin/reports/daily`)}
 return {status:'ok' as const,...result,checkCode:receiptCheckCode(result.batchId)};
}catch(e){return {status:'error' as const,message:(e as Error).message||'SAVE_FAILED'}}}
