import { getTranslations } from 'next-intl/server';
import { formatDate, formatNumber, type Digits } from '@/lib/admin/format';
import { archivedYears, oldYearOf, type OldYear } from '@/lib/cloud/archive';
import { Link } from '@/i18n/navigation';

/** Roll calls and homework read back from the cloud. */
export async function OldYearView({ year, digits, language }: { year: OldYear; digits: Digits; language: 'bn' | 'en' }) {
  const [t, c] = await Promise.all([getTranslations('center.cloud.old'), getTranslations('center')]);
  const months = c.raw('monthNames') as string[], n = (value: number) => formatNumber(value, digits);
  if (!year.months.length) return <p>{t('none')}</p>;
  return <>
    <ul className="cdu-counts" data-old-months>{year.months.map(({ month, came, held }) => <li key={month}><span>{months[Number(month.slice(5)) - 1]} {n(Number(month.slice(0, 4)))}</span><strong>{t('days', { came: n(came), held: n(held) })}</strong></li>)}</ul>
    {!!year.homework.length && <><h3>{t('homework')}</h3><ul className="cdu-counts" data-old-homework>{year.homework.map((row, i) => <li key={i}><span>{formatDate(row.dueDate, digits, language)} · {row.title}</span><strong>{t(row.done ? 'done' : 'missed')}</strong></li>)}</ul></>}
  </>;
}

/** On a student's progress tab, only once some years have moved to the cloud. */
export async function OldYears({ student, chosen, digits, language }: { student: string; chosen: number; digits: Digits; language: 'bn' | 'en' }) {
  const years = await archivedYears();
  if (!years.length) return null;
  const t = await getTranslations('center.cloud.old');
  let year: OldYear | null = null, failed = false;
  if (years.includes(chosen)) try { year = await oldYearOf(student, chosen); } catch (error) { failed = true; console.error('An old year could not be read.', error); }
  return <section className="admin-panel" id="old" data-old-years>
    <div className="admin-panel-head"><h2>{t('yearTitle')}</h2></div>
    <div className="admin-panel-body">
      <p className="admin-help">{t('yearDesc')}</p>
      <div className="report-toolbar">{years.map((value) => <Link key={value} className="admin-mini-button" aria-current={value === chosen ? 'true' : undefined} href={`/admin/students/${student}?tab=progress&old=${value}#old`}>{formatNumber(value, digits)}</Link>)}</div>
      {failed && <p role="alert" className="notice-box">{t('errors.error')}</p>}
      {year && <OldYearView year={year} digits={digits} language={language} />}
    </div>
  </section>;
}
