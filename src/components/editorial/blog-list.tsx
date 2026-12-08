"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ArrowRight, BookOpen, Search } from "lucide-react";
import type { PublicEditorial } from "@/lib/content/editorial";

export function BlogList({ posts }: { posts: PublicEditorial[] }) {
  const t = useTranslations("editorial");
  const p = useTranslations("pages");
  const locale = useLocale();
  const digits = (n: number) =>
    new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en", {
      useGrouping: false,
    }).format(n);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");
  const [page, setPage] = useState(1);
  const categories = [...new Set(posts.map((x) => x.category).filter(Boolean))];
  const tags = [...new Set(posts.flatMap((x) => x.tags))];
  const filtered = useMemo(
    () =>
      posts.filter(
        (x) =>
          (!category || x.category === category) &&
          (!tag || x.tags.includes(tag)) &&
          `${x.title} ${x.summary} ${x.tags.join(" ")}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      ),
    [posts, query, category, tag],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 9));
  const currentPage = Math.min(page, pages);

  return (
    <>
      {posts.length > 0 && (
        <div className="editorial-filters">
          <div className="search-box">
            <Search size={19} />
            <input
              aria-label={p("search")}
              placeholder={p("searchPlaceholder")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {categories.length > 0 && (
            <select
              aria-label={t("category")}
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}>
              <option value="">{t("allCategories")}</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          {tags.length > 0 && (
            <select
              aria-label={t("tag")}
              value={tag}
              onChange={(e) => {
                setTag(e.target.value);
                setPage(1);
              }}>
              <option value="">{t("allTags")}</option>
              {tags.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </div>
      )}
      {filtered.length ? (
        <>
          <div className="editorial-grid">
            {filtered
              .slice((currentPage - 1) * 9, currentPage * 9)
              .map((post) => (
                <article className="editorial-card" key={post.id}>
                  {post.imageUrl ? (
                    <div className="editorial-image">
                      <Image
                        src={post.imageUrl}
                        alt=""
                        fill
                        sizes="(max-width:660px) 100vw, (max-width:1020px) 50vw, 33vw"
                      />
                    </div>
                  ) : (
                    <div className="editorial-placeholder">
                      <BookOpen size={30} />
                    </div>
                  )}
                  <div className="editorial-card-body">
                    <span className="card-kicker">
                      {post.category || t("latest")}
                    </span>
                    <h2>{post.title}</h2>
                    <p>{post.summary}</p>
                    <div className="editorial-meta">{post.displayDate}</div>
                    <Link href={`/blog/${post.slug}`} className="text-link">
                      {t("readArticle")} <ArrowRight size={15} />
                    </Link>
                  </div>
                </article>
              ))}
          </div>
          {pages > 1 && (
            <div className="editorial-pagination">
              <button
                className="admin-mini-button"
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}>
                {t("previous")}
              </button>
              <span>
                {digits(currentPage)} / {digits(pages)}
              </span>
              <button
                className="admin-mini-button"
                disabled={currentPage >= pages}
                onClick={() => setPage(currentPage + 1)}>
                {t("next")}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <BookOpen size={27} />
          </div>
          <h2>{posts.length ? t("noMatches") : p("coming")}</h2>
          <p>{posts.length ? "" : p("blogEmpty")}</p>
        </div>
      )}
    </>
  );
}
