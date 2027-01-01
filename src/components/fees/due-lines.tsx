import {getTranslations} from 'next-intl/server';
import {formatDate,formatMonth,formatNumber} from '@/lib/admin/format';
import {splitDues} from '@/lib/portal/parent-home-dues';

type Digits='bn'|'en';
/** What a family owes, in two sentences: what is late, and what can still be paid in time. Same words on every family screen. */
export async function DueLines({dues,digits,language,monthsText}:{dues:Parameters<typeof splitDues>[0];digits:Digits;language:Digits;monthsText?:(months:string[])=>string}){
  const [t,common]=await Promise.all([getTranslations('portalBriefing'),getTranslations('common')]);
  const {overdue,months,notYet}=splitDues(dues);
  const money=(amount:number)=>`${common('currency')}${formatNumber(amount,digits)}`;
  return <>
    {overdue>0&&<span className="due-line" data-due-late={overdue}>{t('duesLate',{amount:money(overdue),months:monthsText?monthsText(months):months.map(month=>formatMonth(month,digits,language)).join(', ')})}</span>}
    {notYet&&<span className="due-line" data-due-pay-by={notYet.payBy}>{t('duesPayBy',{amount:money(notYet.due),month:formatMonth(notYet.monthKey,digits,language),day:formatDate(notYet.payBy,digits,language)})}</span>}
  </>;
}
