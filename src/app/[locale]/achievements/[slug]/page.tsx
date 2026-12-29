import { PageScene } from "@/components/public/page-scene";
import { achievementDateBn } from "@/lib/achievement-date";
import { monthNames, type MonthTable } from "@/lib/admin/months";
import { getPublishedAchievement } from "@/lib/content/achievements";
import { publicAlternates, siteOrigin } from "@/lib/seo/site-url";
import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  await connection();
  const { locale, slug } = await params;
  try {
    const item = await getPublishedAchievement(slug);
    if (!item)
      return { title: "Not found", robots: { index: false, follow: false } };
    const title =
      locale === "en"
        ? `${item.nameEn} — ${item.titleEn}`
        : `${item.name} — ${item.title}`;
    const description = locale === "en" ? item.captionEn : item.caption;
    return {
      title,
      description,
      openGraph: {
        title,
        description,
        images: [{ url: `/api/achievement-image/${slug}` }],
      },
      alternates: publicAlternates(locale,`achievements/${slug}`),
    };
  } catch {
    return { robots: { index: false, follow: false } };
  }
}
export default async function AchievementPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  await connection();
  const { locale, slug } = await params;
  let item;
  try {
    item = await getPublishedAchievement(slug);
  } catch {
    throw new Error("Achievement is temporarily unavailable");
  }
  if (!item) notFound();
  const origin = siteOrigin();
  const pub = await getTranslations("publicPages.achievements");
  const common = await getTranslations("common");
  const monthWords = monthNames(
    (await common.raw("months")) as MonthTable | undefined,
  );
  const url = `${origin}/${locale}/achievements/${slug}`;
  const bn = locale === "bn";
  const displayName = bn ? item.name : item.nameEn,
    displayTitle = bn ? item.title : item.titleEn,
    displayCaption = bn ? item.caption : item.captionEn;
  return (
    <section className="content-section page-ground">
      <article className="wrap achievement-one">
        <Link className="text-link" href="/achievements">
          <ArrowLeft size={15} aria-hidden="true" /> {pub("title")}
        </Link>
        <h1>{displayTitle}</h1>
        <p>
          {displayName} · {bn ? achievementDateBn(item.date, monthWords) : item.date}
        </p>
        <img src={`/api/achievement-image/${slug}`} alt={`${displayName} — ${displayTitle}`} />
        {displayCaption && <p>{displayCaption}</p>}
        <p className="achievement-share">
          <a className="button" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
            {pub("shareFacebook")}
          </a>
          <a className="button" href={`https://wa.me/?text=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
            {pub("shareWhatsApp")}
          </a>
        </p>
      </article>
      <PageScene name="results" />
    </section>
  );
}
