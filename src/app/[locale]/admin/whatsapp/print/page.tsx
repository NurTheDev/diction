import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {CenterPrintButton} from '@/components/admin/center-print-button';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatNumber} from '@/lib/admin/format';
import {requireFeaturePage} from '@/lib/admin/guard';
import {dhakaCalendar} from '@/lib/center/month-status';
import {shiftLabelsOf} from '@/lib/classes/class-shared';
import {whatsappBoard} from '@/lib/classes/class-whatsapp';
import {readWhatsappYear} from '@/lib/classes/whatsapp-rules';
import {QR_BOX,qrPath} from '@/lib/qr';

export const dynamic='force-dynamic';

/** A poster for the classroom door: the families scan it and are in the right group. Two on a page. */
export default async function WhatsappPosters({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{year?:string}>}){
  const admin=await requireFeaturePage('classes'),{locale}=await params,year=readWhatsappYear((await searchParams).year,dhakaCalendar(new Date()));
  const [t,tc,common,digits]=await Promise.all([getTranslations('classWhatsapp'),getTranslations('classAdmin'),getTranslations('common'),dashboardDigits(admin.id)]);
  const groups=(await whatsappBoard(year,locale,shiftLabelsOf(tc))).groups.filter(group=>group.link);
  // One group for a whole class needs one poster, not one for each shift.
  const posters=groups.filter((group,at)=>groups.findIndex(other=>other.link===group.link)===at);
  return <>
    <div className="admin-heading no-print"><div><Link href={`/admin/whatsapp?year=${year}`} className="text-link">← {t('title')}</Link><h1>{t('printQr')}</h1><p>{t('printHelp')}</p></div>
      {!!posters.length&&<CenterPrintButton/>}</div>
    {posters.length?<div className="wa-posters theme-keep">{posters.map(group=><article key={group.link} data-wa-poster>
      <p>{common('brand')}</p><h2>{group.name}</h2><p>{t('posterYear',{year:formatNumber(year,digits)})}</p>
      <svg viewBox={`0 0 ${QR_BOX} ${QR_BOX}`} shapeRendering="crispEdges" role="img" aria-label={t('joinTitle',{className:group.name})}><path d={qrPath(group.link)}/></svg>
      <strong>{t('posterText')}</strong></article>)}</div>:<p className="admin-empty">{t('noLinks')}</p>}
  </>;
}
