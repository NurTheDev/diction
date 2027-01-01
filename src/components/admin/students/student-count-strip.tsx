import {getTranslations} from 'next-intl/server';
import {formatNumber, type Digits} from '@/lib/admin/format';
import type {StudentCounts} from '@/lib/center/student-counts';
import {Link} from '@/i18n/navigation';

/** Counts of retained coaching students. Total is the sum of the three mutually
 * exclusive statuses; exam-only admissions and purged records are not students here. */
export async function StudentCountStrip({counts, digits, canOpenRemoved = false}: {
  counts: StudentCounts;
  digits: Digits;
  canOpenRemoved?: boolean;
}) {
  const t = await getTranslations('center');
  const items = [
    {key: 'total', label: t('countStrip.total'), value: counts.total},
    {key: 'active', label: t('active'), value: counts.active},
    {key: 'held', label: t('onHold'), value: counts.held},
    {key: 'removed', label: t('removed'), value: counts.removed},
  ] as const;
  return <section className="student-count-strip" aria-label={t('countStrip.title')} data-student-counts>
    <div className="student-count-strip-title">
      <h2>{t('countStrip.title')}</h2>
      {counts.error && <span role="status" className="admin-help">{t('countStrip.unavailable')}</span>}
    </div>
    <div className="student-count-strip-grid">
      {items.map(({key,label,value}) => {
        const content = <><span>{label}</span><strong>{counts.error ? '—' : formatNumber(value, digits)}</strong></>;
        const href = key === 'total' ? '/admin/students?includeRemoved=1' : key === 'removed' && canOpenRemoved ? '/admin/students/removed' : null;
        return href ? <Link key={key} href={href} className={`student-count-item student-count-${key}`}>{content}</Link>
          : <div key={key} className={`student-count-item student-count-${key}`}>{content}</div>;
      })}
    </div>
  </section>;
}
