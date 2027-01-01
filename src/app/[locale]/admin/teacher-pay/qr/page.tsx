import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {CenterPrintButton} from '@/components/admin/center-print-button';
import {requireFeaturePage} from '@/lib/admin/guard';
import {QR_BOX,qrPath} from '@/lib/qr';
import {siteOrigin} from '@/lib/seo/site-url';
import {paySettings} from '@/lib/teacher-pay/data';

export const dynamic='force-dynamic';
/** The sheet for the wall. Printed once: the code stays the same until somebody asks for a new one. */
export default async function WallQr(){
  await requireFeaturePage('teacherPay');
  const [t,common,{wallCode}]=await Promise.all([getTranslations('teacherPay'),getTranslations('common'),paySettings()]);
  return <><div className="admin-heading no-print"><div><Link href="/admin/teacher-pay?tab=settings" className="text-link">← {t('tab.settings')}</Link><h1>{t('settings.printQr')}</h1><p>{t('poster.help')}</p></div>{wallCode&&<CenterPrintButton/>}</div>
    {wallCode?<div className="wa-posters theme-keep tp-poster"><article data-wall-qr={wallCode}><p>{common('brand')}</p><h2>{t('poster.title')}</h2>
      <svg viewBox={`0 0 ${QR_BOX} ${QR_BOX}`} shapeRendering="crispEdges" role="img" aria-label={t('poster.title')}><path d={qrPath(`${siteOrigin()}/bn/teacher/class-time/${wallCode}`)}/></svg>
      <ol>{(t.raw('poster.steps') as string[]).map(step=><li key={step}>{step}</li>)}</ol></article></div>:<p className="admin-empty">{t('setupFirst')}</p>}</>;
}
