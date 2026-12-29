import { PageScene } from "@/components/public/page-scene";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { PdfPreview } from "@/components/public/pdf-preview";
import { Link } from "@/i18n/navigation";
import { getPublicSheet } from "@/lib/content/public-sheets";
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
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  try {
    const i = await getPublicSheet(slug);
    if (!i) return { title: "Not found", robots: { index: false } };
    const title = locale === "bn" ? i.title.bn : i.title.en || i.title.bn,
      description =
        (locale === "bn"
          ? i.description.bn
          : i.description.en || i.description.bn) || title;
    return {
      title,
      description,
      openGraph: { title, description },
      alternates: publicAlternates(locale,`lecture-sheets/${slug}`),
    };
  } catch {
    return { robots: { index: false } };
  }
}

export default async function Sheet({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const bn = locale === "bn";
  const i = await getPublicSheet(slug);
  if (!i) notFound();
  const pub = await getTranslations("publicPages.sheets");
  const pages = await getTranslations("pages");
  const subjects = pages.raw("subjects") as string[];
  const classLabel = sheetClassLabel(i.className, locale, pub("classPrefix"));
  const subjectLabel = sheetSubjectLabel(i.subject, subjects);
  const size = sheetFileSize(i.bytes, locale);
  const title = bn ? i.title.bn : i.title.en || i.title.bn;
  const description = bn
    ? i.description.bn
    : i.description.en || i.description.bn;

  return (
    <section className="content-section page-ground">
      <div className="wrap sheet-detail">
        <Link href="/lecture-sheets" className="text-link sheet-back">
          <ArrowLeft size={15} aria-hidden="true" />
          {pub("backToSheets")}
        </Link>
        <div className="sheet-detail-head">
          <div className="sheet-badges">
            {classLabel && (
              <span className="sheet-pill is-class">{classLabel}</span>
            )}
            {subjectLabel && (
              <span className="sheet-pill is-subject">{subjectLabel}</span>
            )}
            {size && (
              <span className="sheet-pill">
                PDF · {pub(size.unit, { size: size.value })}
              </span>
            )}
          </div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
          <div>
            <a
              className="button button-red"
              href={`/api/public-sheets/${slug}`}
              target="_blank"
              rel="noopener noreferrer">
              <FileText size={17} aria-hidden="true" />
              {pub("openPdf")}
            </a>
          </div>
        </div>
        <PdfPreview locale={locale} url={`/api/public-sheets/${slug}`} />
        <p className="sheet-detail-note">{pub("note")}</p>
      </div>
      <PageScene name="lecture-sheets" />
    </section>
  );
}
