import {getTranslations} from 'next-intl/server';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import {PrintButton} from '@/components/exams/print-button';
import {Link} from '@/i18n/navigation';
import {requireFeaturePage} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDigits,formatNumber} from '@/lib/admin/format';
import {monthNames,type MonthTable} from '@/lib/admin/months';
import {connectDB} from '@/lib/db';
import {loadMonthlyReport} from '@/lib/reports/collections-data';
import {completedMonth,ownerMonthEndSummary,previousCompletedMonth} from '@/lib/reports/owner-month-end';
import type {MonthEndRow} from '@/lib/center/month-end-snapshot';
import {CenterExpense} from '@/models/CenterExpense';
import {CenterMonthEndDue} from '@/models/CenterMonthEndDue';

export const dynamic='force-dynamic';

type Saved={capturedAt:Date;year:number;month:number;total:number;rows:(Omit<MonthEndRow,'student'|'classGroup'>&{student:unknown;classGroup:unknown})[]};
type Expense={category:string;amount:number;status:string;paidOn:string};

/** Owner's one-page month-end read: frozen dues, live historic cash/expense ledgers. */
export default async function MonthEndReport({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{year?:string;month?:string}>}){
 const admin=await requireFeaturePage('reports');
 const [{locale},query,t,common,digits]=await Promise.all([params,searchParams,getTranslations('reports.monthEnd'),getTranslations('common'),dashboardDigits(admin.id)]);
 const previous=previousCompletedMonth();
 const parsed={year:Number(query.year),month:Number(query.month)};
 const chosen=completedMonth(parsed.year,parsed.month)?parsed:previous;
 const {year,month}=chosen,prefix=`${year}-${String(month).padStart(2,'0')}`;
 await connectDB();
 const [{matrix},expenseRows,saved]=await Promise.all([
  loadMonthlyReport({year,month,locale}),
  CenterExpense.find({paidOn:{$regex:`^${prefix}-`}}).select('paidOn category amount status').limit(5001).lean<Expense[]>(),
  CenterMonthEndDue.findOne({year,month}).select('capturedAt year month total rows').lean<Saved|null>(),
 ]);
 if(expenseRows.length>5000)throw Error('MONTH_END_TOO_MANY_EXPENSES');
 const snapshot=saved?{total:saved.total,rows:saved.rows.map(row=>({...row,student:String(row.student),classGroup:String(row.classGroup)}))}:null;
 const report=ownerMonthEndSummary(matrix,expenseRows,snapshot,year,month);
 const monthNamesList=monthNames(common.raw('months') as MonthTable),monthLabel=`${monthNamesList[month-1]} ${formatNumber(year,digits)}`;
 const money=(amount:number)=>`${amount<0?'−':''}${common('currency')}${formatNumber(Math.abs(amount),digits)}`;
 const captured=saved?new Intl.DateTimeFormat(locale==='bn'?'bn-BD':'en-GB',{timeZone:'Asia/Dhaka',dateStyle:'long',timeStyle:'short'}).format(saved.capturedAt):'';
 return <><AdminSectionTabs section="reports" role={admin.role} pathname="/admin/reports/month-end"/>
  <div className="owner-month-end" data-owner-month-end>
   <div className="report-toolbar owner-month-end-tools"><Link className="admin-mini-button" href="/admin/reports">{t('back')}</Link><PrintButton label={t('print')}/></div>
   <form method="get" className="report-filters monthly-filters">
    <label>{t('year')}<input className="admin-input" type="number" name="year" min="1900" max="2200" defaultValue={String(year)}/></label>
    <label>{t('month')}<select className="admin-input" name="month" defaultValue={String(month)}>
     {monthNamesList.map((name,i)=><option key={i} value={i+1}>{name}</option>)}
    </select></label>
    <button className="admin-mini-button" type="submit">{t('show')}</button>
   </form>
   <article className="owner-month-end-sheet report-print" data-print-sheet>
    <header><small>{t('brand')}</small><h1>{t('title')} — {monthLabel}</h1><p>{t('description')}</p></header>
    <div className="owner-month-end-metrics">
     <div><span>{t('income')}</span><strong data-month-end-income={report.money.income}>{money(report.money.income)}</strong></div>
     <div><span>{t('expenses')}</span><strong data-month-end-expenses={report.money.expenses}>{money(report.money.expenses)}</strong></div>
     <div><span>{report.money.profit<0?t('loss'):t('profit')}</span><strong data-month-end-profit={report.money.profit}>{money(report.money.profit)}</strong></div>
    </div>
    <section className="owner-month-end-dues"><h2>{t('duesTitle')}</h2>
     <p>{t('monthlyCash')}: <strong data-month-end-monthly-cash={report.monthlyCash}>{money(report.monthlyCash)}</strong></p>
     {saved?<><p>{t('stillOwed')}: <strong data-month-end-owed={report.stillOwed}>{money(report.stillOwed!)}</strong></p>
       <p className="owner-month-end-note" data-month-end-captured>{t('captured',{time:captured})}</p></>
      :<p className="owner-month-end-missing" data-month-end-missing role="note">{t('missing')}</p>}
     <p className="owner-month-end-note">{t('comparisonNote')}</p>
    </section>
    <section><h2>{t('familiesTitle')}</h2>
     {!saved?<p>{t('familiesMissing')}</p>:report.families.length?
      <ol className="owner-month-end-families" data-month-end-families>
       {report.families.map(family=><li key={family.key}><div><strong>{family.members.map(m=>m.nameBn).join(' · ')}</strong>
        <small>{family.phone?formatDigits(family.phone,digits):t('noPhone')} · {family.members.map(m=>formatDigits(m.studentId,digits)).join(' · ')}</small></div>
        <strong>{money(family.total)}</strong></li>)}
      </ol>:<p>{t('noDues')}</p>}
    </section>
    <footer className="owner-month-end-note">{t('footer')}</footer>
   </article>
  </div>
 </>;
}
