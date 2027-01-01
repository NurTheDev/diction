import {getTranslations} from 'next-intl/server';
import {QrCode} from 'lucide-react';
import {Link} from '@/i18n/navigation';
import {OpenClass,WhatsappGroups} from '@/components/admin/classes/whatsapp-groups';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatNumber} from '@/lib/admin/format';
import {getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {dhakaCalendar} from '@/lib/center/month-status';
import {whatsappBoard} from '@/lib/classes/class-whatsapp';
import {readWhatsappYear,whatsappLabels} from '@/lib/classes/whatsapp-rules';
import {PortalNotice} from '@/models/PortalNotice';

export const dynamic='force-dynamic';

/** The WhatsApp group of every class and shift: made once, joined by the families themselves, written to from here. */
export default async function WhatsappPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{year?:string}>}){
  const admin=await requireFeaturePage('classes'),{locale}=await params,today=dhakaCalendar(new Date()),year=readWhatsappYear((await searchParams).year,today);
  const [t,tc,tg,digits]=await Promise.all([getTranslations('classWhatsapp'),getTranslations('classAdmin'),getTranslations('exams.groups'),dashboardDigits(admin.id)]);
  const labels=whatsappLabels(tc,tg);
  const [board,notices,canLink,canMark]=await Promise.all([
    whatsappBoard(year,locale,labels),
    PortalNotice.find({published:true}).select('title body').sort({createdAt:-1,_id:-1}).limit(8).lean<{_id:unknown;title:{bn:string};body:{bn:string}}[]>(),
    getFeaturePermission('classes','write'),getFeaturePermission('students','write'),
  ]);
  const shown=formatNumber(year,digits);
  return <>
    <div className="admin-heading"><div><h1>{t('title')}</h1><p>{t('help')}</p></div>
      {board.groups.some(group=>group.link)&&<Link href={`/admin/whatsapp/print?year=${year}`} className="admin-mini-button" data-wa-print><QrCode size={16} aria-hidden="true"/>{t('printQr')}</Link>}</div>
    {today.month===12&&<nav className="wa-chips" aria-label={t('yearLabel')}>{[today.year,today.year+1].map(value=><Link key={value} href={`/admin/whatsapp?year=${value}`} className="admin-mini-button"
      aria-current={value===year?'page':undefined} data-wa-year={value}>{formatNumber(value,digits)}</Link>)}</nav>}
    {year>today.year&&<p className="notice-box" data-wa-ahead>{t('ahead',{year:shown})}</p>}
    {board.closed.map(row=><p key={row.place} className="notice-box" data-wa-closed={row.place}>{t('closed',{className:row.name,year:shown,count:formatNumber(row.count,digits)})} {canLink&&<OpenClass place={row.place} name={row.name} year={year}/>}</p>)}
    {board.unplaced.map(row=><p key={row.classId+row.missing} className="notice-box" data-wa-unplaced={row.missing}>{t(row.missing==='shift'?'unplaced':row.missing==='year'?'noYear':'noGroup',{className:row.name,count:formatNumber(row.count,digits),year:shown})} <Link href={row.missing==='shift'?`/admin/classes/${row.classId}`:row.missing==='year'?'/admin/classes#new-year':'/admin/students/groups'}>{t(row.missing==='shift'?'openClass':row.missing==='year'?'setYear':'setGroup')}</Link></p>)}
    {board.groups.length?<WhatsappGroups key={year} groups={board.groups} year={shown} labels={labels} digits={digits} canLink={!!canLink} canMark={!!canMark}
      notices={notices.map(row=>({id:String(row._id),title:row.title.bn,text:`*${row.title.bn}*\n\n${row.body.bn}`}))}/>:<p className="admin-empty">{t('noClass')}</p>}
  </>;
}
