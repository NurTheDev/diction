import {DayInput} from '@/components/admin/popover';
import { getTranslations } from 'next-intl/server';
import { AdminSectionTabs } from '@/components/admin/section-tabs';
import { Link } from '@/i18n/navigation';
import { addExpense, repeatExpenses, voidExpense } from '@/actions/center-expenses';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatDigits, formatNumber } from '@/lib/admin/format';
import { requireFeaturePage } from '@/lib/admin/guard';
import { monthNames, type MonthTable } from '@/lib/admin/months';
import { dhakaDay } from '@/lib/admin/today';
import { connectDB } from '@/lib/db';
import { loadMonthlyReport } from '@/lib/reports/collections-data';
import { profitSummary } from '@/lib/reports/profit';
import { featureAccess } from '@/lib/admin/individual-permissions';
import { missingRegularExpenses } from '@/lib/reports/regular-expenses';
import { CenterExpense, EXPENSE_CATEGORIES } from '@/models/CenterExpense';

export const dynamic = 'force-dynamic';

const num = (raw: string | undefined, min: number, max: number, fallback: number) => {
  const value = Number(String(raw || '').replace(/[\u09e6-\u09ef]/g, (c) => String(c.charCodeAt(0) - 0x09e6)));
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
};

type Row = { _id: unknown; paidOn: string; category: string; amount: number; payee?: string; note?: string; status: string; voidReason?: string; teacherPayment?: unknown };

