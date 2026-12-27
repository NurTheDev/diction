import { getTranslations } from 'next-intl/server';
import { formatDate } from '@/lib/admin/format';
import { portalResultStudents } from '@/lib/exams/student-results';
import { homeworkForStudents } from '@/lib/homework/data';
import { PortalHero } from '@/components/portal/learner';

/** #13 · Homework for a student, or for each of a parent's children: due from two weeks ago onward. */
export async function HomeworkBoard({ user, locale }: { user: { id: string; role: string; name?: string | null }; locale: string }) {
  const lang = locale === 'en' ? 'en' : 'bn';
  const t = await getTranslations('homework');
  const children = await homeworkForStudents((await portalResultStudents(user)).map((s) => s.id), locale);
  return <>
    <PortalHero title={t('portalTitle')} name={user.name || ''} />
    <section className="portal-area"><div className="wrap portal-container">
      {!children.length && <p className="notice-box">{t('notLinked')}</p>}
      {children.map((child) => <section className="portal-card" key={child.id} data-homework-child={child.id}>
        {children.length > 1 && <h2>{child.name}</h2>}
        {child.items.length ? <ul className="homework-list">{child.items.map((h) => <li key={h.id} className={h.done ? 'is-done' : ''}>
          <div className="homework-row">
            <strong>{h.title}</strong>
            <span className="homework-due">{t('dueDate')}: {formatDate(h.dueDate, lang, lang)}</span>
            {h.done && <span className="homework-done">{t('done')}</span>}
          </div>
          {h.details && <p className="homework-details">{h.details}</p>}
          {h.link && <a className="text-link" href={h.link} target="_blank" rel="noopener noreferrer nofollow">{t('openLink')}</a>}
          {h.teacher && <small>{h.teacher}</small>}
        </li>)}</ul> : <p className="admin-empty">{t('none')}</p>}
      </section>)}
    </div></section>
  </>;
}
