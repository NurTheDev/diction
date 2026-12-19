import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {formatMonth} from '@/lib/admin/format';
import {parentHomeRows} from '@/lib/portal/parent-home-dues';
import type {FamilyBriefingData} from '@/lib/portal/family-briefing';
import {ParentCallbackButton} from '@/components/portal/parent-callback-button';
import {lastCompletedWeek,weeklyReportPath} from '@/lib/portal/completed-week';

/** First actionable card on parent home. Amounts come from the same scoped statement as the fees page. */
export async function ParentHomeDues({locale,children,dues,phone,callbackPending}:{locale:string;children:readonly {id:string;name:string}[];dues:FamilyBriefingData|null;phone:string;callbackPending:boolean}){
  const [t,common]=await Promise.all([getTranslations('parentDuesHome'),getTranslations('common')]);
  const digits=locale==='en'?'en':'bn';
  const rows=parentHomeRows(children,dues?.children||[]);
  const money=(value:number)=>new Intl.NumberFormat(digits==='en'?'en-BD':'bn-BD').format(value);
  return <section className="parent-dues-home wrap" data-parent-home-dues aria-labelledby="parent-dues-home-title">
    <div className="parent-dues-home-card">
      <h2 id="parent-dues-home-title">{t('title')}</h2>
      {rows.length? <ul>{rows.map(child=><li key={child.id} data-amount-known={child.outstanding!==null}>
        <strong className="parent-dues-child">{child.name}</strong>
        {child.outstanding===null?<strong className="parent-dues-amount">{t('unavailable')}</strong>:
          child.outstanding>0?<><strong className="parent-dues-amount">{t('owed',{amount:`${common('currency')}${money(child.outstanding)}`})}</strong>
            <span>{child.dueMonths.map(month=>formatMonth(month,digits,digits)).join(', ')||t('monthsUnavailable')}</span></>:
          <strong className="parent-dues-amount">{t('clear')}</strong>}
      </li>)}</ul>:<p>{t('noLinked')}</p>}
      <div className="parent-dues-actions"><Link href="/parent/fees">{t('details')}</Link>
        {rows.length>0&&<Link data-weekly-report-link href={weeklyReportPath(locale,'parent',rows[0].id,lastCompletedWeek().start)}>{t('weeklyReport')}</Link>}
        {phone&&<a href={`tel:${phone}`} data-office-phone>{t('callOffice',{phone})}</a>}</div>
      <ParentCallbackButton pending={callbackPending}/>
    </div>
  </section>;
}
