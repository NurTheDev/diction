import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {NextIntlClientProvider} from 'next-intl';
import {getMessages,getTranslations} from 'next-intl/server';
import {ClassTap,SignMine} from '@/components/portal/class-tap';
import {PortalHero} from '@/components/portal/learner';
import {pickedMessages} from '@/i18n/client-namespaces';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDigits,formatNumber} from '@/lib/admin/format';
import {dhakaDay} from '@/lib/admin/today';
import {getPortalUser} from '@/lib/portal-guard';
import {writeTime} from '@/lib/routine/sheet-grid';
import {dayWord,shiftDate,type Language} from '@/lib/routine/time';
import {judgedClasses,paySettings,paymentsOf,plannedClasses} from '@/lib/teacher-pay/data';
import {makePass,readCode} from '@/lib/teacher-pay/place';
import {instant,paySum} from '@/lib/teacher-pay/rules';

export const metadata:Metadata={robots:{index:false,follow:false}};
export const dynamic='force-dynamic';

/** What the QR at the centre opens: the teacher's class of this hour with one button, and below it their own count and payments. */
export default async function ClassTime({params}:{params:Promise<{locale:string;code?:string[]}>}){
  const {locale,code}=await params,user=await getPortalUser('teacher'),scanned=code?.[0]||'';
  if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/class-time${/^[a-z0-9]{1,20}$/.test(scanned)?`/${scanned}`:''}`);
  const language:Language=locale==='en'?'en':'bn',now=new Date(),today=dhakaDay(now),month=`${today.slice(0,7)}-01`;
  const [t,common,digits,settings,planned,rows,payments,messages]=await Promise.all([getTranslations('teacherPay'),getTranslations('common'),dashboardDigits(user.id),paySettings(),plannedClasses(today,language),
    judgedClasses(shiftDate(month,-31),today,language,user.id,now),paymentsOf({teacher:user.id},12),getMessages()]);
  const via=scanned?readCode(scanned,settings,now.getTime()):null,pass=via?makePass(user.id,via,now.getTime()):'',askPlace=via==='wall'&&settings.checkPlace;
  const n=(value:number)=>formatNumber(value,digits),taka=(value:number)=>`${common('currency')}${n(value)}`,time=(clock:string)=>formatDigits(writeTime(clock),digits),day=(value:string)=>dayWord(value,digits,language);
  const mine=planned.filter(row=>row.teacher===user.id),held=rows.filter(row=>row.day===today),open=rows.filter(row=>!row.payment),sum=paySum(open);
  const list=[...mine.map(plan=>({start:plan.start,end:plan.end,name:plan.className,subject:plan.subject,row:held.find(row=>row.start===plan.start)||null})),
    ...held.filter(row=>!mine.some(plan=>plan.start===row.start)).map(row=>({start:row.start,end:row.end,name:row.className||t('extraClass'),subject:row.subject,row}))].sort((a,b)=>a.start.localeCompare(b.start));
  const canStart=(item:typeof list[number])=>!!item.end&&now.getTime()>=instant(today,item.start).getTime()-settings.earlyMinutes*60000&&now<instant(today,item.end)&&!item.row?.absent&&!item.row?.payment&&!item.row?.endedAt&&(!item.row?.startedAt||item.row.startScan?.ok===false);
  // Not in the first minutes: a second tap on "began" must not end the class.
  const canEnd=(item:typeof list[number])=>!!item.row?.facts.startedAt&&now.getTime()-item.row.facts.startedAt.getTime()>300000&&!item.row.payment&&(!item.row.endedAt||item.row.endScan?.ok===false);
  const busy=list.some(item=>canStart(item)||canEnd(item)||!!item.row?.startedAt&&!item.row.endedAt);
  return <><PortalHero title={t('phone.title')} name={user.name}/><section className="portal-area"><div className="wrap portal-container"><NextIntlClientProvider messages={pickedMessages(messages,['teacherPay'])}>
    {!via&&<p className={scanned?'notice-box notice-error':'notice-box'} role={scanned?'alert':undefined} data-scan-first>{t(scanned?'phone.oldCode':'phone.scanFirst')}</p>}
    <section className="portal-card portal-wide"><h2>{t('phone.today')}</h2>{list.length?<ul className="tp-list">{list.map(item=><li key={item.start} className="tp-line" data-my-class={item.start}>
      <div className="tp-line-main"><div className="tp-when"><strong>{time(item.start)}{item.end&&` – ${time(item.end)}`}</strong></div><div className="tp-what"><strong>{item.name}</strong><span>{item.subject}</span></div>
        <div className="tp-real">{item.row?.absent?t('absent'):item.row?.startedAt?<span>{time(item.row.startedAt)} – {item.row.endedAt?time(item.row.endedAt):'…'}</span>:<span className="tp-quiet">{t('notStarted')}</span>}
          {item.row?.judged.flags.includes('place')&&<b className="admin-badge pending" data-flag="place">{t('flag.place')}</b>}</div></div>
      {pass&&<ClassTap key="s" open={canStart(item)} pass={pass} act="start" id={item.start} label={t(item.row?.startedAt?'phone.again':'mark.start')} askPlace={askPlace}/>}
      {pass&&<ClassTap key="e" open={canEnd(item)} pass={pass} act="end" id={item.row?.id||''} label={t(item.row?.endedAt?'phone.again':'mark.end')} askPlace={askPlace}/>}</li>)}</ul>:<p className="portal-empty">{t('phone.none')}</p>}
      {pass&&<ClassTap open={!busy} pass={pass} act="extra" id="" label={t('phone.extra')} askPlace={askPlace}/>}
      {pass&&askPlace&&<p className="tp-quiet">{t('phone.privacy')}</p>}</section>
    <section className="portal-card portal-wide" data-my-sum><h2>{t('phone.account')}</h2><p>{t('phone.sum',{classes:n(sum.classes),amount:taka(sum.amount),waiting:n(sum.waiting)})}</p>
      <details className="tp-edit"><summary>{t('phone.list')}</summary><ul className="tp-changes">{rows.filter(row=>row.day>=month||!row.payment).toReversed().map(row=><li key={row.id}>{day(row.day)} · {time(row.start)} · {row.className||t('extraClass')} · {row.absent?t('absent'):row.startedAt?`${time(row.startedAt)}–${row.endedAt?time(row.endedAt):'…'}`:t('notStarted')} · {row.judged.pay===null?t('waiting'):taka(row.judged.pay)}{row.payment&&` · ${t('paid')}`}</li>)}</ul></details></section>
    {payments.some(row=>row.status==='valid')&&<section className="portal-card portal-wide"><h2>{t('payments')}</h2><ul className="tp-payments">{payments.filter(row=>row.status==='valid').map(row=><li key={row.id} className="tp-payment" data-my-payment={row.id}><div><strong>{taka(row.amount)}</strong><span>{day(row.paidOn)} · {t('classes',{n:n(row.classes)})}</span></div>
      {row.signedHow?<small>{t(`signed.${row.signedHow as 'paper'}`)}</small>:<><p>{t('phone.signHelp')}</p><SignMine id={row.id}/></>}</li>)}</ul></section>}
  </NextIntlClientProvider></div></section></>;
}
