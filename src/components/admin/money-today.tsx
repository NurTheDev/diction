import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { formatNumber } from '@/lib/admin/format';
import { loadMoneyToday } from '@/lib/admin/money-today';
import { CardRetry } from './card-retry';

type Digits = Parameters<typeof formatNumber>[1];

/** Roadmap #37 · today's cash, this month's income, expenses and profit, and the drawer counts, in one card. */
export async function MoneyTodayCard({ locale, digits, currency }: { locale: string; digits: Digits; currency: string }) {
  const t = await getTranslations('adminRedesign.dashboard');
  const money = (n: number) => `${n < 0 ? '\u2212' : ''}${currency}${formatNumber(Math.abs(n), digits)}`;
  let data;
  try { data = await loadMoneyToday(locale); } catch (error) {
    console.error('[dashboard] money today failed:', (error as Error).message);
    return <section className="ov-panel db-state" role="alert">{t('readError')} <CardRetry label={t('retry')} /></section>;
  }
  const d = data.drawers;
  return (
    <section className="ov-panel db-focus" aria-labelledby="db-money-today" data-money-today>
      <div className="ov-panel-head"><h2 id="db-money-today">{t('moneyTitle')}</h2><Link href="/admin/reports/profit" className="ov-link">{t('moneyOpen')}</Link></div>
      <div className="db-mini"><span>{t('moneyToday', { count: formatNumber(data.todayReceipts, digits) })}</span><strong data-money-today-total={data.todayTotal}>{money(data.todayTotal)}</strong></div>
      <div className="db-mini"><span>{t('moneyIncome')}</span><strong>{money(data.income)}</strong></div>
      <div className="db-mini"><span>{t('moneyExpenses')}</span><strong>{money(data.expenses)}</strong></div>
      <div className="db-mini" data-tone={data.profit < 0 ? 'warn' : 'neutral'}><span>{data.profit < 0 ? t('moneyLoss') : t('moneyProfit')}</span><strong data-money-profit={data.profit}>{money(data.profit)}</strong></div>
      {d.took > 0 && (
        <div className="db-mini" data-tone={d.off || d.waiting ? 'warn' : 'neutral'}>
          <span>{t('moneyDrawers', { counted: formatNumber(d.counted, digits), took: formatNumber(d.took, digits) })}{d.off ? ` \u00b7 ${t('moneyDrawersOff', { count: formatNumber(d.off, digits) })}` : ''}</span>
          <Link href="/admin/reports/daily" className="ov-link">{t('moneyDaily')}</Link>
        </div>
      )}
    </section>
  );
}
