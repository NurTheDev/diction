import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { formatDate, formatDigits, formatNumber, asciiDigits, type Digits } from '@/lib/admin/format';
import { regexEscape } from '@/lib/admin/helpers';
import { CloudFile } from '@/models/CloudFile';

const SHOWN = 30;
/** Students whose record is only in the cloud now. The list itself is in the database, so it opens at once. */
export async function OldStudentList({ q, digits, language }: { q: string; digits: Digits; language: 'bn' | 'en' }) {
  const t = await getTranslations('center.cloud.old'), like = { $regex: regexEscape(asciiDigits(q)), $options: 'i' };
  const filter = { kind: 'student' as const, ...(q ? { $or: [{ 'label.name': { $regex: regexEscape(q), $options: 'i' } }, { 'label.studentId': like }, { 'label.phone': like }] } : {}) };
  const [rows, total, all] = await Promise.all([CloudFile.find(filter).select('label createdAt').sort({ createdAt: -1 }).limit(SHOWN).lean(), CloudFile.countDocuments(filter), CloudFile.countDocuments({ kind: 'student' })]);
  if (!all) return null;
  return <section className="admin-panel" id="old" data-old-students>
    <div className="admin-panel-head"><h2>{t('title')}</h2></div>
    <div className="admin-panel-body">
      <p className="admin-help">{t('desc')}</p>
      <form className="report-toolbar" action="#old"><label>{t('search')} <input type="search" name="q" defaultValue={q} maxLength={80} /></label><button className="admin-mini-button">{t('find')}</button></form>
      {rows.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table"><thead><tr><th>{t('student')}</th><th>{t('class')}</th><th>{t('left')}</th><th>{t('open')}</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={String(row._id)}><td data-label={t('student')}><strong>{row.label?.name}</strong> · {formatDigits(row.label?.studentId || '', digits)}</td><td data-label={t('class')}>{row.label?.className || '—'}</td>
          <td data-label={t('left')}>{row.label?.leaveDate ? formatDate(row.label.leaveDate, digits, language) : '—'}</td>
          <td data-label={t('open')}><Link className="admin-mini-button" href={`/admin/students/removed/${row._id}`} data-old-open>{t('open')}</Link></td></tr>)}</tbody></table></div> : <p>{t('noMatch')}</p>}
      {total > rows.length && <p className="admin-help">{t('more', { shown: formatNumber(rows.length, digits), total: formatNumber(total, digits) })}</p>}
    </div>
  </section>;
}
