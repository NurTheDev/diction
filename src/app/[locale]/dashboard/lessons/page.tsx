import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LessonsPage } from '@/components/family/lessons-page';
import { getPortalUser } from '@/lib/portal-guard';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function Lessons({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ student?: string }> }) {
  const { locale } = await params, user = await getPortalUser('student');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/dashboard/lessons`);
  return <LessonsPage user={{ id: user.id, role: user.role, name: user.name }} locale={locale} base="/dashboard/lessons" student={(await searchParams).student} />;
}
