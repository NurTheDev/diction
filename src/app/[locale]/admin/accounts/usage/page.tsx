import { getTranslations } from 'next-intl/server';
import { UsageAction } from '@/components/admin/students/family-usage';
import { Pagination } from '@/components/admin/pagination';
import { AdminSectionTabs } from '@/components/admin/section-tabs';
import { Link } from '@/i18n/navigation';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatDate, formatDigits, formatNumber } from '@/lib/admin/format';
import { requireAdminPage } from '@/lib/admin/guard';
import { pageNumber } from '@/lib/admin/helpers';
import { familyUsage } from '@/lib/family/usage';
import { USAGE_STATES, type UsageState } from '@/lib/family/usage-states';
import { siteOrigin } from '@/lib/seo/site-url';
import { CenterClassGroup } from '@/models/CenterRecords';

export const dynamic = 'force-dynamic';
const PER_PAGE = 30;

/** Everything on the site reaches a family only when they come in, so this is the list of those who do not. */
export default async function FamilyUsagePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ state?: string; page?: string }> }) {
  const admin = await requireAdminPage(), { locale } = await params, query = await searchParams, language = locale === 'en' ? 'en' : 'bn';
  const [t, digits, { families, withoutPhone }, groups] = await Promise.all([getTranslations('familyUsage'), dashboardDigits(admin.id), familyUsage(locale),
    CenterClassGroup.find({}).select('name').lean<{ _id: unknown; name: { bn: string; en?: string } }[]>()]);
  const count = (state: UsageState) => families.filter((row) => row.state === state).length, number = (value: number) => formatNumber(value, digits);
  // Opens on the first group that has somebody in it.
  const state = USAGE_STATES.find((key) => key === query.state) || USAGE_STATES.find((key) => count(key)) || 'none';
  const names = new Map(groups.map((group) => [String(group._id), (language === 'en' && group.name.en) || group.name.bn]));
  const rows = families.filter((row) => row.state === state), pages = Math.max(1, Math.ceil(rows.length / PER_PAGE)), page = Math.min(pageNumber(query.page), pages), using = count('using');
  return <>
    <AdminSectionTabs section="students" role={admin.role} pathname="/admin/accounts" />
    <div className="admin-heading"><div><Link href="/admin/accounts" className="text-link">← {t('back')}</Link><h1>{t('title')}</h1><p>{t('help')}</p></div></div>
    <p className="wa-progress wa" data-usage-total={families.length}><progress max={families.length || 1} value={using} aria-label={t('using')} /><strong>{t('summary', { using: number(using), all: number(families.length) })}</strong></p>
    {withoutPhone > 0 && <p className="notice-box">{t('withoutPhone', { count: number(withoutPhone) })}</p>}
    <nav className="wa-chips" aria-label={t('title')}>{USAGE_STATES.map((key) => <Link key={key} className="admin-mini-button" href={`/admin/accounts/usage?state=${key}`} aria-current={key === state ? 'page' : undefined} data-usage-state={key}>{t(`state.${key}`)} ({number(count(key))})</Link>)}</nav>
    <section className="admin-panel"><div className="admin-panel-body"><p className="admin-help">{t(`stateHelp.${state}`)}</p>
      {rows.length ? <ul className="usage-list">{rows.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((row) => <li key={row.phone} data-usage-family={row.phone}>
        <div><strong>{row.children.map((child) => child.name).join(', ')}</strong><span>{[row.guardian, [...new Set(row.children.map((child) => names.get(child.classGroup)))].filter(Boolean).join(', '), formatDigits(row.phone, digits)].filter(Boolean).join(' · ')}</span>
          {row.lastSeen && <small>{t('lastSeen', { date: formatDate(row.lastSeen, digits, language) })}</small>}</div>
        <UsageAction student={row.student} name={row.children[0].name} phone={row.phone} state={row.state} origin={`${siteOrigin()}/${locale}`} /></li>)}</ul> : <p className="admin-empty">{t('empty')}</p>}
      <Pagination path="/admin/accounts/usage" page={page} totalPages={pages} query={{ state }} digits={digits} />
    </div></section>
  </>;
}
