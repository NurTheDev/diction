import Image from "next/image";
import { ArrowRight, BookOpen, Quote, Trophy } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { tidyCaption } from "@/lib/content/caption";
import type { PublicEditorial } from "@/lib/content/editorial";

/** What the owner published under Results. The picture is shown whole, because it is as often a wide poster as a face. */
export async function HomeSuccess({ toppers }: { toppers: PublicEditorial[] }) {
  if (!toppers.length) return null;
  const t = await getTranslations("homeStart.success");
  return (
    <section className="section home-success" aria-labelledby="home-success-title" data-home-success>
      <div className="wrap">
        <div className="section-head">
          <div className="section-tag">✦ &nbsp; {t("tag")}</div>
          <h2 id="home-success-title">{t("title")}</h2>
        </div>
        <ul>
          {toppers.slice(0, 4).map((one) => {
            const about = tidyCaption(one.title, one.summary);
            return (
              <li key={one.id}>
                <div className="success-photo">
                  {one.imageUrl ? (
                    <>
                      <span aria-hidden="true"><Image src={one.imageUrl} alt="" fill sizes="64px" /></span>
                      <Image src={one.imageUrl} alt="" fill sizes="(max-width: 600px) 90vw, 520px" />
                    </>
                  ) : <Trophy size={54} strokeWidth={1.4} aria-hidden="true" />}
                </div>
                <div className="success-copy">
                  {one.category && <span>{one.category}</span>}
                  <h3>{one.title}</h3>
                  {about && <p>{about}</p>}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="center-link">
          <Link className="text-link" href="/results">{t("all")} <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  );
}

/** What families and students said, in full: nothing here is shortened or made up. */
export async function HomeOpinions({ opinions }: { opinions: PublicEditorial[] }) {
  const shown = opinions.filter((one) => one.summary).slice(0, 3);
  if (!shown.length) return null;
  const t = await getTranslations("homeStart.opinions");
  return (
    <section className="section home-opinions" aria-labelledby="home-opinions-title" data-home-opinions>
      <div className="wrap">
        <div className="section-head">
          <div className="section-tag">✦ &nbsp; {t("tag")}</div>
          <h2 id="home-opinions-title">{t("title")}</h2>
        </div>
        <div className="opinion-row">
          {shown.map((one) => (
            <figure key={one.id}>
              <Quote size={34} aria-hidden="true" />
              <blockquote>{one.summary}</blockquote>
              <figcaption>
                {one.imageUrl && <span><Image src={one.imageUrl} alt="" fill sizes="48px" /></span>}
                <div><strong>{one.title}</strong>{one.category && <small>{one.category}</small>}</div>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The newest articles, each opening itself. */
export async function HomePosts({ posts }: { posts: PublicEditorial[] }) {
  if (!posts.length) return null;
  const t = await getTranslations("homeStart.posts");
  return (
    <section className="section home-posts" aria-labelledby="home-posts-title" data-home-posts>
      <div className="wrap">
        <header>
          <h2 id="home-posts-title">{t("title")}</h2>
          <Link className="text-link" href="/blog">{t("all")} <ArrowRight size={16} aria-hidden="true" /></Link>
        </header>
        <ul>
          {posts.slice(0, 3).map((post) => (
            <li key={post.id}>
              <Link href={`/blog/${post.slug}`}>
                <span className="post-photo">
                  {post.imageUrl ? <Image src={post.imageUrl} alt="" fill sizes="110px" /> : <BookOpen size={28} aria-hidden="true" />}
                </span>
                <span><strong>{post.title}</strong><small>{post.displayDate}</small></span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
