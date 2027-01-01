import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {ScreenQr} from '@/components/admin/teacher-pay/screen-qr';
import {screenQrAction} from '@/actions/teacher-pay';
import {requireFeaturePage} from '@/lib/admin/guard';

export const dynamic='force-dynamic';
/** For a monitor or tablet at the office: a QR that is new every half minute, so a photo of it is worth nothing. */
export default async function ScreenPage(){
  await requireFeaturePage('teacherPay');
  const [t,first]=await Promise.all([getTranslations('teacherPay'),screenQrAction()]);
  return <div className="tp-screen theme-keep"><Link href="/admin/teacher-pay?tab=settings" className="text-link">← {t('tab.settings')}</Link><h1>{t('poster.title')}</h1>
    {first?<ScreenQr first={first}/>:<p className="admin-empty">{t('screen.off')}</p>}<p>{t('screen.help')}</p></div>;
}
