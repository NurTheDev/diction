import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {monthWord} from '@/components/admin/list-dates';
import {dhakaCalendar} from '@/lib/center/month-status';
import {formatDigits,formatNumber} from '@/lib/admin/format';
import type {MonthUnpaidRow} from '@/lib/center/this-month-unpaid';
import {PrintMonthList} from './print-month-list';

type Group={_id:unknown;name:{bn:string;en?:string};academicYear:number;shift?:string};
export async function MonthUnpaidList({groups,selected,rows,failed,locale,digits,teacher=false,now=new Date()}:{groups:Group[];selected?:Group;rows:MonthUnpaidRow[];failed:boolean;locale:string;digits:'bn'|'en';teacher?:boolean;now?:Date}){
  const t=await getTranslations('monthlyUnpaid');
  const label=(g:Group)=>(locale==='bn'?g.name.bn:g.name.en)||g.name.bn;
  const base=teacher?'/teacher/monthly-unpaid':'/admin/students/dues';
  const {month,year}=dhakaCalendar(now);
  return <section className="mu-page" data-month-unpaid>
    <nav className="mu-nav" aria-label={t('viewLabel')}>
      {!teacher&&<Link className="admin-mini-button" href="/admin/students/dues">{t('allDues')}</Link>}
      <strong>{t('title')}</strong>
    </nav>
    <h1>{t('title')} · {monthWord(year,month,digits,locale==='bn'?'bn':'en')}</h1>
    <p>{t('help')}</p>
    <form method="get" action={base} className="mu-controls">
      {!teacher&&<input type="hidden" name="view" value="month"/>}
      <label>{t('classLabel')} <select name="class" defaultValue={selected?String(selected._id):''} required>
        <option value="">{t('chooseClass')}</option>
        {groups.map(g=><option key={String(g._id)} value={String(g._id)}>{label(g)} · {formatNumber(g.academicYear,digits)} {g.shift||''}</option>)}
      </select></label>
      <button type="submit" className="admin-mini-button">{t('show')}</button>
      {selected&&!failed&&<PrintMonthList label={t('print')}/>}
    </form>
    {failed?<p role="alert">{t('failed')}</p>:selected?<>
      <div className="mu-print-head"><h2>{label(selected)} · {formatNumber(selected.academicYear,digits)} · {monthWord(year,month,digits,locale==='bn'?'bn':'en')}</h2><p>{t('printedOn', {date:new Intl.DateTimeFormat(locale==='bn'?'bn-BD':'en-GB',{timeZone:'Asia/Dhaka',dateStyle:'medium'}).format(now)})}</p></div>
      <p className="mu-count">{t('count',{count:formatNumber(rows.length,digits)})}</p>
      {rows.length?<table className="mu-table"><thead><tr><th scope="col">{t('tick')}</th><th scope="col">{t('student')}</th><th scope="col">{t('id')}</th><th scope="col">{t('fee')}</th><th scope="col">{t('paid')}</th><th scope="col">{t('remaining')}</th></tr></thead><tbody>
        {rows.map(({student,fee,paid,due})=><tr key={String(student._id)} data-month-unpaid-student={String(student._id)}><td><span className="mu-box" aria-label={t('blankBox')}/></td><th scope="row">{(locale==='bn'?student.name.bn:student.name.en)||student.name.bn}</th><td>{formatDigits(student.studentId,digits)}</td><td>{formatNumber(fee,digits)}</td><td>{formatNumber(paid,digits)}</td><td>{formatNumber(due,digits)}</td></tr>)}
      </tbody></table>:<p>{t('none')}</p>}
    </>:<p>{t('chooseHint')}</p>}
  </section>;
}
