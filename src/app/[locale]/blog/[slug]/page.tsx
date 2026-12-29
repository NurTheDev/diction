import { PageScene } from "@/components/public/page-scene";
import { BlogVideo } from "@/components/editorial/blog-video";
import { Share } from "@/components/editorial/share";
import { Link } from "@/i18n/navigation";
import { publicBlogBySlug, publicEditorial } from "@/lib/content/editorial";
import { getPublicSheet } from "@/lib/content/public-sheets";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import Image from "next/image";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/public/json-ld";
import { publicAlternates, siteOrigin } from "@/lib/seo/site-url";
/* Cached for an hour; publishing, editing and the Recycle Bin refresh it at once. */
export const revalidate = 3600;
export async function generateStaticParams() {
  return (await publicEditorial("blog", "en")).map((p) => ({ slug: p.slug }));
}
const article = publicBlogBySlug;
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const post = await article(locale, slug);
  if (!post) return { robots: { index: false, follow: false } };
  return {
    title: post.title,
    description: post.summary,
    openGraph: {
      title: post.title,
      description: post.summary,
      url: `${siteOrigin()}/${locale}/blog/${slug}`,
      type: 'article',
      ...(post.imageUrl ? { images: [post.imageUrl] } : {images:['/brand/og.png']}),
    },
    alternates: publicAlternates(locale,`blog/${slug}`),
    twitter: {card:'summary_large_image',title:post.title,description:post.summary,
      images:[post.imageUrl||'/brand/og.png']},
  };
}
export default async function BlogArticle({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const post = await article(locale, slug);
  if (!post) notFound();
  const sheet = post.sheetSlug ? await getPublicSheet(post.sheetSlug) : null;
  const p = await getTranslations("pages");
  const t = await getTranslations("editorial");
  const pub = await getTranslations("publicPages.blog");
  const origin = siteOrigin();
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: post.title,
          description: post.summary || undefined,
          datePublished: new Date(post.createdAt).toISOString(),
          inLanguage: locale,
          ...(post.imageUrl ? { image: post.imageUrl } : {}),
          ...(origin ? { url: `${origin}/${locale}/blog/${slug}`, publisher: { "@id": `${origin}/#organization` } } : {}),
        }}
      />
      <section className="page-hero">
        <div className="wrap">
          <div className="page-hero-copy">
          <Link className="text-link" href="/blog">
            <ArrowLeft size={15} />
            {p("blogTag")}
          </Link>
          <h1>{post.title}</h1>
          <p>{post.summary}</p>
          <div className="editorial-meta">
            {t("date")}:{" "}
            {new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
              dateStyle: "medium",
              timeZone: "Asia/Dhaka",
            }).format(new Date(post.createdAt))}
          </div>
          </div>
        </div>
        <PageScene name="blog" />
      </section>
      <section className="content-section">
        <div className="wrap" style={{ maxWidth: 850 }}>
          {post.imageUrl && (
            <div className="story-image" style={{ marginBottom: 30 }}>
              <Image
                src={post.imageUrl}
                alt={post.title}
                fill
                sizes="(max-width:800px) 100vw, 850px"
              />
            </div>
          )}
          <article
            className="article-body"
            dangerouslySetInnerHTML={{ __html: post.body }}
          />
          {post.extraImages.length > 0 && (
            <section className="blog-resource">
              <h2>{pub("images")}</h2>
              <div className="blog-image-grid">
                {post.extraImages.map((url, i) => (
                  <figure key={`${url}-${i}`}>
                    <img
                      src={url}
                      alt={`${post.title} — ${pub("imageAlt")} ${i + 1}`}
                      loading="lazy"
                    />
                  </figure>
                ))}
              </div>
            </section>
          )}
          {post.videoId && <BlogVideo id={post.videoId} />}
          {sheet && (
            <section className="blog-resource">
              <h2>{pub("sheet")}</h2>
              <p>
                {locale === "bn"
                  ? sheet.title.bn
                  : sheet.title.en || sheet.title.bn}
              </p>
              <Link
                className="button button-navy"
                href={`/lecture-sheets/${sheet.slug}`}>
                {pub("sheetCta")}
              </Link>
            </section>
          )}
          <div className="form-actions">
            <Link className="text-link" href="/blog">
              <ArrowLeft size={15} />
              {p("blogTag")}
            </Link>
            <Share />
          </div>
        </div>
      </section>
    </>
  );
}
