import { redirect } from 'next/navigation';
import { ProgressEntry } from '@/components/progress/entry';
import { progressScope } from '@/lib/progress/data';
export const dynamic = 'force-dynamic';
export default async function AdminProgress({ params, searchParams }:{ params: Promise<{locale: string}>;
  searchParams: Promise<{class?: string; month?: string; error?: string; notice?: string}> }) {
  const { locale } = await params;
  const scope = await progressScope();
  if (!scope || scope.role === 'teacher') redirect(`/${locale}/admin`);
  return <ProgressEntry scope={scope} locale={locale} section="admin" query={await searchParams}/>;
}
