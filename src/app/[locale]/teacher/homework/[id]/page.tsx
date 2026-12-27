import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { formatDate, formatDigits } from '@/lib/admin/format';
import { dashboardDigits } from '@/lib/admin/digits';
import { homeworkRoster } from '@/lib/homework/data';
import { saveSubmissions } from '@/actions/homework';
import { PortalHero } from '@/components/portal/learner';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** #13 · Tick who handed in one homework. Only the teacher's own class; anything else is not found. */
export default async function HomeworkRoster({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { locale, id } = await params;
  const user = await getPortalUser('teacher');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/homework`);
  const roster = await homeworkRoster(id, String(user.id), locale);
  if (!roster) notFound();
  const [t, digits, q] = await Promise.all([getTranslations('homework'), dashboardDigits(String(user.id)), searchParams]);
  const { item, students } = roster;
  return <>
    <PortalHero title={item.title} name={user.name} showAnchors={false} />
    <section className="portal-area"><div className="wrap portal-container">
      {q.saved && <p className="notice-box" role="status">{t('saved')}</p>}
      <section className="portal-card">
        <p className="admin-help">{item.className} · {t('dueDate')}: {formatDate(item.dueDate, digits, locale === 'en' ? 'en' : 'bn')}</p>
        {item.details && <p className="homework-details">{item.details}</p>}
        {item.link && <p><a className="text-link" href={item.link} target="_blank" rel="noopener noreferrer nofollow">{t('openLink')}</a></p>}
        <form action={saveSubmissions} data-homework-roster>
          <input type="hidden" name="id" value={item.id} />
          {students.length ? <ul className="homework-roster">{students.map((s) => <li key={s.id}>
            <label><input type="checkbox" name="done" value={s.id} defaultChecked={s.done} /> {s.roll ? `${formatDigits(s.roll, digits)} · ` : ''}{s.name}</label>
          </li>)}</ul> : <p className="admin-empty">{t('noStudents')}</p>}
          <button type="submit" className="button button-navy">{t('saveSubmitted')}</button>
        </form>
      </section>
      <p className="admin-help"><Link className="text-link" href="/teacher/homework">{t('backToList')}</Link></p>
    </div></section>
  </>;
}
