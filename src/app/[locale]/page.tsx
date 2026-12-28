import { ClassPicker, HomeDoors, HomeGallery, HomeNotices, HomeParents, HomePath, HomeQuiz, HomeSubjects, HomeTimes } from "@/components/public/home-start";
import { HomeAsk, HomeSeason } from "@/components/public/home-season";
import { ContactPanel } from "@/components/public/contact-panel";
import { HeroArtwork, HeroVideo } from "@/components/public/hero-tools";
import { TeacherGrid } from "@/components/public/teacher-grid";
import { JsonLd, homeJsonLd } from "@/components/public/json-ld";
import { Link } from "@/i18n/navigation";
import { publicAiReady } from "@/lib/ai";
import { publicEditorial } from "@/lib/content/editorial";
import { getPublicFaculty } from "@/lib/content/faculty";
import { getPublicHero } from "@/lib/content/hero";
import { getPublicSettings } from "@/lib/content/settings";
import { getPublicFacilities, getPublicFaqs } from "@/lib/content/site-content";
import {
  ArrowRight,
  Atom,
  BookOpen,
  Calculator,
  ChartNoAxesCombined,
  Check,
  ClipboardCheck,
  GraduationCap,
  Lightbulb,
  Pencil,
  Play,
  Ruler,
  Star,
  Trophy,
  UsersRound,
  Zap,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { publicAlternates, siteOrigin } from "@/lib/seo/site-url";
import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
export const revalidate = 3600;
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
  const {locale}=await params;
  return {alternates:publicAlternates(locale)};
}
export default async function Home({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  await connection();
  const { locale } = await params;
  setRequestLocale(locale);
  const [
    faculty,
    posts,
    toppers,
    testimonials,
    faqs,
    hero,
    facilities,
    site,
    videos,
    notices,
    photos,
  ] = await Promise.all([
    getPublicFaculty(locale),
    publicEditorial("blog", locale),
    publicEditorial("topper", locale),
    publicEditorial("testimonial", locale),
    getPublicFaqs(locale),
    getPublicHero(locale),
    getPublicFacilities(locale),
    getPublicSettings(locale),
    publicEditorial("video", locale),
    publicEditorial("notice", locale),
    publicEditorial("gallery", locale),
  ]);
  const h = await getTranslations("hero");
  const s = await getTranslations("stats");
  const f = await getTranslations("features");
  const a = await getTranslations("cta");
  const p = await getTranslations("pages");
  const start = await getTranslations("homeStart");
  const proofText = await getTranslations("proof");
  const num = (n: number) =>
    new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en").format(n);
  const features = [
    { icon: GraduationCap, title: f("one"), desc: f("oneDesc") },
    { icon: BookOpen, title: f("two"), desc: f("twoDesc") },
    { icon: ChartNoAxesCombined, title: f("three"), desc: f("threeDesc") },
    { icon: Lightbulb, title: f("four"), desc: f("fourDesc") },
  ];
  const facility = (key: string) =>
    facilities.find((item) => item.key === key)?.title;
  const daily = facility("activity-8"),
    mcq = facility("activity-5"),
    model = facility("facility-1"),
    quiz = facility("activity-6"),
    teachers = facility("facility-3");

  const title2 = hero?.title2 || h("title2"),
    lastWord = title2.match(/^(.*?)(\S+)$/u);
  const channelIsDefault =
    /^https:\/\/(?:www\.)?youtube\.com\/@dictioncoaching\/?$/i.test(
      site.youtube,
    );
  const demoVideo =
    videos.find((v) => v.videoId)?.videoId ||
    (channelIsDefault ? "DKIrRxaLgBo" : null);
  return (
    <>
      <JsonLd data={homeJsonLd({site:{...site,website:siteOrigin()},faqs,origin:siteOrigin(),locale})} />
      <section className="hero">
        <div className="hero-blob hero-blob-cyan" aria-hidden="true" />
        <div className="hero-blob hero-blob-red" aria-hidden="true" />
        <div className="hero-blob hero-blob-green" aria-hidden="true" />
        <div className="hero-dot-grid" aria-hidden="true" />
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-dot" />
              {h("since")} <span className="eyebrow-separator">·</span>{" "}
              {h("sinceSub")}
            </div>
            <h1>
              {hero?.title1 || h("title1")}
              <br />
              {lastWord ? (
                <>
                  {lastWord[1]}
                  <span className="hero-highlight">
                    {lastWord[2]}
                    <svg
                      viewBox="0 0 190 13"
                      preserveAspectRatio="none"
                      aria-hidden="true">
                      <path d="M3 9 C23 -1 40 3 57 8 S90 13 111 7 S148 1 187 7" />
                    </svg>
                  </span>
                </>
              ) : (
                title2
              )}
            </h1>
            <p className="hero-desc">{hero?.description || h("description")}</p>
            <div className="hero-buttons">
              <Link
                href="/trial-class"
                className="button button-red hero-primary">
                {h("trial")} <ArrowRight size={17} />
              </Link>
              <HeroVideo videoId={demoVideo} />
            </div>
            <div className="hero-trust">
              {teachers && (
                <div>
                  <span className="trust-icon trust-navy">
                    <GraduationCap size={16} />
                  </span>
                  <strong>{teachers}</strong>
                </div>
              )}
              {model && (
                <div>
                  <span className="trust-icon trust-green">
                    <ClipboardCheck size={16} />
                  </span>
                  <strong>{model}</strong>
                </div>
              )}
              {quiz && (
                <div>
                  <span className="trust-icon trust-red">
                    <Check size={16} />
                  </span>
                  <strong>{quiz}</strong>
                </div>
              )}
            </div>
            {site.proof &&
              (site.proof.studentCount !== null ||
                site.proof.rating !== null) && (
                <div className="hero-social-proof">
                  {site.proof.studentCount !== null && (
                    <div className="proof-students">
                      <UsersRound size={18} aria-hidden="true" />
                      <strong>
                        {num(site.proof.studentCount)}
                        {site.proof.studentMinimum ? "+" : ""}
                      </strong>
                      <span>{proofText("studentLabel")}</span>
                    </div>
                  )}
                  {site.proof.rating !== null &&
                    site.proof.ratingCount !== null && (
                      <div
                        className="proof-rating"
                        aria-label={proofText("ratingLabel", {
                          rating: num(site.proof.rating),
                          count: num(site.proof.ratingCount),
                        })}>
                        <span className="proof-stars" aria-hidden="true">
                          ★★★★★
                          <span
                            style={{
                              width: `${(site.proof.rating / 5) * 100}%`,
                            }}>
                            ★★★★★
                          </span>
                        </span>
                        <strong>
                          {num(site.proof.rating)} / {num(5)}
                        </strong>
                        <span>({num(site.proof.ratingCount)})</span>
                      </div>
                    )}
                </div>
              )}
            <ClassPicker locale={locale} />
          </div>
          <HeroArtwork>
            <div className="hero-rays" aria-hidden="true" />
            <div className="hero-laurel" aria-hidden="true">
              <svg viewBox="0 0 200 200" fill="none">
                <path
                  d="M99 173C58 163 31 129 31 80M101 173C142 163 169 129 169 80"
                  stroke="currentColor"
                  strokeWidth="3"
                />
                <g fill="currentColor">
                  <ellipse
                    cx="37"
                    cy="78"
                    rx="10"
                    ry="20"
                    transform="rotate(-30 37 78)"
                  />
                  <ellipse
                    cx="42"
                    cy="106"
                    rx="9"
                    ry="19"
                    transform="rotate(-42 42 106)"
                  />
                  <ellipse
                    cx="56"
                    cy="130"
                    rx="9"
                    ry="18"
                    transform="rotate(-52 56 130)"
                  />
                  <ellipse
                    cx="75"
                    cy="149"
                    rx="8"
                    ry="17"
                    transform="rotate(-60 75 149)"
                  />
                  <ellipse
                    cx="163"
                    cy="78"
                    rx="10"
                    ry="20"
                    transform="rotate(30 163 78)"
                  />
                  <ellipse
                    cx="158"
                    cy="106"
                    rx="9"
                    ry="19"
                    transform="rotate(42 158 106)"
                  />
                  <ellipse
                    cx="144"
                    cy="130"
                    rx="9"
                    ry="18"
                    transform="rotate(52 144 130)"
                  />
                  <ellipse
                    cx="125"
                    cy="149"
                    rx="8"
                    ry="17"
                    transform="rotate(60 125 149)"
                  />
                </g>
              </svg>
            </div>
            <div className="hero-orbit" aria-hidden="true" />
            <div
              className="hero-frame-back hero-frame-back-one"
              aria-hidden="true"
            />
            <div
              className="hero-frame-back hero-frame-back-two"
              aria-hidden="true"
            />
            <div className="photo-frame">
              <Image
                src={hero?.imageUrl || "/brand/students-illustration.jpg"}
                fill
                priority
                sizes="(max-width: 800px) 80vw, 420px"
                alt={hero?.imageAlt || h("imageLabel")}
              />
            </div>
            <div className="hero-ribbon">
              <span>EST.</span>{" "}
              {new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en", {
                useGrouping: false,
              }).format(2011)}
            </div>
            {daily && (
              <div className="hero-float-card float-daily">
                <span className="float-icon float-cyan">
                  <Calculator size={19} />
                </span>
                <strong title={daily}>{daily}</strong>
              </div>
            )}
            {mcq && (
              <div className="hero-float-card float-mcq">
                <span className="float-icon float-red">
                  <Zap size={19} />
                </span>
                <strong title={mcq}>{mcq}</strong>
              </div>
            )}
            {model && (
              <div className="hero-float-card float-test">
                <span className="float-icon float-green">
                  <ClipboardCheck size={19} />
                </span>
                <strong title={model}>{model}</strong>
                <span className="mini-ring" aria-hidden="true" />
              </div>
            )}
            <div className="hero-float-card float-class">
              <span className="float-icon float-navy">
                <GraduationCap size={19} />
              </span>
              <strong>
                {p("class")} {num(4)}–{num(12)}
                <small>{s("subjects")}</small>
              </strong>
            </div>
            <div className="hero-doodle doodle-book" aria-hidden="true">
              <BookOpen size={24} />
            </div>
            <div className="hero-doodle doodle-pencil" aria-hidden="true">
              <Pencil size={22} />
            </div>
            <div className="hero-doodle doodle-atom" aria-hidden="true">
              <Atom size={26} />
            </div>
            <div className="hero-doodle doodle-ruler" aria-hidden="true">
              <Ruler size={23} />
            </div>
            <div className="hero-doodle doodle-bulb" aria-hidden="true">
              <Lightbulb size={23} />
            </div>
            <div className="hero-doodle doodle-star" aria-hidden="true">
              <Star size={23} />
            </div>
          </HeroArtwork>
        </div>
        <svg
          className="hero-wave"
          viewBox="0 0 1440 70"
          preserveAspectRatio="none"
          aria-hidden="true">
          <path d="M0 35 C260 76 430 2 720 32 S1160 72 1440 21 L1440 70 L0 70Z" />
        </svg>
      </section>
      <HomeSeason examDays={site.examDays} locale={locale} />
      <HomeDoors />
      <HomeNotices notices={notices} locale={locale} />
      <section className="home-subjects" aria-labelledby="home-subjects-title">
        <HomeSubjects locale={locale} />
      </section>
      {publicAiReady() && <HomeAsk locale={locale} />}
      <HomeTimes locale={locale} />
      <section className="section home-features">
        <div className="wrap">
          <div className="section-head">
            <div className="section-tag">✦ &nbsp; {f("tag")}</div>
            <h2>
              {f("title")} <span>{f("titleAccent")}</span>
            </h2>
            <p>{f("description")}</p>
          </div>
          <div className="feature-grid">
            {features.map(({ icon: Icon, title, desc }) => (
              <article className="feature" key={title}>
                <div className="feature-icon">
                  <Icon size={23} aria-hidden="true" />
                </div>
                <div className="feature-copy">
                  <h3>{title}</h3>
                  <p>{desc}</p>
                </div>
                <Icon className="feature-mark" size={116} strokeWidth={1.25} aria-hidden="true" />
              </article>
            ))}
          </div>
          <div className="center-link">
            <Link className="text-link" href="/facilities">
              {f("all")} <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>
      <HomePath locale={locale} />
      <HomeParents />
      {faculty.length > 0 && (
        <section className="section">
          <div className="wrap">
            <div className="section-head">
              <div className="section-tag">✦ &nbsp; {p("homeTeachersTag")}</div>
              <h2>{p("homeTeachersTitle")}</h2>
              <p>{p("homeTeachersDesc")}</p>
            </div>
            <TeacherGrid limit={4} faculty={faculty.slice(0, 4)} />
            <div className="center-link">
              <Link className="text-link" href="/teachers">
                {p("homeTeachersButton")} <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </section>
      )}
      <section className="section home-demo">
        <div className="wrap demo-split">
          <div className="demo-image">
            <Image
              src="/brand/about-illustration_v2.jpg"
              fill
              sizes="(max-width: 800px) 100vw, 550px"
              alt=""
            />
            <Link
              href="/demo-classes"
              className="demo-play"
              aria-label={p("homeDemoButton")}>
              <span>
                <Play size={25} fill="currentColor" />
              </span>
            </Link>
          </div>
          <div className="demo-copy">
            <span className="section-tag">✦ &nbsp; {p("homeDemoTag")}</span>
            <h2>{p("homeDemoTitle")}</h2>
            <p>{p("homeDemoDesc")}</p>
            <Link href="/demo-classes" className="button button-navy">
              {p("homeDemoButton")} <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>
      <HomeQuiz locale={locale} />
      <HomeGallery photos={photos} />
      {(posts.length > 0 || toppers.length > 0 || testimonials.length > 0) && (
        <section className="section">
          <div className="wrap">
            <div className="section-head">
              <div className="section-tag">✦ &nbsp; {p("communityTag")}</div>
              <h2>{p("communityTitle")}</h2>
              <p>{p("communityDesc")}</p>
            </div>
            <div className="public-card-grid home-stories">
              {/* As many posts as it takes to fill the row. */}
              {posts.slice(0, 3 - Number(toppers.length > 0) - Number(testimonials.length > 0)).map((post) => (
                <article className="public-card" key={post.id}>
                  <div className="card-icon">
                    <BookOpen size={22} />
                  </div>
                  <h3>{p("latestBlog")}</h3>
                  <p>{post.title}</p>
                  <Link href={`/blog/${post.slug}`} className="text-link">
                    {p("viewAll")} <ArrowRight size={16} />
                  </Link>
                </article>
              ))}
              {toppers.length > 0 && (
                <article className="public-card">
                  <div className="card-icon">
                    <Trophy size={22} />
                  </div>
                  <h3>{p("topperWall")}</h3>
                  <p>{toppers[0]?.title || p("resultsEmpty")}</p>
                  <Link href="/results" className="text-link">
                    {p("viewAll")} <ArrowRight size={16} />
                  </Link>
                </article>
              )}
              {testimonials.length > 0 && (
                <article className="public-card">
                  <div className="card-icon">
                    <UsersRound size={22} />
                  </div>
                  <h3>{p("testimonials")}</h3>
                  <p>{testimonials[0]?.summary || p("testimonialsEmpty")}</p>
                  {testimonials[0] && <strong>{testimonials[0].title}</strong>}
                </article>
              )}
            </div>
          </div>
        </section>
      )}
      {faqs.length > 0 && (
        <section className="section classes-section home-faq">
          <div className="wrap">
            <div className="section-head">
              <div className="section-tag">✦ &nbsp; {p("faqTag")}</div>
              <h2>{p("faqTitle")}</h2>
            </div>
            <div className="faq-list">
              {faqs.length ? (
                faqs.map((item) => (
                  <details className="faq-item" key={item.key}>
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                  </details>
                ))
              ) : (
                <p className="portal-empty">{p("faqEmpty")}</p>
              )}
            </div>
          </div>
        </section>
      )}
      <section className="section home-visit" aria-labelledby="home-visit-title">
        <div className="wrap section-head">
          <div className="section-tag">✦ &nbsp; {start("visit.tag")}</div>
          <h2 id="home-visit-title">{start("visit.title")}</h2>
        </div>
        <ContactPanel site={site} />
      </section>
      <section className="cta-section">
        <div className="wrap">
          <div className="cta-box">
            <div>
              <div className="section-tag">✦ &nbsp; {a("tag")}</div>
              <h2>{a("title")}</h2>
              <p>{a("description")}</p>
            </div>
            <Link href="/trial-class" className="button button-red">
              {a("button")} <ArrowRight size={17} />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
