import { PageScene } from '@/components/public/page-scene';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { formatNumber } from '@/lib/admin/format';
import { checkRateLimit } from '@/lib/rate-limit';
import { verifyReceipt, type ReceiptCheck } from '@/lib/center/receipt-verify';

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };
export const dynamic = 'force-dynamic';

/** Roadmap #8 · anyone holding a receipt can check it is genuine with the code printed on it. */
export default async function VerifyReceipt({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ receipt?: string; code?: string }>;
}) {
  const [{ locale }, query, t] = await Promise.all([params, searchParams, getTranslations('verifyReceipt')]);
  const lang = locale === 'en' ? 'en' : 'bn';
  const receipt = String(query.receipt || '').slice(0, 120), code = String(query.code || '').slice(0, 20);
  let result: ReceiptCheck | 'busy' | null = null;
  if (receipt && code) result = (await checkRateLimit('receipt-verify', 20)) ? await verifyReceipt(receipt, code, lang) : 'busy';
  return (
    <section className="plain page-ground">
      <div className="login-box" data-verify-receipt>
        <h1>{t('title')}</h1>
        <p>{t('desc')}</p>
        <form method="get" className="verify-form">
          <label>{t('receipt')}<input className="lgn-input" name="receipt" required maxLength={120} defaultValue={receipt} inputMode="numeric" /></label>
          <label>{t('code')}<input className="lgn-input" name="code" required maxLength={20} defaultValue={code} placeholder="ABCD-EFGH" autoCapitalize="characters" /></label>
          <button className="button button-navy" type="submit">{t('check')}</button>
        </form>
        {result === 'busy' && <p className="notice-box" role="status">{t('busy')}</p>}
        {result && result !== 'busy' && result.state === 'unknown' && <p className="notice-box verify-bad" role="status" data-verify="unknown">{t('unknown')}</p>}
        {result && result !== 'busy' && result.state !== 'unknown' && (
          <div className={`notice-box ${result.state === 'void' ? 'verify-bad' : 'verify-good'}`} role="status" data-verify={result.state}>
            <strong>{result.state === 'void' ? t('void') : t('genuine')}</strong>
            <p>{result.familyCount && result.familyCount > 1 ? t('familyDetails', { count: formatNumber(result.familyCount, lang), date: result.paidOn, amount: formatNumber(result.total, lang) }) : t('details', { name: result.firstName, className: result.className, date: result.paidOn, amount: formatNumber(result.total, lang) })}</p>
          </div>
        )}
      </div>
      <PageScene name="receipt" />
    </section>
  );
}
