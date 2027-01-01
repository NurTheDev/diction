import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {CalendarRange,Phone,Wallet} from 'lucide-react';
import {formatMonth,formatNumber} from '@/lib/admin/format';
import {DueLines} from './due-lines';
import {parentHomeRows,splitDues} from '@/lib/portal/parent-home-dues';
import type {FamilyBriefingData} from '@/lib/portal/family-briefing';
import {ParentCallbackButton} from '@/components/portal/parent-callback-button';
import {lastCompletedWeek} from '@/lib/portal/completed-week';

/** First actionable card on parent home. Amounts come from the same scoped statement as the fees page. */
export async function ParentHomeDues({locale,children,dues,phone,callbackPending}:{locale:string;children:readonly {id:string;name:string}[];dues:FamilyBriefingData|null;phone:string;callbackPending:boolean}){
  const [t,common]=await Promise.all([getTranslations('parentDuesHome'),getTranslations('common')]);
  const digits=locale==='en'?'en':'bn';
  const rows=parentHomeRows(children,dues?.children||[]);
  const money=(value:number)=>new Intl.NumberFormat(digits==='en'?'en-BD':'bn-BD').format(value);
  // Twelve month names fill a phone; past three, the count and the first month say the same.
  const monthsText=(months:string[])=>months.length>3
    ?t('monthsFrom',{count:formatNumber(months.length,digits),first:formatMonth(months[0],digits,digits)})
    :months.map(month=>formatMonth(month,digits,digits)).join(', ')||t('monthsUnavailable');
  return <section className="ph-panel parent-dues-home" data-parent-home-dues aria-labelledby="parent-dues-home-title">
    <h2 id="parent-dues-home-title">{t('title')}</h2>
    {rows.length? <ul>{rows.map(child=><li key={child.id} data-amount-known={child.outstanding!==null} data-owes={child.outstanding!==null&&splitDues({...child,outstanding:child.outstanding}).overdue>0}>
      <span className="parent-dues-child">{child.name}</span>
      <strong className="parent-dues-amount">{child.outstanding===null?t('unavailable'):
        child.outstanding>0?t('owed',{amount:`${common('currency')}${money(child.outstanding)}`}):t('clear')}</strong>
      {!!child.outstanding&&child.outstanding>0&&<span className="parent-dues-months"><DueLines dues={{...child,outstanding:child.outstanding}} digits={digits} language={digits} monthsText={monthsText}/></span>}
    </li>)}</ul>:<p>{t('noLinked')}</p>}
    <div className="parent-dues-actions">
      <Link className="is-main" href="/parent/fees"><Wallet size={18} aria-hidden="true"/>{t('details')}</Link>
      {rows.length>0&&<Link data-weekly-report-link href={`/parent/weekly?student=${rows[0].id}&week=${lastCompletedWeek().start}`}><CalendarRange size={18} aria-hidden="true"/>{t('weeklyReport')}</Link>}
      {phone&&<a href={`tel:${phone}`} data-office-phone><Phone size={18} aria-hidden="true"/>{t('callOffice')}</a>}
      <ParentCallbackButton pending={callbackPending}/>
    </div>
  </section>;
}
