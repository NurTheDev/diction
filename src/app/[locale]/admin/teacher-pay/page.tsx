import {getLocale,getTranslations} from 'next-intl/server';
import {cookies} from 'next/headers';
import {Link} from '@/i18n/navigation';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import {DayInput} from '@/components/admin/popover';
import {FormBox} from '@/components/admin/form-box';
import {ClassLine} from '@/components/admin/teacher-pay/class-line';
import {PaymentCard} from '@/components/admin/teacher-pay/payment-card';
import {PlaceButton} from '@/components/admin/teacher-pay/place-button';
import {deviceAction,newWallCodeAction,payTeacherAction,restoreClassAction,saveClassAction,saveSettingsAction,setPlaceAction,setRateAction} from '@/actions/teacher-pay';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDigits,formatNumber} from '@/lib/admin/format';
import {requireFeaturePage} from '@/lib/admin/guard';
import {featureAccess} from '@/lib/admin/individual-permissions';
import {dhakaDay} from '@/lib/admin/today';
import {teacherOptions} from '@/lib/routine/read';
import {dayHeading,dayWord,shiftDate,weekdayOf,type Language} from '@/lib/routine/time';
import {accounts,clockAt,dayBoard,judgedClasses,paySettings,paymentsOf,voidedClasses} from '@/lib/teacher-pay/data';
import {DEVICE_COOKIE} from '@/lib/teacher-pay/device';
import {paySum} from '@/lib/teacher-pay/rules';
import {deviceHash} from '@/lib/teacher-pay/write';
import {timeWord} from '@/components/admin/teacher-pay/class-line';
import {PAY_METHODS} from '@/models/TeacherPay';

export const dynamic='force-dynamic';
const DAY=/^\d{4}-\d{2}-\d{2}$/,TABS=['today','accounts','settings'] as const;
const GOOD=['ok','paidNow'],ANSWERS=['ok','paidNow','invalid','clash','gone','paid','noRate','reason','why','changed','nothing','future','spot','network'] as const;

