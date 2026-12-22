import { PracticeExam } from "@/components/public/practice-exam";
import { practiceBySlug } from "@/lib/content/practice-tests";
import { sheetClassLabel } from "@/lib/content/sheet-meta";
import { publicAlternates, siteOrigin } from "@/lib/seo/site-url";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
/* Cached for an hour; publishing, editing and the Recycle Bin refresh it at once. */
export const revalidate = 3600;
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale:string; slug: string }>;
}): Promise<Metadata> {
  const { locale,slug } = await params;
  const test = await practiceBySlug(slug);
  if(!test)return {robots:{index:false,follow:false}};
  const t=await getTranslations({locale,namespace:'publicPages.practice'});
  const description=`${test.subject} · ${t('tagline')}`;
  return {title:test.title,description,alternates:publicAlternates(locale,`practice-tests/${slug}`),
    openGraph:{title:test.title,description,url:`${siteOrigin()}/${locale}/practice-tests/${slug}`,
      images:['/brand/og.png']}};
}
export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params,
    t = await practiceBySlug(slug);
  if (!t) notFound();
  return (
    <section className="content-section">
      <div className="wrap">
        <PracticeExam
          slug={slug}
          title={t.title}
          subject={t.subject}
          grade={sheetClassLabel(t.grade, locale, (await getTranslations("leads"))("colClass"))}
          questions={t.questions.map((q) => ({
            prompt: q.prompt,
            options: q.options,
          }))}
        />
      </div>
    </section>
  );
}
