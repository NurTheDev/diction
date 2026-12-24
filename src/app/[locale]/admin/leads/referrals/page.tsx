import {getTranslations} from 'next-intl/server';
import {redirect} from 'next/navigation';
import {Link} from '@/i18n/navigation';
import {getArchiver} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDigits,formatNumber} from '@/lib/admin/format';
import {referralReport} from '@/lib/leads/referral-data';

export const dynamic='force-dynamic';

/** #24 · Who sends us visitors, and how many became students. Counts only; no reward is paid here. */
export default async function Referrals({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  const user=await getArchiver();
  if(!user)redirect(`/${locale}/admin`);
  const [t,digits,rows]=await Promise.all([getTranslations('leads'),dashboardDigits(String(user.id)),referralReport(locale)]);
  return <>
    <div className="admin-heading">
      <div><h1>{t('referrals.title')}</h1><p>{t('referrals.desc')}</p></div>
      <div className="list-row-actions"><Link className="admin-mini-button" href="/admin/leads">{t('title')}</Link></div>
    </div>
    {rows.length?<div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-referrals>
      <thead><tr><th>{t('referrals.referrer')}</th><th>{t('referrals.name')}</th><th>{t('referrals.referrals')}</th><th>{t('referrals.converted')}</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.referrer}>
        <td data-label={t('referrals.referrer')}>{formatDigits(r.referrer,digits)}</td><td data-label={t('referrals.name')}>{r.name||'—'}</td>
        <td data-label={t('referrals.referrals')}>{formatNumber(r.referrals,digits)}</td><td data-label={t('referrals.converted')}>{formatNumber(r.converted,digits)}</td>
      </tr>)}</tbody>
    </table></div>:<p className="admin-empty">{t('referrals.empty')}</p>}
    <p className="admin-help">{t('referrals.note')}</p>
  </>;
}
