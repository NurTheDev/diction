import {
  BatchFinder,
  CountYears,
  HeroArtwork,
  HeroVideo,
} from "@/components/public/hero-tools";
import { TeacherGrid } from "@/components/public/teacher-grid";
import { HomeReveals } from "@/components/public/home-reveals";
import { Link } from "@/i18n/navigation";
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
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ClipboardCheck,
  GraduationCap,
  Heart,
  Lightbulb,
  Pencil,
  Ruler,
  School,
  Star,
  Trophy,
  UsersRound,
  Zap,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import Image from "next/image";
import { connection } from "next/server";
export const revalidate = 3600;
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
  ]);
  const h = await getTranslations("hero");
  const s = await getTranslations("stats");
  const f = await getTranslations("features");
  const c = await getTranslations("classes");
  const a = await getTranslations("cta");
  const p = await getTranslations("pages");
  const proofText = await getTranslations("proof");
  const years = new Date().getFullYear() - 2011;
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
    teachers = facility("facility-3"),
    prizes = facility("activity-4");
  const title2 = hero?.title2 || h("title2"),
    lastWord = title2.match(/^(.*?)(\S+)$/u);
  const channelIsDefault =
    /^https:\/\/(?:www\.)?youtube\.com\/@dictioncoaching\/?$/i.test(
      site.youtube,
    );
  const demoVideo =
    videos.find((v) => v.videoId)?.videoId ||
    (channelIsDefault ? "DKIrRxaLgBo" : null);
  const subjects = p.raw("subjectMarquee") as string[];
  const featuredVideo = videos.find((video) => video.videoId);
  return (
    <div className="home-page">
      <HomeReveals />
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
            <BatchFinder />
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
      <section className="stats">
        <div className="wrap stats-inner">
          <div className="stat">
            <span className="stat-icon stat-icon-cyan">
              <CalendarDays size={21} />
            </span>
            <div>
              <strong>
                <CountYears years={years} />
              </strong>
              <small>{s("years")}</small>
            </div>
          </div>
          <div className="stat">
            <span className="stat-icon stat-icon-navy">
              <GraduationCap size={21} />
            </span>
            <div>
              <strong>
                {num(4)}–{num(12)}
              </strong>
              <small>{s("classes")}</small>
            </div>
          </div>
          <div className="stat">
            <span className="stat-icon stat-icon-green">
              <BookOpen size={21} />
            </span>
            <div>
              <strong>{s("subjects")}</strong>
              <small>{s("subjectsSub")}</small>
            </div>
          </div>
          <div className="stat">
            <span className="stat-icon stat-icon-red">
              <Heart size={21} />
            </span>
            <div>
              <strong>{s("care")}</strong>
              <small>{s("careSub")}</small>
            </div>
          </div>
          {prizes && (
            <div className="stat stat-prize">
              <span className="stat-icon stat-icon-gold">
                <Trophy size={21} />
              </span>
              <div>
                <strong>{prizes}</strong>
              </div>
            </div>
          )}
        </div>
        <div className="subject-marquee" aria-label={s("subjects")}>
          <div className="subject-marquee-track">
            {[0, 1].map((copy) => (
              <div
                className="subject-marquee-group"
                key={copy}
                aria-hidden={copy !== 0}>
                {subjects.map((subject, i) => (
                  <span
                    className={`subject-chip subject-chip-${i}`}
                    key={subject}>
                    <span>✦</span>
                    {subject}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>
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
      <section className="section classes-section home-classes">
        <div className="wrap">
          <div className="section-head">
            <div className="section-tag">✦ &nbsp; {c("tag")}</div>
            <h2>{c("title")}</h2>
            <p>{c("description")}</p>
          </div>
          <div className="class-grid">
            {[
              [4, 5, c("primary"), c("primaryFocus")],
              [6, 10, c("secondary"), c("secondaryFocus")],
              [11, 12, c("higher"), c("higherFocus")],
            ].map(([start, end, desc, focus]) => (
              <article className="class-card" key={String(start)}>
                <div className="class-number">
                  <School size={16} aria-hidden="true" />
                  {c("class")}
                </div>
                <div className="class-range">
                  {num(Number(start))}
                  <span> – </span>
                  {num(Number(end))}
                </div>
                <h3>{desc}</h3>
                <p>{focus}</p>
                <Link href="/courses" className="text-link">
                  {c("view")} <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>
      {faculty.length > 0 && (
        <section className="section home-faculty">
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
              src={featuredVideo?.imageUrl || "/brand/about-illustration_v2.jpg"}
              fill
              loading="eager"
              sizes="(max-width: 800px) 100vw, 550px"
              alt=""
            />
            <HeroVideo videoId={featuredVideo?.videoId || null} poster />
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
      {(posts.length > 0 || toppers.length > 0 || testimonials.length > 0) && (
        <section className="section home-community">
          <div className="wrap">
            <div className="section-head">
              <div className="section-tag">✦ &nbsp; {p("communityTag")}</div>
              <h2>{p("communityTitle")}</h2>
              <p>{p("communityDesc")}</p>
            </div>
            <div className="public-card-grid">
              {posts.length > 0 && (
                <article className="public-card">
                  {posts[0]?.imageUrl && <div className="home-story-image"><Image src={posts[0].imageUrl} alt="" fill sizes="(max-width: 700px) 90vw, 340px" /></div>}
                  <div className="card-icon">
                    <BookOpen size={22} />
                  </div>
                  <h3>{p("latestBlog")}</h3>
                  <p>{posts[0]?.title || p("blogEmpty")}</p>
                  <Link
                    href={posts[0] ? `/blog/${posts[0].slug}` : "/blog"}
                    className="text-link">
                    {p("viewAll")} <ArrowRight size={16} />
                  </Link>
                </article>
              )}
              {toppers.length > 0 && (
                <article className="public-card">
                  {toppers[0]?.imageUrl && <div className="home-story-image"><Image src={toppers[0].imageUrl} alt="" fill sizes="(max-width: 700px) 90vw, 340px" /></div>}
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
                  {testimonials[0]?.imageUrl && <div className="home-story-image"><Image src={testimonials[0].imageUrl} alt="" fill sizes="(max-width: 700px) 90vw, 340px" /></div>}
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
    </div>
  );
}
