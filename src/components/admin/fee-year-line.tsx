import {Link} from '@/i18n/navigation';
import {formatNumber,type Digits} from '@/lib/admin/format';
import type {YearMonthRow} from '@/lib/reports/year-summary';
import {getTranslations} from 'next-intl/server';

const MONTH_KEYS=['january','february','march','april','may','june','july','august','september','october','november','december'] as const;

type Station='paid'|'due'|'pending'|'upcoming'|'none';
/** A fee month's station: owed money past its due day wins; a month before its due day waits. */
export function stationOf(m:YearMonthRow):Station{
  if(!m.reached)return 'upcoming';
  if(m.expected===0)return 'none';
  if(m.outstanding-m.pending>0)return 'due';
  if(m.pending>0)return 'pending';
  return 'paid';
}

/** The dashboard's fee year: twelve fee months as stations on one line (Metro Line signature). */
export async function FeeYearLine({year,months,digits,currency}:{year:number;months:YearMonthRow[];digits:Digits;currency:string}){
  const [t,c]=await Promise.all([getTranslations('adminRedesign.dashboard'),getTranslations('common')]);
  const money=(n:number)=>`${currency}${formatNumber(n,digits)}`;
  const closed=months.filter(m=>m.reached&&m.expected>0&&stationOf(m)==='paid').length;
  return <section className="ov-panel fyl" aria-labelledby="fyl-title">
    <div className="ov-panel-head">
      <h2 id="fyl-title">{t('feeYear',{year:formatNumber(year,digits).replace(/[,،]/g,'')})}</h2>
      <span className="fyl-sum">{t('feeYearCleared',{count:formatNumber(closed,digits)})}</span>
      <Link href="/admin/reports/year" className="ov-link">{t('feeYearReport')}</Link>
    </div>
    <ol className="fyl-line">
      {months.map(m=>{
        const s=stationOf(m);
        const note=s==='due'?t('feeYearOwed',{amount:money(m.outstanding)})
          :s==='pending'?t('feeYearPending',{amount:money(m.pending)})
          :s==='paid'?money(m.collected)
          :s==='upcoming'&&m.collected>0?t('feeYearAdvance',{amount:money(m.collected)})
          :s==='upcoming'?t('feeYearUpcoming'):t('feeYearNone');
        return <li key={m.month} className="fyl-st" data-st={s}>
          <strong>{c(`monthsShort.${MONTH_KEYS[m.month-1]}`)}</strong>
          <small>{note}</small>
        </li>;
      })}
    </ol>
  </section>;
}
