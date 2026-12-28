import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import {
  ArrowRight,
  Bot,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AssistantStarters } from "@/components/public/assistant-starters";
import { PublicPageHero } from "@/components/public/page-hero";
import { PublicAssistant } from "@/components/public/public-assistant";
import { Link } from "@/i18n/navigation";
import { publicAiReady } from "@/lib/ai";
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
    namespace: "publicPages.assistant",
  });
  return {
    title: pub("title"),
    description: pub("tagline"),
    alternates: publicAlternates(locale,'study-buddy'),
  };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { locale } = await params;
  const pub = await getTranslations("publicPages.assistant");
  const pages = await getTranslations("pages");
  const enabled = publicAiReady();
  const { q } = await searchParams;

  return (
    <>
      <PublicPageHero
        tag={pub("tagline")}
        title={pub("title")}
        desc={pub("hero")}
        home={pages("home")}
        mainIcon={Bot}
        topIcon={Sparkles}
        bottomIcon={ShieldCheck}
      />
      <section className="content-section ai-hub-section">
        <div className="wrap ai-hub">
          <div className="ai-hub-main">
            <PublicAssistant locale={locale} enabled={enabled} ask={enabled && typeof q === "string" ? q.trim().slice(0, 300) : ""} />
          </div>

          <aside className="ai-hub-aside">
            <section className="ai-panel ai-starters-panel">
              <div className="ai-panel-head">
                <span className="ai-panel-icon" aria-hidden="true">
                  <Sparkles size={18} />
                </span>
                <h2>{pub("startersTitle")}</h2>
              </div>
              <p>{pub("startersHint")}</p>
              <AssistantStarters enabled={enabled} />
            </section>

            <section className="ai-panel ai-alt-panel">
              <div className="ai-panel-head">
                <span className="ai-panel-icon is-green" aria-hidden="true">
                  <BookOpen size={18} />
                </span>
                <h2>{pub("alternativesTitle")}</h2>
              </div>
              <p>{pub("alternativesHint")}</p>
              <div className="ai-alt-links">
                <Link href="/practice-tests" className="ai-alt-link">
                  <span className="ai-alt-icon" aria-hidden="true">
                    <ClipboardCheck size={18} />
                  </span>
                  <span>
                    <strong>{pub("practiceLink")}</strong>
                    <small>{pub("practiceDesc")}</small>
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link href="/lecture-sheets" className="ai-alt-link">
                  <span className="ai-alt-icon" aria-hidden="true">
                    <FileText size={18} />
                  </span>
                  <span>
                    <strong>{pub("sheetsLink")}</strong>
                    <small>{pub("sheetsDesc")}</small>
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </section>

            <section className="ai-panel ai-guide-panel">
              <h2>{pub("guideTitle")}</h2>
              <ul>
                <li>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{pub("guide1")}</span>
                </li>
                <li>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{pub("guide2")}</span>
                </li>
                <li>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{pub("guide3")}</span>
                </li>
              </ul>
            </section>
          </aside>
        </div>
      </section>
    </>
  );
}
