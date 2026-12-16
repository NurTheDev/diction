import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getPortalUser } from '@/lib/portal-guard';
import { connectDB } from '@/lib/db';
import { ParentVideo } from '@/models/ParentVideo';
import { PortalHero } from '@/components/portal/learner';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** #52 · Parent's corner: short videos chosen by the office, embedded in YouTube's privacy mode. */
export default async function ParentVideos({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const user = await getPortalUser('parent');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/parent/videos`);
  const t = await getTranslations('parentVideos');
  await connectDB();
  const videos = await ParentVideo.find({ published: true }).sort({ order: 1, _id: 1 }).limit(60).select('title youtubeId note').lean<{ _id: unknown; title: string; youtubeId: string; note?: string }[]>();
  return <>
    <PortalHero title={t('parentTitle')} name={user.name} showAnchors={false} />
    <section className="portal-area"><div className="wrap portal-container">
      {videos.length ? <div className="parent-videos" data-parent-videos>{videos.map((v) => <article key={String(v._id)} className="portal-card parent-video">
        <div className="parent-video-frame">
          <iframe src={`https://www.youtube-nocookie.com/embed/${v.youtubeId}`} title={v.title} loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        </div>
        <h2>{v.title}</h2>
        {v.note && <p>{v.note}</p>}
      </article>)}</div> : <p className="admin-empty">{t('emptyParent')}</p>}
      <p className="admin-help"><Link className="text-link" href="/parent">{t('back')}</Link></p>
    </div></section>
  </>;
}
