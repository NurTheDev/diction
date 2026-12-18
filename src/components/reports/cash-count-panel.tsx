import { getTranslations } from 'next-intl/server';
import { saveCashCount } from '@/actions/cash-count';
import { formatNumber } from '@/lib/admin/format';
import { latestCounts } from '@/lib/reports/cash-count';
import { dailyBreakdown, type PaymentRow } from '@/lib/reports/collections';
import { CenterCashCount } from '@/models/CenterCashCount';
import { User } from '@/models/User';

type Digits = Parameters<typeof formatNumber>[1];
type Count = { _id: unknown; operator: unknown; createdAt: Date; expected: number; counted: number; difference: number };

/** Roadmap #11 · the end-of-day drawer check on the daily report. Staff see their own count; admins see everyone's. */
export async function CashCountPanel({ user, rows, day, isToday, digits, currency, outcome }: {
  user: { id: string; role: string }; rows: PaymentRow[]; day: string; isToday: boolean; digits: Digits; currency: string; outcome?: string;
}) {
  const t = await getTranslations('reports.daily');
  const admin = user.role === 'admin' || user.role === 'superadmin';
  const mine = dailyBreakdown(rows, user.id);
  const stored = await CenterCashCount.find({ day, ...(admin ? {} : { operator: user.id }) }).sort({ createdAt: -1 }).limit(200).lean<Count[]>();
  const counts = latestCounts(stored.map((c) => ({ ...c, operator: String(c.operator) })));
  const names = new Map((await User.find({ _id: { $in: counts.map((c) => c.operator) } }).select('name').lean<{ _id: unknown; name: string }[]>()).map((u) => [String(u._id), u.name]));
  const money = (n: number) => `${currency}${formatNumber(n, digits)}`;
  const message = outcome === 'match' ? t('closeMatch') : outcome === 'saved' ? t('closeSaved') : outcome === 'invalid' ? t('closeInvalid') : '';
  if (!isToday && !counts.length) return null;
  return (
    <section className="admin-panel cash-count no-print" data-cash-count>
      <div className="admin-panel-body">
        {isToday && (
          <>
            <h2>{t('closeTitle')}</h2>
            <p data-cash-mine={mine.total}>{t('closeMine', { amount: money(mine.total), count: formatNumber(mine.count, digits) })}</p>
            {message && <p className={outcome === 'invalid' ? 'notice-box is-error' : 'notice-box'} role="status" data-cash-outcome={outcome}>{message}</p>}
            <form action={saveCashCount} className="profit-form">
              <label>{t('closeCounted')}<input className="admin-input" name="counted" inputMode="numeric" required pattern={"[0-9\u09e6-\u09ef]+"} /></label>
              <label>{t('closeNote')}<input className="admin-input" name="note" maxLength={500} /></label>
              <button className="button button-navy" type="submit">{t('closeSave')}</button>
            </form>
          </>
        )}
        {counts.length > 0 && (
          <>
            <h3>{t('countsTitle')}</h3>
            <div className="admin-table-wrap">
              <table className="admin-table expense-table" data-cash-counts>
                <thead><tr><th>{t('countWho')}</th><th>{t('countExpected')}</th><th>{t('countCounted')}</th><th>{t('countDiff')}</th></tr></thead>
                <tbody>
                  {counts.map((c) => (
                    <tr key={String(c._id)} className={c.difference ? 'cash-off' : ''}>
                      <td data-label={t('countWho')}>{names.get(c.operator) || '—'}</td>
                      <td data-label={t('countExpected')}>{money(c.expected)}</td>
                      <td data-label={t('countCounted')}>{money(c.counted)}</td>
                      <td data-label={t('countDiff')} data-cash-diff={c.difference}>
                        {c.difference === 0 ? t('countOk') : c.difference < 0 ? t('countShort', { amount: money(-c.difference) }) : t('countOver', { amount: money(c.difference) })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
