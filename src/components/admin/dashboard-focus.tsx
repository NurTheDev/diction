import {Link} from '@/i18n/navigation';
import {formatNumber,formatTime,type Digits} from '@/lib/admin/format';
import type {DailyOperations} from '@/lib/admin/daily-operations';
import type {DayNotice} from '@/lib/routine/read';
import {getTranslations} from 'next-intl/server';
import {CardRetry} from './card-retry';

// SMS provider returns a balance in taka. Less than this threshold needs attention.
const LOW_SMS_BALANCE_TAKA=100;
export function runningClasses(notice:DayNotice|null|undefined){
  return notice?.classes.filter(row=>row.dayType==='class'&&row.status!=='holiday'&&row.periods.length>0)||[];
}

export async function TodayClasses({notice,digits,language}:{notice:DayNotice|null|undefined;digits:Digits;language:'bn'|'en'}){
  const [t,c]=await Promise.all([getTranslations('adminRedesign.dashboard'),getTranslations('common')]);
  const classes=runningClasses(notice);
  return <section className="ov-panel db-focus" aria-labelledby="db-classes-title">
    <div className="ov-panel-head"><h2 id="db-classes-title">{t('todayClasses')}</h2><Link href="/admin/routine/daily" className="ov-link">{t('viewRoutine')}</Link></div>
    {notice===undefined?<div className="db-state" role="alert">{t('readError')} <CardRetry label={t('retry')}/></div>:
    classes.length?<ul className="db-rows">{classes.slice(0,4).map(row=><li key={`${row.classId}-${row.shift}`}><span><strong>{row.className}</strong><small>{row.shift}</small></span><span>{formatNumber(row.periods.length,digits)} {t('periods')}</span><span>{formatTime(`${notice!.date}T${row.periods[0].start}:00+06:00`,digits,language,key=>c(`dayPeriod.${key}`))}</span></li>)}</ul>:
    <p className="db-state">{t('noClasses')}</p>}
    {classes.length>4&&<Link href="/admin/routine/daily" className="ov-link">{t('viewAll')}</Link>}
  </section>;
}

export async function DashboardDues({data,digits,currency}:{data:DailyOperations;digits:Digits;currency:string}){
  const t=await getTranslations('adminRedesign.dashboard');
  const sms=data.sms.balance;
  return <section className="ov-panel db-focus" aria-labelledby="db-dues-title">
    <div className="ov-panel-head"><h2 id="db-dues-title">{t('dues')}</h2><Link href="/admin/students/dues" className="ov-link">{t('viewAll')}</Link></div>
    {data.dues.error?<div className="db-state" role="alert">{t('readError')} <CardRetry label={t('retry')}/></div>:
      <div className="db-dues"><strong>{currency}{formatNumber(data.dues.outstanding,digits)}</strong><span>{t('owingStudents',{count:formatNumber(data.dues.students,digits)})}</span></div>}
    <div className="db-mini"><span>{t('todayCash')}</span><strong>{data.cash.error?t('readError'):`${currency}${formatNumber(data.cash.total,digits)}`}</strong></div>
    <div className="db-mini" data-tone={sms.ok&&sms.balance<LOW_SMS_BALANCE_TAKA?'warn':'neutral'}><span>{t('smsBalance')}</span><strong>{sms.ok?`${currency}${formatNumber(sms.balance,digits)}`:t('readError')}</strong><Link href="/admin/sms" className="ov-link">{t('viewSms')}</Link></div>
    {(data.cash.error||!sms.ok)&&<div className="db-state" role="alert"><CardRetry label={t('retry')}/></div>}
  </section>;
}
