import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ArrowRight, Award, GraduationCap, Trophy } from "lucide-react";
import { PublicPageHero } from "@/components/public/page-hero";
import { Link } from "@/i18n/navigation";
import { achievementDateBn } from "@/lib/achievement-date";
import { monthNames, type MonthTable } from "@/lib/admin/months";
import { listPublishedAchievements } from "@/lib/content/achievements";
import { publicAlternates } from "@/lib/seo/site-url";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const pub = await getTranslations({
    locale,
    namespace: "publicPages.achievements",
  });
  return {
    title: pub("title"),
    description: pub("hero"),
    alternates: publicAlternates(locale,'achievements'),
  };
}

export default async function Achievements({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  await connection();
  const { locale } = await params;
  const bn = locale === "bn";
  const items = await listPublishedAchievements();
  const pub = await getTranslations("publicPages.achievements");
  const pages = await getTranslations("pages");
  const common = await getTranslations("common");
  const months = monthNames(common.raw("months") as MonthTable);

  return (
    <>
      <PublicPageHero
        tag={pub("tag")}
        title={pub("title")}
        desc={pub("hero")}
        home={pages("home")}
        mainIcon={Trophy}
        topIcon={Award}
        bottomIcon={GraduationCap}
      />
      <section className="content-section">
        <div className="wrap">
          {items.length ? (
            <div className="public-card-grid achievement-grid">
              {items.map((item) => {
                const name = bn ? item.name : item.nameEn;
                const title = bn ? item.title : item.titleEn;
                const date = item.date
                  ? bn
                    ? achievementDateBn(item.date, months)
                    : item.date
                  : "";
                return (
                  <article className="public-card achievement-card" key={item.slug}>
                    <Link
                      href={`/achievements/${item.slug}`}
                      className="achievement-thumb"
                      tabIndex={-1}
                      aria-hidden="true">
                      {/* Exported achievement art keeps its full frame — never crop the student's photo. */}
                      <img
                        src={`/api/achievement-image/${item.slug}`}
                        alt=""
                        loading="lazy"
                      />
                    </Link>
                    <div className="achievement-card-body">
                      {date && <span className="card-kicker">{date}</span>}
                      <h2>
                        <Link href={`/achievements/${item.slug}`}>{title}</Link>
                      </h2>
                      <p className="achievement-student">{name}</p>
                      <Link
                        href={`/achievements/${item.slug}`}
                        className="text-link">
                        {pub("view")} <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-icon">
                <Trophy size={27} />
              </div>
              <h2>{pub("title")}</h2>
              <p>{pub("empty")}</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
