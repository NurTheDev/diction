import { getTranslations } from 'next-intl/server';
import { requireAdminPage } from '@/lib/admin/guard';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatDate, formatNumber } from '@/lib/admin/format';
import { connectDB } from '@/lib/db';
import { viewSummary } from '@/lib/reports/page-views';
import { PageView } from '@/models/PageView';
import { AdminSectionTabs } from '@/components/admin/section-tabs';

export const dynamic = 'force-dynamic';

/** #31 · Website visits from the self-hosted counter: the last 30 days, per day and the busiest pages. */
export default async function VisitsReport({ params }: { params: Promise<{ locale: string }> }) {
  const admin = await requireAdminPage();
  const { locale } = await params;
  const lang = locale === 'en' ? 'en' : 'bn';
  const [t, digits] = await Promise.all([getTranslations('reports.visits'), dashboardDigits(admin.id)]);
  await connectDB();
  const since = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const rows = await PageView.find({ day: { $gte: since } }).select('day path count').lean<{ day: string; path: string; count: number }[]>();
  const sum = viewSummary(rows);
  const peak = Math.max(1, ...sum.days.map((d) => d.count));
  return <>
    <AdminSectionTabs section="finance" role={admin.role} pathname="/admin/reports/visits" />
    <div className="admin-heading"><div><h1>{t('title')}</h1><p>{t('desc')}</p></div></div>
    <section className="admin-panel"><div className="admin-panel-body">
      <p className="visits-total" data-visits-total>{t('total', { count: formatNumber(sum.total, digits) })}</p>
      {sum.days.length ? <ul className="visits-days">{sum.days.map((d) =>
        <li key={d.day}><span>{formatDate(d.day, digits, lang)}</span>
          <span className="visits-bar" style={{ width: `${Math.round((d.count / peak) * 100)}%` }} />
          <strong>{formatNumber(d.count, digits)}</strong></li>)}</ul>
        : <p className="admin-empty">{t('empty')}</p>}
    </div></section>
    {sum.paths.length > 0 && <section className="admin-panel"><div className="admin-panel-body">
      <h2>{t('topPages')}</h2>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{t('page')}</th><th>{t('views')}</th></tr></thead>
        <tbody>{sum.paths.map((p) => <tr key={p.path}><td>{p.path}</td><td>{formatNumber(p.count, digits)}</td></tr>)}</tbody></table></div>
    </div></section>}
    <p className="admin-help">{t('privacy')}</p>
  </>;
}
