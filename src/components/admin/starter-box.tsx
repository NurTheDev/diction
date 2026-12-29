import { getLocale, getTranslations } from 'next-intl/server';
import { Sparkles } from 'lucide-react';
import { formatNumber } from '@/lib/admin/format';
import { getAdmin } from '@/lib/admin/guard';
import { STARTER_KINDS, starterCounts, starterTotal } from '@/lib/content/starter';
import { StarterForm } from './starter-form';

/** Offers the ready-made articles, notices, tests and sheets until an administrator answers. Then it is gone. */
export async function StarterBox() {
  const counts = await getAdmin() && await starterCounts().catch(() => null);
  if (!counts || !starterTotal(counts)) return null;
  const [t, locale] = await Promise.all([getTranslations('adminPages.starter'), getLocale()]);
  const list = new Intl.ListFormat(locale).format(STARTER_KINDS.filter((kind) => counts[kind]).map((kind) => t(kind, { n: counts[kind], count: formatNumber(counts[kind], locale === 'en' ? 'en' : 'bn') })));
  return <section className="starter" data-starter>
    <span className="starter-icon" aria-hidden="true"><Sparkles size={20} /></span>
    <div className="starter-text"><h2>{t('title')}</h2><p>{t('text', { list })}</p></div>
    <StarterForm />
  </section>;
}
