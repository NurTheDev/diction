import { MessageCircle, Phone } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getFeaturePermission, requireFeaturePage } from '@/lib/admin/guard';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatDate, formatDigits, formatNumber } from '@/lib/admin/format';
import { connectDB } from '@/lib/db';
import { AT_RISK_MIN_ABSENCES } from '@/lib/attendance/dropout';
import { atRiskStudents } from '@/lib/attendance/follow-up';
import { markFall, RISK, type RiskSignal } from '@/lib/attendance/risk';
import { familiesAtRisk, type RiskFamily } from '@/lib/attendance/risk-data';
import { phoneContactLinks } from '@/lib/center/phone';
import { CenterClassGroup } from '@/models/CenterRecords';

export const dynamic = 'force-dynamic';

type Name = { bn: string; en?: string };

/** #17 · A long absence, or two of absence, falling marks and unpaid months together: call the family before they leave. */
export default async function AtRiskStudents({ params }: { params: Promise<{ locale: string }> }) {
  const admin = await requireFeaturePage('students');
  const { locale } = await params;
  const lang = locale === 'en' ? 'en' : 'bn';
  const [t, digits] = await Promise.all([getTranslations('center.atRisk'), dashboardDigits(admin.id)]);
  await connectDB();
  const money = !!await getFeaturePermission('payments', 'read');
  const { rows, duesMissing } = await familiesAtRisk(await atRiskStudents(), money);
  const groups = rows.length ? await CenterClassGroup.find({ _id: { $in: rows.map((row) => row.classGroup).filter(Boolean) } }).select('name').lean<{ _id: unknown; name: Name }[]>() : [];
  const pick = (n?: Name) => (lang === 'en' && n?.en) || n?.bn || '', number = (value: number) => formatNumber(Math.round(value), digits);
  const classNames = new Map(groups.map((g) => [String(g._id), pick(g.name)]));
  const why = (row: RiskFamily, signal: RiskSignal) => {
    if (signal === 'dues') return t('duesDetail', { count: number(row.facts.dueMonths) });
    if (signal === 'absent') return row.facts.streak >= AT_RISK_MIN_ABSENCES ? t('absentDetail', { count: number(row.facts.streak), since: formatDate(row.since, digits, lang) }) : t('absentShare', { count: number(row.facts.absent), rolls: number(row.facts.rolls) });
    const fall = markFall(row.facts.marks)!;
    return fall.before - fall.now >= RISK.markDrop ? t('marksDetail', { before: number(fall.before), now: number(fall.now) }) : t('marksLow', { now: number(fall.now) });
  };
  return <>
    <div className="admin-heading"><div>
      <Link href="/admin/students" className="text-link">← {t('back')}</Link>
      <h1>{t('title')}</h1><p>{t('desc', { count: formatNumber(AT_RISK_MIN_ABSENCES, digits) })}</p>
    </div></div>
    {duesMissing && <p className="notice-box" role="alert">{t('duesMissing')}</p>}
    <section className="admin-panel"><div className="admin-panel-body">
      {rows.length ? <ul className="usage-list risk-list" data-at-risk>{rows.map((row) => { const chat = phoneContactLinks(row.guardianPhone); return <li key={row.id} data-at-risk-row={row.id} data-signals={row.signals.length}>
        <div><strong><Link className="text-link" href={`/admin/students/${row.id}`}>{pick(row.name)}</Link></strong><span>{[classNames.get(row.classGroup), formatDigits(row.studentId, digits)].filter(Boolean).join(' · ')}</span>
          <p className="risk-signs">{row.signals.map((signal) => <span key={signal} data-risk={signal}><b>{t(`sign.${signal}`)}</b> {why(row, signal)}</span>)}</p></div>
        <div className="wa-chips">{chat ? <><a className="admin-mini-button" href={chat.tel}><Phone size={16} aria-hidden="true" />{formatDigits(row.guardianPhone, digits)}</a>
          <a className="admin-mini-button" href={`${chat.whatsapp}?text=${encodeURIComponent(t('message', { name: pick(row.name) }))}`} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" />{t('chat')}</a></> : '—'}</div></li>; })}</ul>
        : <p className="admin-empty">{t('empty')}</p>}
    </div></section>
  </>;
}
