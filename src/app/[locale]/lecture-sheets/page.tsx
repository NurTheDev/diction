import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import {
  ArrowRight,
  BookOpen,
  FileText,
  GraduationCap,
} from "lucide-react";
import { PublicPageHero } from "@/components/public/page-hero";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/admin/format";
import { getPublicSheets } from "@/lib/content/public-sheets";
import { publicAlternates } from "@/lib/seo/site-url";
import {
  sheetClassLabel,
  sheetFileSize,
  sheetSubjectLabel,
} from "@/lib/content/sheet-meta";

/* Cached for an hour; publishing, editing and the Recycle Bin refresh it at once. */
export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const pub = await getTranslations({ locale, namespace: "publicPages.sheets" });
  return {
    title: pub("title"),
    description: pub("tagline"),
    alternates: publicAlternates(locale,'lecture-sheets'),
  };
}

export default async function Sheets({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const bn = locale === "bn";
  const digits = bn ? "bn" : "en";
  const items = await getPublicSheets();
  const pub = await getTranslations("publicPages.sheets");
  const pages = await getTranslations("pages");
  const subjects = pages.raw("subjects") as string[];

  return (
    <>
      <PublicPageHero
        tag={pub("tagline")}
        title={pub("title")}
        desc={pub("hero")}
        home={pages("home")}
        mainIcon={FileText}
        topIcon={BookOpen}
        bottomIcon={GraduationCap}
      />
      <section className="content-section">
        <div className="wrap">
          {items.length ? (
            <>
              <div className="sheet-toolbar">
                <span className="sheet-count">
                  {pub("countLabel", {
                    count: formatNumber(items.length, digits),
                  })}
                </span>
                <span className="sheet-format-note">{pub("note")}</span>
              </div>
              <div className="sheet-list">
                {items.map((i) => {
                  const classLabel = sheetClassLabel(
                    i.className,
                    locale,
                    pub("classPrefix"),
                  );
                  const subjectLabel = sheetSubjectLabel(i.subject, subjects);
                  const size = sheetFileSize(i.bytes, locale);
                  const title = bn ? i.title.bn : i.title.en || i.title.bn;
                  const description = bn
                    ? i.description.bn
                    : i.description.en || i.description.bn;
                  return (
                    <article className="public-card sheet-card" key={i.slug}>
                      <div className="sheet-card-top">
                        <span className="sheet-file-badge" aria-hidden="true">
                          <FileText size={22} />
                          <small>PDF</small>
                        </span>
                        <div className="sheet-badges">
                          {classLabel && (
                            <span className="sheet-pill is-class">
                              {classLabel}
                            </span>
                          )}
                          {subjectLabel && (
                            <span className="sheet-pill is-subject">
                              {subjectLabel}
                            </span>
                          )}
                        </div>
                      </div>
                      <h2>
                        <Link href={`/lecture-sheets/${i.slug}`}>{title}</Link>
                      </h2>
                      {description && <p>{description}</p>}
                      <div className="sheet-card-foot">
                        <span className="sheet-size">
                          {size ? pub(size.unit, { size: size.value }) : "PDF"}
                        </span>
                        <Link
                          href={`/lecture-sheets/${i.slug}`}
                          className="text-link">
                          {pub("view")}
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="empty-state">
              <div className="empty-icon">
                <FileText size={27} />
              </div>
              <h2>{pub("title")}</h2>
              <p>{pub("empty")}</p>
              <Link href="/practice-tests" className="button button-navy">
                {pub("practiceCta")}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
