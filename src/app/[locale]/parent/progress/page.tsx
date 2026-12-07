import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { ProgressPortal } from '@/components/progress/portal';
export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function ParentProgress({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{student?:string}>}){
  const {locale}=await params;
  const user=await getPortalUser('parent');
  if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/parent/progress`);
  return <ProgressPortal user={user} locale={locale} base="/parent/progress" student={(await searchParams).student}/>;
}
