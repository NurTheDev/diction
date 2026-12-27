import { BlogList } from "@/components/editorial/blog-list";
import { ChannelVideos } from "@/components/editorial/channel-videos";
import { Gallery } from "@/components/editorial/gallery";
import { VideoList } from "@/components/editorial/video-list";
import { AvailabilityNotice } from "@/components/forms/availability-notice";
import { ContactForm } from "@/components/forms/contact-form";
import { CourseExplorer } from "@/components/public/course-explorer";
import { TeacherGrid } from "@/components/public/teacher-grid";
import { Link } from "@/i18n/navigation";
import { achievementWorkflowEnabled } from "@/lib/achievement-flags";
import { getPublicCourses } from "@/lib/content/course";
import { COURSE_REGULAR_GRADES, COURSE_SPECIAL_GRADES } from "@/lib/content/course-catalog";
import { publicEditorial } from "@/lib/content/editorial";
import { getPublicFaculty } from "@/lib/content/faculty";
import { getPublicSettings } from "@/lib/content/settings";
import { getPublicFacilities } from "@/lib/content/site-content";
import { intakeEnabled } from "@/lib/service-status";
import { subjectValues } from "@/lib/subjects";
import { channelVideos } from "@/lib/youtube-channel";
import type { EditorialKind } from "@/types/editorial";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Facebook,
  GraduationCap,
  MapPin,
  MessageCircle,
  Phone,
  Target,
  Trophy,
  Youtube,
} from "lucide-react";
import type { Metadata } from "next";
import { publicAlternates, siteOrigin } from "@/lib/seo/site-url";
import { getTranslations, setRequestLocale } from "next-intl/server";
import Image from "next/image";
import { notFound } from "next/navigation";
import { connection } from "next/server";

