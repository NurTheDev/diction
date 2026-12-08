import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { ProgressPortal } from '@/components/progress/portal';
export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function StudentProgress({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  const user=await getPortalUser('student');
  if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/dashboard/progress`);
  return <ProgressPortal user={user} locale={locale} base="/dashboard/progress"/>;
}
