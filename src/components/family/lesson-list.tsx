import { getTranslations } from 'next-intl/server';
import { ArrowRight, BookOpenCheck } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { formatDate } from '@/lib/admin/format';
import { dhakaDay } from '@/lib/admin/today';
import type { FamilyLesson } from '@/lib/lessons/data';

/** What was taught, by day. `latest` shows only the newest day, for a home page. Nothing written, nothing drawn there. */
export async function LessonList({ lessons, locale, latest, href }: { lessons: FamilyLesson[]; locale: string; latest?: boolean; href?: string }) {
  const t = await getTranslations('familyClass'), language = locale === 'en' ? 'en' : 'bn', today = dhakaDay();
  const days = [...new Set(lessons.map((row) => row.day))].slice(0, latest ? 1 : undefined);
  if (!days.length) return latest ? null : <p className="portal-empty">{t('noLessons')}</p>;
  return <div className="lesson-days" data-lessons>{days.map((day) => <section key={day}>
    <h3><BookOpenCheck size={18} aria-hidden="true" />{day === today ? t('taughtToday') : t('taughtOn', { day: formatDate(day, language, language) })}
      {latest && href && <Link href={href} className="ph-link">{t('allLessons')} <ArrowRight size={14} aria-hidden="true" /></Link>}</h3>
    <ul>{lessons.filter((row) => row.day === day).map((row) => <li key={row.id}><strong>{row.subject}</strong><span>{row.text}</span>{row.teacher && <small>{row.teacher}</small>}</li>)}</ul>
  </section>)}</div>;
}
