import { getTranslations } from 'next-intl/server';
import { requireArchiverPage } from '@/lib/admin/guard';
import { SelfCheckIn } from '@/components/leads/self-check-in';

export const dynamic = 'force-dynamic';

/** #23 · Front-desk self check-in: open on the desk tablet (signed in by staff) and hand it to the visitor. */
export default async function CheckInPage() {
  await requireArchiverPage();
  const t = await getTranslations('leads.checkIn');
  return <div className="check-in-page">
    <h1>{t('title')}</h1>
    <p>{t('lede')}</p>
    <SelfCheckIn />
  </div>;
}