/** Roadmap #7 · income (the monthly collection report's own total) minus money paid out = the month's profit. */
export default async function ProfitReport({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ year?: string; month?: string; saved?: string; repeated?: string; voided?: string; error?: string }>;
}) {
  const admin = await requireFeaturePage('reports');
  const [{ locale }, query, t, common, digits] = await Promise.all([params, searchParams, getTranslations('reports'), getTranslations('common'), dashboardDigits(admin.id)]);
  const today = dhakaDay();
  const year = num(query.year, 1900, 2200, Number(today.slice(0, 4)));
  const month = num(query.month, 1, 12, Number(today.slice(5, 7)));
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  await connectDB();
  const [{ matrix }, rows, regular] = await Promise.all([
    loadMonthlyReport({ year, month, locale }),
    CenterExpense.find({ paidOn: { $regex: `^${prefix}-` } }).sort({ paidOn: 1, _id: 1 }).limit(1000).lean<Row[]>(),
    prefix <= today.slice(0, 7) ? missingRegularExpenses(prefix) : [],
  ]);
  const mayWrite = featureAccess(admin.role, admin.featurePermissions, 'reports', 'write');
  const summary = profitSummary(matrix.grand, rows, year, month);
  const months = monthNames(common.raw('months') as MonthTable);
  const currency = common('currency');
  const money = (value: number) => `${value < 0 ? '−' : ''}${currency}${formatNumber(Math.abs(value), digits)}`;
  const defaultDay = today.startsWith(prefix) ? today : `${prefix}-01`;
  const notice = query.saved ? t('profit.saved') : query.repeated ? t('profit.repeated', { count: formatNumber(num(query.repeated, 0, 1000, 0), digits), n: num(query.repeated, 0, 1000, 0) }) : query.voided ? t('profit.voided') : query.error ? t(`profit.error.${query.error === 'reason' ? 'reason' : query.error === 'gone' ? 'gone' : query.error === 'teacher' ? 'teacher' : 'invalid'}`) : '';
  return (
    <><AdminSectionTabs section="reports" role={admin.role} pathname="/admin/reports/profit" />
      <div className="admin-heading"><div>
        <span className="section-tag">✦ {t('hub.title')}</span>
        <h1>{t('profit.title')}</h1>
        <p>{t('profit.desc')}</p>
      </div></div>

      <form method="get" className="report-filters monthly-filters">
        <label>{t('monthly.yearLabel')}<input className="admin-input" type="number" name="year" min={1900} max={2200} defaultValue={String(year)} /></label>
        <label>{t('monthly.monthLabel')}
          <select className="admin-input" name="month" defaultValue={String(month)}>
            {months.map((name, index) => <option key={index} value={String(index + 1)}>{name}</option>)}
          </select>
        </label>
        <button className="admin-mini-button monthly-apply" type="submit">{t('monthly.apply')}</button>
      </form>

      {notice && <p className={query.error ? 'notice-box is-error' : 'notice-box'} role="status" data-profit-notice>{notice}</p>}

      <section className="profit-cards" data-profit-summary>
        <div><span>{t('profit.income')}</span><strong data-profit-income={summary.income}>{money(summary.income)}</strong></div>
        <div><span>{t('profit.expenses')}</span><strong data-profit-expenses={summary.expenses}>{money(summary.expenses)}</strong></div>
        <div className={summary.profit < 0 ? 'is-loss' : ''}><span>{summary.profit < 0 ? t('profit.loss') : t('profit.profit')}</span><strong data-profit-net={summary.profit}>{money(summary.profit)}</strong></div>
      </section>
      {summary.byCategory.length > 0 && (
        <ul className="monthly-types">
          {summary.byCategory.map((entry) => <li key={entry.category}>{t(`profit.cat.${entry.category}`)}: {money(entry.total)}</li>)}
        </ul>
      )}

      {mayWrite && <section className="admin-panel">
        <div className="admin-panel-body">
          <h2>{t('profit.addTitle')}</h2>
          <form action={addExpense} className="profit-form" data-expense-form>
            <label>{t('profit.date')}<DayInput name="paidOn" required max={today} defaultValue={defaultDay} /></label>
            <label>{t('profit.category')}
              <select className="admin-input" name="category" defaultValue="salary">
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`profit.cat.${c}`)}</option>)}
              </select>
            </label>
            <label>{t('profit.amount')}<input className="admin-input" name="amount" inputMode="numeric" required pattern={"[0-9\u09e6-\u09ef]+"} /></label>
            <label>{t('profit.payee')}<input className="admin-input" name="payee" maxLength={120} placeholder={t('profit.payeeHint')} /></label>
            <label>{t('profit.note')}<input className="admin-input" name="note" maxLength={500} /></label>
            <button className="button button-navy" type="submit">{t('profit.add')}</button>
          </form>
        </div>
      </section>}

      {mayWrite && regular.length > 0 && <section className="admin-panel" data-regular-expenses>
        <div className="admin-panel-body">
          <h2>{t('profit.repeatTitle')}</h2>
          <p className="admin-help">{t('profit.repeatHelp')}</p>
          <form action={repeatExpenses} className="profit-repeat">
            <ul>{regular.map((row) => <li key={row.id}>
              <label><input type="checkbox" name="pick" value={row.id} defaultChecked /><span>{t(`profit.cat.${row.category}`)}{row.payee && <strong> · {row.payee}</strong>}</span></label>
              <input className="admin-input" name={`amount-${row.id}`} inputMode="numeric" required pattern={"[0-9\u09e6-\u09ef]+"} defaultValue={formatDigits(String(row.amount), digits)} aria-label={`${t('profit.amount')}: ${row.payee || t(`profit.cat.${row.category}`)}`} />
            </li>)}</ul>
            <label>{t('profit.date')}<DayInput name="paidOn" required min={`${prefix}-01`} max={today.startsWith(prefix) ? today : `${prefix}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`} defaultValue={defaultDay} /></label>
            <button className="button button-navy" type="submit">{t('profit.repeatButton')}</button>
          </form>
        </div>
      </section>}

      <section className="admin-panel">
        <div className="admin-panel-body">
          <h2>{t('profit.listTitle')}</h2>
          {rows.length ? (
            <div className="admin-table-wrap">
              <table className="admin-table expense-table" data-expense-table>
                <thead><tr><th>{t('profit.date')}</th><th>{t('profit.category')}</th><th>{t('profit.payee')}</th><th>{t('profit.note')}</th><th>{t('profit.amount')}</th><th /></tr></thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={String(row._id)} className={row.status === 'void' ? 'is-void' : ''}>
                      <td data-label={t('profit.date')}>{formatNumber(Number(row.paidOn.slice(8, 10)), digits)}</td>
                      <td data-label={t('profit.category')}>{t(`profit.cat.${(EXPENSE_CATEGORIES as readonly string[]).includes(row.category) ? row.category : 'other'}`)}</td>
                      <td data-label={t('profit.payee')}>{row.payee}</td>
                      <td data-label={t('profit.note')}>{row.note}</td>
                      <td data-label={t('profit.amount')} className="expense-amount">{money(row.amount)}</td>
                      <td>{row.status === 'void'
                        ? <small>{t('profit.voidedLabel')}: {row.voidReason}</small>
                        : row.teacherPayment ? <Link className="text-link" href="/admin/teacher-pay?tab=accounts">{t('profit.teacherPay')}</Link>
                        : mayWrite && <form action={voidExpense} className="profit-void">
                            <input type="hidden" name="id" value={String(row._id)} />
                            <input type="hidden" name="month" value={prefix} />
                            <input className="admin-input" name="reason" required maxLength={500} placeholder={t('profit.voidReason')} aria-label={t('profit.voidReason')} />
                            <button className="admin-mini-button" type="submit">{t('profit.void')}</button>
                          </form>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="admin-empty">{t('profit.empty')}</div>}
        </div>
      </section>
    </>
  );
}
