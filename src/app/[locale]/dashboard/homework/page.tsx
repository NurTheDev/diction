import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { HomeworkBoard } from '@/components/homework/homework-board';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function Homework({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const user = await getPortalUser('student');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/dashboard/homework`);
  return <HomeworkBoard user={{ id: String(user.id), role: 'student', name: user.name }} locale={locale} back="/dashboard" />;
}
