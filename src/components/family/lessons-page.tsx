import { getTranslations } from 'next-intl/server';
import { PortalHero } from '@/components/portal/learner';
import { Link } from '@/i18n/navigation';
import { portalResultStudents } from '@/lib/exams/student-results';
import { lessonsForStudents } from '@/lib/lessons/data';
import { LessonList } from './lesson-list';

/** Thirty days of "what was taught", for a student or for one child of a guardian. */
export async function LessonsPage({ user, locale, base, student }: { user: { id: string; role: string; name: string }; locale: string; base: string; student?: string }) {
  const [t, linked] = await Promise.all([getTranslations('familyClass'), portalResultStudents(user)]);
  const chosen = linked.find((row) => row.id === student) || linked[0];
  const lessons = chosen ? (await lessonsForStudents([chosen.id], locale)).get(chosen.id) || [] : [];
  return <><PortalHero title={t('lessonsTitle')} name={user.name} />
    <section className="portal-area"><div className="wrap portal-container">
      {linked.length > 1 && <nav className="history-tabs">{linked.map((row) => <Link key={row.id} href={`${base}?student=${row.id}`} aria-current={row.id === chosen?.id ? 'page' : undefined}>{row.name}</Link>)}</nav>}
      <div className="portal-card portal-wide"><LessonList lessons={lessons} locale={locale} /></div>
    </div></section></>;
}
