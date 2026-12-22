import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireArchiverPage } from '@/lib/admin/guard';
import { dashboardDigits } from '@/lib/admin/digits';
import { SelfCheckIn } from '@/components/leads/self-check-in';

export const dynamic = 'force-dynamic';

/** Front-desk visitor entry: this admin route is for staff, not a public kiosk. */
export default async function CheckInPage({params}:{params:Promise<{locale:string}>}) {
  const user = await requireArchiverPage();
  const [{locale}, digits] = await Promise.all([params, dashboardDigits(user.id)]);
  const t = await getTranslations('leads.checkIn');
  return <div className="check-in-page">
    <div className="admin-heading"><div><h1>{t('title')}</h1><p>{t('lede')}</p></div>
      <Link className="admin-mini-button" href="/admin/leads">{t('back')}</Link></div>
    <section className="admin-panel"><div className="admin-panel-body"><SelfCheckIn digits={digits} language={locale === 'en' ? 'en' : 'bn'} /></div></section>
  </div>;
}