/** Teachers paid by the class: the day, each teacher's account, and how it all works. */
export default async function TeacherPay({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const admin=await requireFeaturePage('teacherPay'),query=await searchParams;
  const [t,common,digits,locale]=await Promise.all([getTranslations('teacherPay'),getTranslations('common'),dashboardDigits(admin.id),getLocale()]);
  const language:Language=locale==='en'?'en':'bn',currency=common('currency'),write=featureAccess(admin.role,admin.featurePermissions,'teacherPay','write');
  const today=dhakaDay(),n=(value:number)=>formatNumber(value,digits),taka=(value:number)=>`${currency}${n(value)}`,dayText=(value:string)=>dayWord(value,digits,language);
  const tab=TABS.find(each=>each===query.tab)||'today',done=ANSWERS.find(each=>each===query.done),shared={write,digits,language,currency};
  const head=<><AdminSectionTabs section="classes" role={admin.role} pathname="/admin/teacher-pay"/>
    <div className="admin-heading"><div><h1>{t('title')}</h1><p>{t('intro')}</p></div>
      {write&&tab==='today'&&<Link href="/admin/teacher-pay?new=1" className="button button-navy" data-add-class>{t('addClass')}</Link>}</div>
    <nav className="tp-tabs" aria-label={t('title')}>{TABS.map(each=><Link key={each} href={`/admin/teacher-pay?tab=${each}`} aria-current={each===tab?'page':undefined} data-pay-tab={each}>{t(`tab.${each}`)}</Link>)}</nav>
    {done&&<p className={GOOD.includes(done)?'notice-box':'notice-box is-error'} role={GOOD.includes(done)?'status':'alert'} data-done={done}>{t(`done.${done}`)}</p>}</>;

  if(tab==='today'){
    const day=query.day&&DAY.test(query.day)?query.day:today,everyone=query.all==='1',here=(to:string)=>`/admin/teacher-pay?tab=today&day=${to}${everyone?'&all=1':''}`;
    const [board,people,settings]=await Promise.all([dayBoard(day,language,everyone),query.new?teacherOptions():[],paySettings()]);
    const waits=board.filter(item=>item.row&&item.row.judged.pay===null&&!item.row.judged.flags.includes('running')).length;
    const unready=settings.checkWifi&&!settings.devices.length||settings.checkPlace&&!settings.place||!settings.wallCode;
    return <>{head}
      {unready&&<p className="notice-box">{t('setupFirst')} <Link className="text-link" href="/admin/teacher-pay?tab=settings">{t('tab.settings')}</Link></p>}
      <nav className="tp-days" aria-label={t('tab.today')}><Link className="admin-mini-button" href={here(shiftDate(day,-1))}>← {t('before')}</Link><strong data-board-day={day}>{dayHeading(day,digits,language)}</strong>
        {day<today&&<Link className="admin-mini-button" href={here(shiftDate(day,1))}>{t('after')} →</Link>}{day!==today&&<Link className="admin-mini-button" href={here(today)}>{t('tab.today')}</Link>}
        <Link className="text-link" href={`/admin/teacher-pay?tab=today&day=${day}${everyone?'':'&all=1'}`}>{t(everyone?'onlyRated':'everyone')}</Link></nav>
      {waits>0&&<p className="notice-box" data-board-waits={waits}>{t('waitsToday',{n:n(waits)})}</p>}
      {board.length?<ul className="tp-list">{board.map(item=><ClassLine key={`${item.teacher}${item.start}`} item={item} day={day} back={here(day)} {...shared}/>)}</ul>:<p className="admin-empty">{t('noClasses')}</p>}
      {write&&query.new&&<FormBox title={t('addClass')} help={t('addHelp')} closeHref={here(day)}><form action={saveClassAction} className="tp-form">
        <input type="hidden" name="back" value={here(day)}/><input type="hidden" name="extra" value="1"/>
        <label>{t('teacher')}<select className="admin-input" name="teacher" required defaultValue=""><option value="" disabled>{t('choose')}</option>{people.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>{t('day')}<DayInput name="day" required max={today} defaultValue={day}/></label>
        <label>{t('field.label')}<input className="admin-input" name="label" required maxLength={200}/></label>
        <label>{t('field.start')}<input className="admin-input" name="start" required placeholder={timeWord('16:00',digits)}/></label>
        <label>{t('field.end')}<input className="admin-input" name="end" placeholder={timeWord('16:50',digits)}/></label>
        <label>{t('field.startedAt')}<input className="admin-input" name="startedAt" placeholder={timeWord('16:05',digits)}/></label>
        <label>{t('field.endedAt')}<input className="admin-input" name="endedAt" placeholder={timeWord('16:50',digits)}/></label>
        <label>{t('field.pay')}<input className="admin-input" name="pay" inputMode="numeric" placeholder={t('byRules')}/></label>
        <button type="submit" className="button button-navy">{t('save')}</button></form></FormBox>}</>;
  }

  if(tab==='accounts'){
    const first=`${today.slice(0,7)}-01`,last=shiftDate(first,-1),week=shiftDate(today,-((weekdayOf(today)+1)%7));
    let from=query.from&&DAY.test(query.from)?query.from:first,to=query.to&&DAY.test(query.to)?query.to:today;
    if(from>to)[from,to]=[to,from];
    const teacher=query.teacher&&/^[a-f\d]{24}$/i.test(query.teacher)?query.teacher:'',link=(a:string,b:string,who=teacher)=>`/admin/teacher-pay?tab=accounts&from=${a}&to=${b}${who?`&teacher=${who}`:''}`,back=link(from,to);
    const pick=<form method="get" className="report-filters"><input type="hidden" name="tab" value="accounts"/>{teacher&&<input type="hidden" name="teacher" value={teacher}/>}
      <label>{t('from')}<DayInput name="from" required defaultValue={from}/></label><label>{t('to')}<DayInput name="to" required defaultValue={to}/></label><button type="submit" className="admin-mini-button">{t('show')}</button>
      <Link className="admin-mini-button" href={link(week,today)}>{t('thisWeek')}</Link><Link className="admin-mini-button" href={link(first,today)}>{t('thisMonth')}</Link><Link className="admin-mini-button" href={link(`${last.slice(0,7)}-01`,last)}>{t('lastMonth')}</Link></form>;
    const rateForm=(id:string,perClass:number|null,longClass:number|null,people?:{id:string;name:string}[])=><form action={setRateAction} className="tp-form" data-rate-form><input type="hidden" name="back" value={back}/>
      {people?<label>{t('teacher')}<select className="admin-input" name="teacher" required defaultValue=""><option value="" disabled>{t('choose')}</option>{people.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>:<input type="hidden" name="teacher" value={id}/>}
      <label>{t('field.perClass')}<input className="admin-input" name="perClass" required inputMode="numeric" defaultValue={perClass===null?'':formatDigits(String(perClass),digits)}/></label>
      <label>{t('field.longClass')}<input className="admin-input" name="longClass" inputMode="numeric" placeholder={t('sameRate')} defaultValue={longClass===null?'':formatDigits(String(longClass),digits)}/></label>
      {!people&&<label className="tp-check"><input type="checkbox" name="unpaid"/>{t('alsoUnpaid')}</label>}
      <button type="submit" className="button button-navy">{t('saveRate')}</button></form>;
    if(teacher){
      const [rows,list,payments,removed]=await Promise.all([judgedClasses(from,to,language,teacher),accounts(from,to,language),paymentsOf({teacher}),voidedClasses(teacher,from,to)]);
      const person=list.find(row=>row.id===teacher),name=person?.name||(await teacherOptions()).find(row=>row.id===teacher)?.name||'—',open=rows.filter(row=>!row.payment),sum=paySum(open);
      const month=from.slice(0,7);
      return <>{head}<div className="tp-person"><Link className="text-link" href={link(from,to,'').replace('&teacher=','')}>← {t('everybody')}</Link><h2 data-person>{name}</h2>
          <Link className="admin-mini-button" href={`/admin/teacher-pay/print?teacher=${teacher}&month=${month}`} data-print-sheet-link>{t('printSheet')}</Link></div>{pick}
        <section className="profit-cards" data-pay-sum><div><span>{t('sum.classes')}</span><strong data-sum-classes={sum.classes}>{n(sum.classes)}</strong></div><div><span>{t('sum.waiting')}</span><strong data-sum-waiting={sum.waiting}>{n(sum.waiting)}</strong></div>
          <div><span>{t('sum.absent')}</span><strong>{n(sum.absent)}</strong></div><div><span>{t('sum.amount')}</span><strong data-sum-amount={sum.amount}>{taka(sum.amount)}</strong></div></section>
        {!!person?.older&&<p className="notice-box">{t('older',{n:n(person.older)})} <Link className="text-link" href={link(person.olderFrom,to)}>{t('showAll')}</Link></p>}
        {write&&sum.amount>0&&<section className="admin-panel"><div className="admin-panel-body"><h2>{t('payTitle')}</h2><p className="admin-help">{t('payHelp')}</p>
          <form action={payTeacherAction} className="tp-form" data-pay-form><input type="hidden" name="back" value={back}/><input type="hidden" name="teacher" value={teacher}/><input type="hidden" name="from" value={from}/><input type="hidden" name="to" value={to}/><input type="hidden" name="expected" value={sum.amount}/>
            <label>{t('paidOn')}<DayInput name="paidOn" required max={today} defaultValue={today}/></label>
            <label>{t('how')}<select className="admin-input" name="method">{PAY_METHODS.map(each=><option key={each} value={each}>{t(`method.${each}`)}</option>)}</select></label>
            <label>{t('adjust')}<input className="admin-input" name="adjust" inputMode="text" placeholder={`${n(0)}`}/></label>
            <label>{t('adjustWhy')}<input className="admin-input" name="note" maxLength={300}/></label>
            <button type="submit" className="button button-navy">{t('pay',{amount:taka(sum.amount)})}</button></form></div></section>}
        <ul className="tp-list">{rows.map(row=><ClassLine key={row.id} item={{planned:null,row,teacher,teacherName:name,start:row.start,end:row.end}} day={row.day} back={back} showDay {...shared}/>)}</ul>{!rows.length&&<p className="admin-empty">{t('noClasses')}</p>}
        {removed.length>0&&<details className="tp-edit"><summary>{t('removed',{n:n(removed.length)})}</summary><ul className="tp-changes">{removed.map(row=><li key={row.id}>{dayText(row.day)} {timeWord(row.start,digits)} · {row.reason} {write&&<form action={restoreClassAction}><input type="hidden" name="back" value={back}/><input type="hidden" name="id" value={row.id}/><button type="submit" className="admin-mini-button">{t('restore')}</button></form>}</li>)}</ul></details>}
        {payments.length>0&&<section className="admin-panel"><div className="admin-panel-body"><h2>{t('payments')}</h2><ul className="tp-payments">{payments.map(item=><PaymentCard key={item.id} item={item} back={back} {...shared}/>)}</ul></div></section>}
        {write&&<section className="admin-panel"><div className="admin-panel-body"><h2>{t('rateTitle')}</h2><p className="admin-help">{t('rateHelp')}</p>{rateForm(teacher,person?.perClass??null,person?.longClass??null)}</div></section>}</>;
    }
    const [list,unsigned,people]=await Promise.all([accounts(from,to,language),paymentsOf({unsigned:true}),write?teacherOptions():[]]);
    const rated=new Set(list.filter(row=>row.perClass!==null).map(row=>row.id)),fresh=people.filter(row=>!rated.has(row.id));
    return <>{head}{pick}
      {unsigned.length>0&&<section className="admin-panel" data-unsigned-list><div className="admin-panel-body"><h2>{t('unsignedTitle',{n:n(unsigned.length)})}</h2><p className="admin-help">{t('unsignedHelp')}</p><ul className="tp-payments">{unsigned.map(item=><PaymentCard key={item.id} item={item} back={back} showName={unsigned.length===1} {...shared}/>)}</ul></div></section>}
      {list.length?<div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-accounts><thead><tr><th>{t('teacher')}</th><th>{t('field.perClass')}</th><th>{t('sum.classes')}</th><th>{t('sum.waiting')}</th><th>{t('sum.amount')}</th><th/></tr></thead>
        <tbody>{list.map(row=><tr key={row.id} data-account={row.id}><td data-label={t('teacher')}><Link className="text-link" href={link(from,to,row.id)}>{row.name}</Link></td>
          <td data-label={t('field.perClass')}>{row.perClass===null?t('flag.noRate'):taka(row.perClass)}{row.longClass!==null&&` / ${taka(row.longClass)}`}</td><td data-label={t('sum.classes')}>{n(row.sum.classes)}{row.older>0&&<small> {t('olderShort',{n:n(row.older)})}</small>}</td>
          <td data-label={t('sum.waiting')}>{row.sum.waiting?<b className="admin-badge pending">{n(row.sum.waiting)}</b>:n(0)}</td><td data-label={t('sum.amount')}><strong>{taka(row.sum.amount)}</strong></td>
          <td><Link className="admin-mini-button" href={link(from,to,row.id)} data-open-account>{t('open')}</Link></td></tr>)}</tbody></table></div>:<p className="admin-empty">{t('noRates')}</p>}
      {write&&fresh.length>0&&<section className="admin-panel"><div className="admin-panel-body"><h2>{t('addRate')}</h2><p className="admin-help">{t('rateHelp')}</p>{rateForm('',null,null,fresh)}</div></section>}</>;
  }

  const settings=await paySettings(),back='/admin/teacher-pay?tab=settings',mine=deviceHash((await cookies()).get(DEVICE_COOKIE)?.value),back_=<input type="hidden" name="back" value={back}/>;
  const number=(name:'lateMinutes'|'shortMinutes'|'longMinutes'|'streak'|'earlyMinutes'|'metres')=><label>{t(`rule.${name}`)}<input className="admin-input" name={name} required inputMode="numeric" defaultValue={formatDigits(String(settings[name]),digits)}/></label>;
  const check=(name:'checkWifi'|'checkPlace'|'screenOn')=><label className="tp-check"><input type="checkbox" name={name} defaultChecked={settings[name]}/>{t(`rule.${name}`)}</label>;
  return <>{head}<fieldset disabled={!write} className="tp-settings">
    <section className="admin-panel"><div className="admin-panel-body"><h2>{t('settings.qrTitle')}</h2><p className="admin-help">{t('settings.qrHelp')}</p><div className="tp-buttons">
      {settings.wallCode&&<Link className="button button-navy" href="/admin/teacher-pay/qr" data-qr-link>{t('settings.printQr')}</Link>}
      {settings.screenOn&&<Link className="admin-mini-button" href="/admin/teacher-pay/screen" data-screen-link>{t('settings.openScreen')}</Link>}
      <form action={newWallCodeAction}>{back_}<button type="submit" className={settings.wallCode?'admin-mini-button':'button button-navy'} data-new-code>{t(settings.wallCode?'settings.newCode':'settings.makeCode')}</button></form></div>
      {settings.wallCode&&<p className="tp-quiet">{t('settings.newCodeHelp')}</p>}</div></section>
    <section className="admin-panel"><div className="admin-panel-body"><h2>{t('settings.deviceTitle')}</h2><p className="admin-help">{t('settings.deviceHelp')}</p>
      <ul className="tp-changes" data-devices>{settings.devices.map(row=><li key={row.hash}>{row.hash===mine&&<b className="admin-badge">{t('settings.thisOne')}</b>} {row.ip} · {row.byName} · {t('settings.seen',{when:`${dayText(dhakaDay(row.seenAt))} ${timeWord(clockAt(row.seenAt),digits)}`})}
        <form action={deviceAction}>{back_}<input type="hidden" name="hash" value={row.hash}/><button type="submit" className="admin-mini-button">{t('settings.dropDevice')}</button></form></li>)}</ul>
      {!settings.devices.some(row=>row.hash===mine)&&<form action={deviceAction}>{back_}<button type="submit" className="button button-navy" data-add-device>{t('settings.addDevice')}</button></form>}</div></section>
    <section className="admin-panel"><div className="admin-panel-body"><h2>{t('settings.placeTitle')}</h2><p className="admin-help">{t('settings.placeHelp')}</p>
      {settings.place&&<p data-place><a className="text-link" href={`https://www.google.com/maps?q=${settings.place.lat},${settings.place.lng}`} target="_blank" rel="noreferrer">{formatDigits(`${settings.place.lat}, ${settings.place.lng}`,digits)}</a></p>}
      <form action={setPlaceAction} className="tp-inline">{back_}<PlaceButton/></form></div></section>
    <section className="admin-panel"><div className="admin-panel-body"><h2>{t('settings.rulesTitle')}</h2><form action={saveSettingsAction} className="tp-form">{back_}
      {number('lateMinutes')}{number('shortMinutes')}{number('streak')}{number('longMinutes')}{number('earlyMinutes')}{number('metres')}{check('checkWifi')}{check('checkPlace')}{check('screenOn')}
      <button type="submit" className="button button-navy" data-save-rules>{t('save')}</button></form></div></section></fieldset></>;
}
