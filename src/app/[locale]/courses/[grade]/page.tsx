import { PageScene } from "@/components/public/page-scene";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { CourseExplorer } from "@/components/public/course-explorer";
import { JsonLd } from "@/components/public/json-ld";
import { formatDigits } from "@/lib/admin/format";
import { getPublicCourses } from "@/lib/content/course";
import { classPageJsonLd, gradeFromParam, gradeParam } from "@/lib/content/class-pages";
import { publicAlternates, siteOrigin } from "@/lib/seo/site-url";

/* Course edits refresh it at once; otherwise at most ten minutes old. */
export const revalidate = 600;

export async function generateMetadata({ params }: { params: Promise<{ locale: string; grade: string }> }): Promise<Metadata> {
  const { locale, grade: param } = await params;
  const grade = gradeFromParam(param);
  if (!grade) return { robots: { index: false } };
  const t = await getTranslations({ locale, namespace: "classPages" }), shown = formatDigits(grade, locale === "en" ? "en" : "bn");
  return {
    title: t("title", { grade: shown }),
    description: t("desc", { grade: shown }),
    alternates: publicAlternates(locale,`courses/${gradeParam(grade)}`),
    openGraph: {title:t("title", { grade: shown }),description:t("desc", { grade: shown }),
      url:`${siteOrigin()}/${locale}/courses/${gradeParam(grade)}`,images:['/brand/og.png']},
  };
}

/** #27 · "Class 8 at Diction": the published courses for one class, seats left, and the trial-class door. */
export default async function ClassPage({ params }: { params: Promise<{ locale: string; grade: string }> }) {
  const { locale, grade: param } = await params;
  const grade = gradeFromParam(param);
  if (!grade) notFound();
  const [t, data] = await Promise.all([getTranslations({ locale, namespace: "classPages" }), getPublicCourses(locale)]);
  const courses = data.courses.filter((c) => c.grade === grade);
  if (data.status === "ready" && !courses.length) notFound();
  const origin = siteOrigin(), shown = formatDigits(grade, locale === "en" ? "en" : "bn");
  return <>
    {origin && courses.length > 0 && <JsonLd data={classPageJsonLd({ origin, locale, grade, name: t("title", { grade: shown }), courses })} />}
    <section className="page-hero">
      <div className="wrap">
        <div className="page-hero-copy">
          <span className="section-tag">✦ &nbsp; {t("tag", { grade: shown })}</span>
          <h1>{t("title", { grade: shown })}</h1>
          <p>{t("desc", { grade: shown })}</p>
          <div className="class-page-actions">
            <Link className="button button-navy" href="/trial-class">{t("trial")}</Link>
            <Link className="button" href="/admission">{t("admission")}</Link>
          </div>
        </div>
      </div>
      <PageScene name="courses" mark={grade} />
    </section>
    <section className="content-section" data-class-page={grade}>
      <div className="wrap">
        <CourseExplorer status={data.status} courses={courses} initialGrade={grade} />
        <p className="class-page-all"><Link className="text-link" href={`/courses?grade=${grade}`}>{t("all")}</Link></p>
      </div>
    </section>
  </>;
}
