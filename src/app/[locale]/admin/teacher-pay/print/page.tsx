import {notFound} from 'next/navigation';
import {getLocale,getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {CenterPrintButton} from '@/components/admin/center-print-button';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDigits,formatNumber} from '@/lib/admin/format';
import {requireFeaturePage} from '@/lib/admin/guard';
import {dhakaDay} from '@/lib/admin/today';
import {clock12Word,type Language} from '@/lib/routine/time';
import {judgedClasses,paymentsOf,paySettings} from '@/lib/teacher-pay/data';
import {User} from '@/models/User';

export const dynamic='force-dynamic';
/** The centre's own "class count" sheet of a month, filled in from what was scanned. */
export default async function ClassSheet({searchParams}:{searchParams:Promise<{teacher?:string;month?:string}>}){
  const admin=await requireFeaturePage('teacherPay'),query=await searchParams,month=/^\d{4}-(?:0[1-9]|1[0-2])$/.test(query.month||'')?query.month!:dhakaDay().slice(0,7);
  const person=/^[a-f\d]{24}$/i.test(query.teacher||'')?await User.findOne({_id:query.teacher,role:'teacher'}).select('name phone').lean<{_id:unknown;name:string;phone?:string}|null>():null;
  if(!person)notFound();
  const id=String(person._id),[t,common,digits,locale]=await Promise.all([getTranslations('teacherPay'),getTranslations('common'),dashboardDigits(admin.id),getLocale()]);
  const language:Language=locale==='en'?'en':'bn',days=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate(),n=(value:number)=>formatNumber(value,digits);
  const [rows,payments,settings]=await Promise.all([judgedClasses(`${month}-01`,`${month}-${days}`,language,id),paymentsOf({teacher:id}),paySettings()]);
  const hourOf=(clock:string)=>Number(clock.slice(0,2)),usual=rows.filter(row=>!row.extra).map(row=>hourOf(row.start)),from=Math.min(8,...usual),to=Math.max(18,...usual),hours=Array.from({length:to-from+1},(_,at)=>from+at);
  const word=(clock:string)=>clock12Word(clock,digits),cell=(list:typeof rows)=>list.map(row=><span key={row.id} className={row.absent?'is-absent':''}>{row.absent?t('absent'):row.startedAt?`${word(row.startedAt)}–${row.endedAt?word(row.endedAt):'…'}`:''}{row.judged.pay===null?' ?':''}</span>);
  const taught=rows.filter(row=>row.startedAt),paid=rows.reduce((sum,row)=>sum+(row.judged.pay||0),0),waiting=taught.filter(row=>row.judged.pay===null).length;
  const signed=payments.find(row=>row.status==='valid'&&row.signature&&row.from<=`${month}-${days}`&&row.to>=`${month}-01`);
  const title=new Intl.DateTimeFormat(language==='bn'?'bn-BD':'en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-01T00:00:00Z`));
  return <><div className="admin-heading no-print"><div><Link href={`/admin/teacher-pay?tab=accounts&teacher=${id}&from=${month}-01&to=${month}-${days}`} className="text-link">← {person.name}</Link><h1>{t('printSheet')}</h1></div><CenterPrintButton/></div>
    <article className="tp-sheet theme-keep" data-class-sheet><h2>{common('brand')}</h2><div className="tp-sheet-head"><span>{t('teacher')}: <b>{person.name}</b></span><span>{t('mobile')}: <b>{formatDigits(person.phone||'',digits)}</b></span><span>{t('month')}: <b>{title}</b></span></div>
      <div className="tp-sheet-wrap"><table><thead><tr><th>{t('dateShort')}</th>{hours.map(hour=><th key={hour}>{word(`${String(hour).padStart(2,'0')}:00`)}–{word(`${String((hour+1)%24).padStart(2,'0')}:00`)}</th>)}<th>{t('extraClass')}</th><th>{t('total')}</th></tr></thead>
        <tbody>{Array.from({length:days},(_,at)=>{const day=`${month}-${String(at+1).padStart(2,'0')}`,mine=rows.filter(row=>row.day===day),count=mine.filter(row=>row.startedAt).length;
          return <tr key={day}><th scope="row">{n(at+1)}</th>{hours.map(hour=><td key={hour}>{cell(mine.filter(row=>!row.extra&&hourOf(row.start)===hour))}</td>)}<td>{cell(mine.filter(row=>row.extra))}</td><td><b>{count?n(count):''}</b></td></tr>})}</tbody></table></div>
      <p>{t('sheetRule',{early:n(10),streak:n(settings.streak||3)})}{waiting>0&&` ${t('sheetWaiting',{n:n(waiting)})}`}</p>
      <div className="tp-sheet-foot"><span>{t('accountant')}</span><span>{t('director')}</span><span>{/* eslint-disable-next-line @next/next/no-img-element */}
        {signed&&<img src={signed.signature} alt={t('sign.of',{name:person.name})}/>}{t('teacher')}</span><span>{t('totalClass')}: <b data-sheet-total={taught.length}>{n(taught.length)}</b> · <b>{common('currency')}{n(paid)}</b></span></div></article></>;
}
