import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { pickedMessages } from '@/i18n/client-namespaces';
import { getPortalUser } from '@/lib/portal-guard';
import { myTaskBoard } from '@/lib/work-task-board';
import { MyTaskBoard } from '@/components/work-tasks/task-board';
import { redirect } from 'next/navigation';
export const dynamic = 'force-dynamic';
export default async function Tasks({ params }: { params: Promise<{locale:string}> }) {
  const { locale } = await params;
  const teacher = await getPortalUser('teacher');
  if (!teacher) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/tasks`);
  const messages = pickedMessages(await getMessages(), ['workTasks']);
  return <NextIntlClientProvider messages={messages}><div className="wrap portal-container task-page"><MyTaskBoard {...await myTaskBoard(teacher.id)}/></div></NextIntlClientProvider>;
}
