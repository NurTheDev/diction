import {shownShift} from '@/lib/classes/class-shared';
import {Link} from '@/i18n/navigation';
import {formatNumber,formatTime,type Digits} from '@/lib/admin/format';
import type {DayNotice} from '@/lib/routine/read';
import {getTranslations} from 'next-intl/server';
import {CardRetry} from '@/components/admin/card-retry';

export function runningClasses(notice:DayNotice|null|undefined){
  return notice?.classes.filter(row=>row.dayType==='class'&&row.status!=='holiday'&&row.periods.length>0)||[];
}

export async function TodayClasses({notice,digits,language}:{notice:DayNotice|null|undefined;digits:Digits;language:'bn'|'en'}){
  const [t,c]=await Promise.all([getTranslations('adminRedesign.dashboard'),getTranslations('common')]);
  const classes=runningClasses(notice);
  return <section className="ov-panel db-focus" aria-labelledby="db-classes-title">
    <div className="ov-panel-head"><h2 id="db-classes-title">{t('todayClasses')}</h2><Link href="/admin/routine/daily" className="ov-link">{t('viewRoutine')}</Link></div>
    {notice===undefined?<div className="db-state" role="alert">{t('readError')} <CardRetry label={t('retry')}/></div>:
    classes.length?<ul className="db-rows">{classes.slice(0,4).map(row=><li key={`${row.classId}-${row.shift}`}><span><strong>{row.className}</strong><small>{shownShift(row.shift)}</small></span><span>{formatNumber(row.periods.length,digits)} {t('periods')}</span><span>{formatTime(`${notice!.date}T${row.periods[0].start}:00+06:00`,digits,language,key=>c(`dayPeriod.${key}`))}</span></li>)}</ul>:
    <p className="db-state">{t('noClasses')}</p>}
    {classes.length>4&&<Link href="/admin/routine/daily" className="ov-link">{t('viewAll')}</Link>}
  </section>;
}