const publicPages = [
  "about",
  "courses",
  "teachers",
  "facilities",
  "contact",
  "demo-classes",
  "blog",
  "gallery",
  "notices",
  "results",
  "privacy",
  "terms",
] as const;
export const revalidate = 3600;
export function generateStaticParams() {
  return publicPages.map((slug) => ({ slug }));
}
const pending = [
  "register",
  "forgot-password",
  "admin",
  "teacher",
  "parent",
  "dashboard",
];
type PublicSlug = (typeof publicPages)[number];
const keys: Record<PublicSlug, { tag: string; title: string; desc?: string }> =
  {
    about: { tag: "aboutTag", title: "aboutTitle", desc: "aboutDesc" },
    courses: { tag: "coursesTag", title: "coursesTitle", desc: "coursesDesc" },
    teachers: {
      tag: "teachersTag",
      title: "teachersTitle",
      desc: "teachersDesc",
    },
    facilities: {
      tag: "facilitiesTag",
      title: "facilitiesTitle",
      desc: "facilitiesDesc",
    },
    contact: { tag: "contactTag", title: "contactTitle", desc: "contactDesc" },
    "demo-classes": { tag: "demoTag", title: "demoTitle", desc: "demoDesc" },
    blog: { tag: "blogTag", title: "blogTitle", desc: "blogDesc" },
    gallery: { tag: "galleryTag", title: "galleryTitle", desc: "galleryDesc" },
    notices: { tag: "noticesTag", title: "noticesTitle", desc: "noticesDesc" },
    results: { tag: "resultsTag", title: "resultsTitle", desc: "resultsDesc" },
    privacy: { tag: "eyebrow", title: "privacyTitle" },
    terms: { tag: "eyebrow", title: "termsTitle" },
  };
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}): Promise<Metadata> {
  const { slug, locale } = await params;
  if (!publicPages.includes(slug as PublicSlug)) return {};
  const t = await getTranslations({ locale, namespace: "pages" });
  const page = keys[slug as PublicSlug];
  return {
    title: t(page.title),
    description: page.desc ? t(page.desc) : undefined,
    alternates: publicAlternates(locale,slug),
    openGraph: {title:t(page.title),description:page.desc?t(page.desc):undefined,
      url:`${siteOrigin()}/${locale}/${slug}`,type:'website',images:['/brand/og.png']},
    twitter: {card:'summary_large_image',title:t(page.title),
      description:page.desc?t(page.desc):undefined,images:['/brand/og.png']},
  };
}
function PageHero({
  tag,
  title,
  desc,
  home,
}: {
  tag: string;
  title: string;
  desc?: string;
  home: string;
}) {
  return (
    <section className="page-hero page-hero-illustrated">
      <div className="wrap">
        <nav className="breadcrumbs" aria-label={`${home} / ${tag}`}>
          <Link href="/">{home}</Link>
          <ChevronRight size={13} aria-hidden="true" />
          <span aria-current="page">{tag}</span>
        </nav>
        <div className="page-hero-copy">
          <span className="section-tag">✦ &nbsp; {tag}</span>
          <h1>{title}</h1>
          {desc && <p>{desc}</p>}
        </div>
        <div className="page-hero-art" aria-hidden="true">
          <span className="page-hero-art-main">
            <BookOpen size={40} />
          </span>
          <span className="page-hero-art-top">
            <GraduationCap size={20} />
          </span>
          <span className="page-hero-art-bottom">
            <Target size={20} />
          </span>
        </div>
      </div>
    </section>
  );
}
function Empty({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof BookOpen;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={27} />
      </div>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}
export default async function PublicPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; locale: string }>;
  searchParams: Promise<{ grade?: string; subject?: string }>;
}) {
  const { slug, locale } = await params;
  if (slug === "about") await connection();
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  const n = await getTranslations("nav");
  const proofText = await getTranslations("proof");
  const pub = await getTranslations("publicPages.site");
  if (pending.includes(slug)) {
    const common = await getTranslations("common");
    const secured = ["admin", "teacher", "parent", "dashboard"].includes(slug);
    return (
      <section className="plain wrap">
        <h1>{secured ? common("protected") : common("coming")}</h1>
        <p>{secured ? common("protectedDesc") : common("comingDesc")}</p>
        <Link href="/" className="button button-navy">
          {common("back")}
        </Link>
      </section>
    );
  }
  if (!publicPages.includes(slug as PublicSlug)) notFound();
  const page = keys[slug as PublicSlug];
  const icons = [ClipboardCheck, BookOpen, GraduationCap, Target, Award];
  const courseData = slug === "courses" ? await getPublicCourses(locale) : null;
  const courseQuery = slug === "courses" ? await searchParams : {};
  const initialGrade =
    typeof courseQuery.grade === "string" &&
    ([...COURSE_REGULAR_GRADES, ...COURSE_SPECIAL_GRADES] as readonly string[]).includes(courseQuery.grade)
      ? courseQuery.grade
      : "all";
  const initialSubject =
    typeof courseQuery.subject === "string" &&
    (subjectValues as readonly string[]).includes(courseQuery.subject)
      ? courseQuery.subject
      : "all";
  const facilityItems =
    slug === "facilities" ? await getPublicFacilities(locale) : [];
  const facilities = facilityItems.filter((x) => x.kind === "facility");
  const activities = facilityItems.filter((x) => x.kind === "activity");
  const site =
    slug === "contact" || slug === "demo-classes" || slug === "about"
      ? await getPublicSettings(locale)
      : null;
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site?.address || "")}`;
  const faculty = slug === "teachers" ? await getPublicFaculty(locale) : [];
  const channel =
    slug === "demo-classes" ? await channelVideos(site!.youtube) : null;
  const kindBySlug: Record<string, EditorialKind> = {
    blog: "blog",
    notices: "notice",
    "demo-classes": "video",
    gallery: "gallery",
    results: "topper",
  };
  const content = kindBySlug[slug]
    ? await publicEditorial(kindBySlug[slug], locale)
    : [];
  return (
    <>
      <PageHero
        tag={t(page.tag)}
        title={t(page.title)}
        desc={page.desc ? t(page.desc) : undefined}
        home={t("home")}
      />
      {slug === "about" && (
        <>
          <section className="content-section about-story">
            <div className="wrap story-grid">
              <div className="story-visual">
                <div className="story-image">
                  <Image
                    src="/brand/about-illustration_v2.jpg"
                    fill
                    loading="eager"
                    sizes="(max-width:800px) 90vw, 550px"
                    alt=""
                  />
                </div>
                <div className="story-year">
                  <span className="story-year-icon">
                    <BookOpen size={21} aria-hidden="true" />
                  </span>
                  <strong>{n("since")}</strong>
                </div>
                <div className="story-visual-mark" aria-hidden="true">
                  <GraduationCap size={24} />
                </div>
              </div>
              <div className="story-copy">
                <span className="section-tag">
                  ✦ &nbsp; {t("aboutTag")} · {n("since")}
                </span>
                <h2>{t("aboutStoryTitle")}</h2>
                <p>{t("aboutStory1")}</p>
                <p>{t("aboutStory2")}</p>
                <Link className="text-link" href="/facilities">
                  {t("learnMore")} <ArrowRight size={16} />
                </Link>
              </div>
            </div>
          </section>
          {site?.proof?.milestones.length ? (
            <section className="content-section about-timeline">
              <div className="wrap">
                <div className="section-head">
                  <div className="section-tag">
                    ✦ &nbsp; {proofText("historyTag")}
                  </div>
                  <h2>{proofText("historyTitle")}</h2>
                  <p>{proofText("historyDesc")}</p>
                </div>
                <ol className="timeline-list">
                  {site.proof.milestones.map((milestone, i) => (
                    <li
                      className="timeline-item"
                      key={`${milestone.year}-${i}`}>
                      <span className="timeline-year">
                        {new Intl.NumberFormat(
                          locale === "bn" ? "bn-BD" : "en",
                          { useGrouping: false },
                        ).format(milestone.year)}
                      </span>
                      <span className="timeline-dot" aria-hidden="true" />
                      <strong>
                        {milestone.title[locale === "bn" ? "bn" : "en"]}
                      </strong>
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          ) : null}
          <section className="content-section alt about-values">
            <div className="wrap">
              <div className="two-cards" style={{ marginTop: 0 }}>
                <article className="public-card">
                  <div className="card-icon">
                    <Target size={24} />
                  </div>
                  <h3>{t("mission")}</h3>
                  <p>{t("missionDesc")}</p>
                </article>
                <article className="public-card">
                  <div className="card-icon">
                    <Trophy size={24} />
                  </div>
                  <h3>{t("vision")}</h3>
                  <p>{t("visionDesc")}</p>
                </article>
              </div>
              <div className="package-card">
                <div className="card-icon">
                  <GraduationCap size={24} />
                </div>
                <div>
                  <h3>{t("director")}</h3>
                  <p>{t("directorText")}</p>
                </div>
                <Link className="text-link" href="/teachers">
                  {t("learnMore")} <ArrowRight size={16} />
                </Link>
              </div>
            </div>
          </section>
        </>
      )}
      {slug === "courses" && (
        <section className="content-section">
          <div className="wrap">
            <CourseExplorer
              status={courseData!.status}
              courses={courseData!.courses}
              initialGrade={initialGrade}
              initialSubject={initialSubject}
            />
          </div>
        </section>
      )}
      {slug === "teachers" && (
        <section className="content-section">
          <div className="wrap">
            <h2 className="content-heading">{t("teachersTag")}</h2>
            <p className="content-subtitle">{t("teacherNote")}</p>
            <TeacherGrid faculty={faculty} />
          </div>
        </section>
      )}
      {slug === "facilities" && (
        <>
          <section className="content-section">
            <div className="wrap">
              <div className="public-card-grid">
                {facilities.map((item, i) => {
                  const Icon = icons[i % icons.length];
                  return (
                    <article className="public-card" key={item.key}>
                      <div className="card-icon">
                        <Icon size={23} />
                      </div>
                      <h3>{item.title}</h3>
                      <p>{item.description}</p>
                    </article>
                  );
                })}
                {!facilities.length && (
                  <p className="portal-empty">{t("facilityEmpty")}</p>
                )}
              </div>
            </div>
          </section>
          <section className="content-section alt">
            <div className="wrap">
              <h2 className="content-heading">{t("activitiesTitle")}</h2>
              <p className="content-subtitle">{t("activitiesDesc")}</p>
              <div className="activity-grid">
                {activities.map((item) => (
                  <div className="activity" key={item.key}>
                    <CheckCircle2 size={19} />
                    <span>
                      {item.title}
                      {item.description && (
                        <small
                          style={{
                            display: "block",
                            color: "#59627d",
                            marginTop: 5,
                          }}>
                          {item.description}
                        </small>
                      )}
                    </span>
                  </div>
                ))}
                {!activities.length && (
                  <p className="portal-empty">{t("facilityEmpty")}</p>
                )}
              </div>
            </div>
          </section>
        </>
      )}
      {slug === "demo-classes" && (
        <section className="content-section">
          <div className="wrap">
            <ChannelVideos initial={channel!} youtubeUrl={site!.youtube} />
            {content.length > 0 && (
              <div className="channel-curated">
                <h2 className="content-heading">{t("curatedVideos")}</h2>
                <VideoList videos={content} youtubeUrl={site!.youtube} />
              </div>
            )}
          </div>
        </section>
      )}
      {slug === "blog" && (
        <section className="content-section">
          <div className="wrap">
            <BlogList posts={content} />
          </div>
        </section>
      )}
      {slug === "notices" && (
        <section className="content-section">
          <div className="wrap">
            {content.length ? (
              <div className="notice-list">
                {content.map((n) => (
                  <article className="notice-item" key={n.id}>
                    <div className="notice-icon">
                      <ClipboardCheck size={20} />
                    </div>
                    <div>
                      <time>
                        {new Intl.DateTimeFormat(
                          locale === "bn" ? "bn-BD" : "en-GB",
                          { dateStyle: "medium", timeZone: "Asia/Dhaka" },
                        ).format(new Date(n.createdAt))}
                      </time>
                      <h2>{n.title}</h2>
                      <p>{n.summary}</p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty
                icon={ClipboardCheck}
                title={t("noticesTag")}
                description={t("noticesEmpty")}
              />
            )}
          </div>
        </section>
      )}
      {slug === "results" && achievementWorkflowEnabled() && (
        <div className="wrap results-cta">
          <Link className="button button-navy" href="/achievements">
            {pub("achievementsCta")}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      )}
      {slug === "results" && (
        <section className="content-section">
          <div className="wrap">
            {content.length ? (
              <div className="editorial-grid">
                {content.map((n) => (
                  <article className="editorial-card" key={n.id}>
                    {n.imageUrl && (
                      <div className="editorial-image">
                        <Image
                          src={n.imageUrl}
                          alt={n.title}
                          fill
                          sizes="(max-width:700px) 100vw, 33vw"
                        />
                      </div>
                    )}
                    <div className="editorial-card-body">
                      <span className="card-kicker">{n.category}</span>
                      <h2>{n.title}</h2>
                      <p>{n.summary}</p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty
                icon={Trophy}
                title={t("resultsTag")}
                description={t("resultsEmpty")}
              />
            )}
          </div>
        </section>
      )}
      {slug === "gallery" && (
        <section className="content-section">
          <div className="wrap">
            <Gallery items={content} />
          </div>
        </section>
      )}
      {slug === "contact" && (
        <section className="content-section">
          <div className="wrap contact-grid">
            <div className="contact-panel">
              <ul className="contact-actions">
                <li>
                  <a href={`tel:${site!.phone}`}>
                    <span className="contact-icon"><Phone size={20} aria-hidden="true" /></span>
                    <span><strong>{t("call")}</strong><small>{site!.phone}</small></span>
                  </a>
                </li>
                <li>
                  <a href={`https://wa.me/88${site!.phone}`}>
                    <span className="contact-icon"><MessageCircle size={20} aria-hidden="true" /></span>
                    <span><strong>WhatsApp</strong><small>{t("whatsappHint")}</small></span>
                  </a>
                </li>
                <li>
                  <a href={mapUrl}>
                    <span className="contact-icon"><MapPin size={20} aria-hidden="true" /></span>
                    <span><strong>{t("visit")}</strong><small>{site!.address}</small></span>
                  </a>
                </li>
              </ul>
              <div className="contact-social">
                <a href={site!.facebook}>
                  <Facebook size={17} aria-hidden="true" /> Facebook
                </a>
                <a href={site!.youtube}>
                  <Youtube size={17} aria-hidden="true" /> YouTube
                </a>
              </div>
            </div>
            <iframe
              className="contact-map"
              title={t("mapTitle")}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={`https://maps.google.com/maps?q=${encodeURIComponent(site!.address)}&output=embed`}
            />
          </div>
          <div className="wrap" style={{ maxWidth: 760, marginTop: 35 }}>
            {intakeEnabled() ? <ContactForm /> : <AvailabilityNotice />}
          </div>
        </section>
      )}
      {(slug === "privacy" || slug === "terms") && (
        <section className="content-section">
          <div className="wrap">
            <Empty
              icon={BookOpen}
              title={t("coming")}
              description={t("policyNote")}
            />
            {slug === "privacy" && (
              <div
                className="public-card"
                style={{ maxWidth: 720, margin: "24px auto 0" }}>
                <h2>{t("privacyContactTitle")}</h2>
                <p>{t("privacyContactHint")}</p>
                <p>
                  <a className="text-link" href="mailto:noor.diction@gmail.com">
                    noor.diction@gmail.com
                  </a>
                </p>
                <p>
                  <a className="text-link" href="tel:+8801684606304">
                    01684606304
                  </a>
                </p>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
