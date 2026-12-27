import {DayInput} from '@/components/admin/popover';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { dhakaDay } from '@/lib/admin/today';
import { formatDate, formatNumber } from '@/lib/admin/format';
import { dashboardDigits } from '@/lib/admin/digits';
import { teacherClasses, teacherHomework } from '@/lib/homework/data';
import { addHomework, removeHomework } from '@/actions/homework';
import { PortalHero } from '@/components/portal/learner';
import { NotebookPen } from 'lucide-react';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** #13 · A teacher posts homework for the classes they take, and sees who handed it in. */
export default async function TeacherHomework({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ saved?: string; removed?: string; error?: string }> }) {
  const { locale } = await params;
  const user = await getPortalUser('teacher');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/homework`);
  const q = await searchParams;
  const lang = locale === 'en' ? 'en' : 'bn';
  const [t, digits, classes, items] = await Promise.all([
    getTranslations('homework'), dashboardDigits(String(user.id)),
    teacherClasses(String(user.id), locale), teacherHomework(String(user.id), locale),
  ]);
  return <>
    <PortalHero title={t('teacherTitle')} name={user.name} showAnchors={false} />
    <section className="portal-area"><div className="wrap portal-container">
      {q.saved && <p className="notice-box" role="status">{t('saved')}</p>}
      {q.removed && <p className="notice-box" role="status">{t('removed')}</p>}
      {q.error && <p className="notice-box notice-error" role="alert">{t('error')}</p>}
      {classes.length ? <section className="portal-card">
        <div className="portal-card-head"><div className="portal-icon"><NotebookPen size={20} /></div><div><h2>{t('newTitle')}</h2></div></div>
        <form action={addHomework} className="homework-form" data-homework-form>
          <label>{t('class')}<select name="classGroup" required>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>{t('title')}<input name="title" required maxLength={120} /></label>
          <label className="homework-wide">{t('details')}<textarea name="details" rows={4} maxLength={2000} /></label>
          <label>{t('dueDate')}<DayInput name="dueDate" required defaultValue={dhakaDay()} /></label>
          <label>{t('link')}<input type="url" name="link" maxLength={500} placeholder="https://" /></label>
          <button type="submit" className="button button-navy">{t('post')}</button>
        </form>
      </section> : <p className="notice-box">{t('noClasses')}</p>}
      <section className="portal-card">
        <div className="portal-card-head"><div><span>{t('listHeading')}</span><h2>{formatNumber(items.length, digits)}</h2></div></div>
        {items.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-teacher-homework>
          <thead><tr><th>{t('title')}</th><th>{t('class')}</th><th>{t('dueDate')}</th><th>{t('submitted')}</th><th /></tr></thead>
          <tbody>{items.map((h) => <tr key={h.id}>
            <td data-label={t('title')}><Link className="text-link" href={`/teacher/homework/${h.id}`}>{h.title}</Link></td>
            <td data-label={t('class')}>{h.className}</td>
            <td data-label={t('dueDate')}>{formatDate(h.dueDate, digits, lang)}</td>
            <td data-label={t('submitted')}>{formatNumber(h.submitted, digits)}</td>
            <td><form action={removeHomework}><input type="hidden" name="id" value={h.id} /><button type="submit" className="admin-mini-button">{t('remove')}</button></form></td>
          </tr>)}</tbody>
        </table></div> : <p className="admin-empty">{t('empty')}</p>}
      </section>
      <p className="admin-help"><Link className="text-link" href="/teacher">{t('back')}</Link></p>
    </div></section>
  </>;
}
