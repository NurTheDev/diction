import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PublicPageHero } from '@/components/public/page-hero';
import { connectDB } from '@/lib/db';
import { safeImage } from '@/lib/safe-image';
import { formatDigits } from '@/lib/admin/format';
import { Alumni } from '@/models/Alumni';
import { publicAlternates } from '@/lib/seo/site-url';

/* Saving an entry refreshes it at once. */
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'alumni' });
  return { title: t('publicTitle'), description: t('publicDesc'), alternates: publicAlternates(locale,'alumni') };
}

type Row = { _id: unknown; name: string; batchYear: number; nowAt?: string; quote?: string; photoUrl?: string };

async function wall(): Promise<Row[]> {
  if (!process.env.MONGODB_URI) return [];
  try {
    await connectDB();
    return await Alumni.find({ published: true, consent: true }).sort({ batchYear: -1, order: 1, _id: 1 }).limit(300).select('name batchYear nowAt quote photoUrl').lean<Row[]>();
  } catch { return []; }
}

/** #34 · The public alumni wall: published entries with recorded consent only, newest batch first. */
export default async function AlumniWall({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [t, pages, rows] = await Promise.all([getTranslations({ locale, namespace: 'alumni' }), getTranslations({ locale, namespace: 'pages' }), wall()]);
  return <>
    <PublicPageHero scene="alumni" home={pages('home')} tag={t('tag')} title={t('publicTitle')} desc={t('publicDesc')} />
    <section className="content-section"><div className="wrap">
      {rows.length ? <ul className="alumni-wall" data-alumni-wall>{rows.map((r) => {
        const photo = safeImage(r.photoUrl || '');
        return <li key={String(r._id)} className="alumni-card">
          {photo ? <img src={photo} alt={r.name} loading="lazy" /> : <span className="alumni-initial" aria-hidden="true">{r.name.slice(0, 1)}</span>}
          <strong>{r.name}</strong>
          <span className="alumni-batch">{t('batchOf', { year: formatDigits(String(r.batchYear), locale === 'en' ? 'en' : 'bn') })}</span>
          {r.nowAt && <span className="alumni-now">{r.nowAt}</span>}
          {r.quote && <blockquote>{r.quote}</blockquote>}
        </li>;
      })}</ul> : <p className="admin-empty">{t('emptyPublic')}</p>}
    </div></section>
  </>;
}
