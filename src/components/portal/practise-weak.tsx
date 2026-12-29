import { getTranslations } from 'next-intl/server';
import { Bot, FileText, PencilLine } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { formatNumber, type Digits } from '@/lib/admin/format';
import { aiStatus } from '@/lib/ai';
import { practiceList } from '@/lib/content/practice-tests';
import { sameSubject, weakSubjects } from '@/lib/portal/goals';
import type { ResultSubject } from '@/lib/exams/student-results';

/** After an exam: the subjects that cost the most marks, and something to do about each. Nothing weak, nothing drawn. */
export async function PractiseWeak({ subjects, className, digits, grade }: { subjects: ResultSubject[]; className: string; digits: Digits; grade?: string }) {
  const weak = weakSubjects(subjects);
  if (!weak.length) return null;
  const [t, tests] = await Promise.all([getTranslations('studentGoals'), practiceList().catch(() => [])]), ai = aiStatus().ready;
  return <section className="ph-panel practise" data-practise-weak>
    <header className="ph-panel-head"><div className="ph-panel-title"><span className="ph-panel-icon" aria-hidden="true"><PencilLine size={17} /></span><h2>{t('practiseTitle')}</h2></div></header>
    <p className="ph-help">{t('practiseHelp')}</p>
    <ul>{weak.map((row) => {
      const fits = tests.filter((test) => sameSubject(test.subject, row.name) && (!grade || !test.grade || test.grade.replace(/\D/g, '') === grade || !/\d/.test(test.grade))).slice(0, 2);
      return <li key={row.name} data-weak={row.name}><p><strong>{row.name}</strong><span>{t('markOf', { obtained: formatNumber(row.obtained!, digits), full: formatNumber(row.full, digits) })}</span></p>
        <div className="leave-chips">{fits.map((test) => <Link key={test.slug} className="admin-mini-button" href={`/practice-tests/${test.slug}`}><PencilLine size={15} aria-hidden="true" />{test.title}</Link>)}
          {ai && <Link className="admin-mini-button" href={`/study-buddy?q=${encodeURIComponent(t('askText', { className, subject: row.name }))}`}><Bot size={15} aria-hidden="true" />{t('ask')}</Link>}
          <Link className="admin-mini-button" href="/dashboard/materials"><FileText size={15} aria-hidden="true" />{t('notes')}</Link></div></li>;
    })}</ul>
  </section>;
}
