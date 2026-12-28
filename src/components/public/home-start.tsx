import { getTranslations } from "next-intl/server";
import type { CSSProperties } from "react";
import Image from "next/image";
import {
  ArrowRight, Atom, Banknote, Bell, BookA, BookOpen, Briefcase, Calculator, ChartNoAxesCombined, ChartPie, ClipboardCheck, Dna, FileText, FlaskConical, Globe,
  HeartHandshake, Landmark, Languages, Map as MapIcon, Microscope, Monitor, NotebookPen, Pencil, Presentation, ReceiptText, Scale, Sigma, Sparkles, UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import {
  COURSE_GRADE_LABEL_KEYS,
  COURSE_REGULAR_GRADES,
  courseBatchOptions,
} from "@/lib/content/course-catalog";
import type { PublicEditorial } from "@/lib/content/editorial";
import { connectDB } from "@/lib/db";
import { subjectPlan } from "@/lib/exams/subject-plan";
import { DEFAULT_SUBJECT_PLAN, planSubjects, subjectKey } from "@/lib/exams/subject-groups";

/** The first question of every visitor: "is there a class for my child?" One tap opens that class's courses. */
export async function ClassPicker({ locale }: { locale: string }) {
  const [t, cc] = await Promise.all([getTranslations("homeStart"), getTranslations("courseCms")]);
  const number = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en");
  return (
    <nav className="class-picker" aria-labelledby="class-picker-title" data-class-picker>
      <h2 id="class-picker-title">{t("pickClass")}</h2>
      <ul>
        {COURSE_REGULAR_GRADES.map((grade) => (
          <li key={grade}>
            <Link href={`/courses?grade=${grade}`} aria-label={t("classNumber", { number: number.format(Number(grade)) })}>
              {number.format(Number(grade))}
            </Link>
          </li>
        ))}
        {courseBatchOptions().map((grade) => (
          <li key={grade} className="is-wide">
            <Link href={`/courses?grade=${grade}`}>{cc(COURSE_GRADE_LABEL_KEYS[grade])}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const DOORS = [
  { key: "portal", href: "/portal", icon: ClipboardCheck, tone: "money" },
  { key: "notices", href: "/notices", icon: Bell, tone: "talk" },
  { key: "practice", href: "/practice-tests", icon: BookOpen, tone: "result" },
  { key: "sheets", href: "/lecture-sheets", icon: FileText, tone: "class" },
  { key: "ai", href: "/study-buddy", icon: Sparkles, tone: "result" },
  { key: "admission", href: "/admission", icon: UserPlus, tone: "class" },
] as const;

/** What a family that already studies here comes for; the same tiles as the portals. */
export async function HomeDoors() {
  const t = await getTranslations("homeStart");
  return (
    <nav className="home-doors" aria-labelledby="home-doors-title" data-home-doors>
      <div className="wrap">
        <h2 id="home-doors-title">{t("doorsTitle")}</h2>
        <div className="home-doors-grid">
          {DOORS.map(({ key, href, icon: Icon, tone }) => (
            <Link key={key} href={href} className="portal-shortcut" data-tone={tone} data-door={key}>
              <span className="portal-shortcut-icon">
                <Icon size={21} aria-hidden="true" />
              </span>
              <strong>{t(`door.${key}`)}</strong>
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}

/** By `subjectKey`; a subject the owner adds later gets the book. */
const SUBJECT_ICONS: Record<string, LucideIcon> = {
  bangla: Languages, english: BookA, math: Calculator, higher_math: Sigma, ict: Monitor, religion: HeartHandshake, physics: Atom, chemistry: FlaskConical,
  biology: Dna, bgs: Globe, accounting: ReceiptText, finance: Banknote, business: Briefcase, science: Microscope, civics: Scale, history: Landmark,
  geography: MapIcon, economics: ChartPie,
};

/** Every subject of the owner's own list (Students → groups), so the front page never falls behind it. */
export async function HomeSubjects({ locale }: { locale: string }) {
  const [t, plan] = await Promise.all([
    getTranslations("homeStart"),
    connectDB().then(() => subjectPlan()).catch(() => DEFAULT_SUBJECT_PLAN),
  ]);
  const names = planSubjects(plan), half = Math.ceil(names.length / 2);
  const count = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en").format(names.length);
  return (
    <>
      <header className="wrap">
        <h2 id="home-subjects-title">{t("subjectsTitle")}</h2>
        <span>{t("subjectCount", { count })}</span>
      </header>
      <div className="subject-rows" data-subject-rows>
        {[names.slice(0, half), names.slice(half)].filter((row) => row.length).map((row, at) => {
          // The row is drawn an even number of times and moves by half its length, so its end is never seen.
          const copies = 2 * Math.ceil(9 / row.length);
          return (
            <ul key={at} style={{ "--time": `${(row.length * copies) / 2 * 5}s` } as CSSProperties}>
              {Array.from({ length: copies }, (_, copy) => row.map((name, i) => {
                const key = subjectKey(name), Icon = SUBJECT_ICONS[key] ?? BookOpen;
                return (
                  <li key={`${copy}-${key}`} data-hue={(i + at * 2) % 4} aria-hidden={copy > 0 || undefined}>
                    <span><Icon size={24} aria-hidden="true" /></span>
                    <strong>{SUBJECT_ICONS[key] ? t(`subject.${key}`) : name}</strong>
                  </li>
                );
              }))}
            </ul>
          );
        })}
      </div>
    </>
  );
}

/** Real days from the owner's gallery. Fewer than three photos would look like a gap, so then nothing shows. */
export async function HomeGallery({ photos }: { photos: PublicEditorial[] }) {
  const shown = photos.filter((photo) => photo.imageUrl).slice(0, 5);
  if (shown.length < 3) return null;
  const t = await getTranslations("homeStart.gallery");
  return (
    <section className="section home-gallery" aria-labelledby="home-gallery-title" data-home-gallery>
      <div className="wrap">
        <div className="section-head">
          <div className="section-tag">✦ &nbsp; {t("tag")}</div>
          <h2 id="home-gallery-title">{t("title")}</h2>
        </div>
        <ul data-photos={shown.length}>
          {shown.map((photo) => (
            <li key={photo.id}>
              <Link href="/gallery">
                <Image src={photo.imageUrl} alt="" fill sizes="(max-width: 700px) 50vw, 600px" />
                <span>{photo.title}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="center-link">
          <Link className="text-link" href="/gallery">{t("all")} <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  );
}

const PATH = [
  { key: "trial", href: "/trial-class", icon: Presentation },
  { key: "admit", href: "/admission", icon: UserPlus },
  { key: "learn", href: "/practice-tests", icon: NotebookPen },
  { key: "follow", href: "/portal", icon: ChartNoAxesCombined },
] as const;

/** What happens after the first visit, as one pencil line from a free class to the family's own page. */
export async function HomePath({ locale }: { locale: string }) {
  const t = await getTranslations("homeStart.path");
  const number = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en");
  return (
    <section className="section home-path" aria-labelledby="home-path-title">
      <div className="wrap">
        <div className="section-head">
          <div className="section-tag">✦ &nbsp; {t("tag")}</div>
          <h2 id="home-path-title">{t("title")}</h2>
        </div>
        <div className="path-line">
          <svg viewBox="0 0 1200 160" preserveAspectRatio="none" aria-hidden="true">
            <path d="M150 48 C260 48 340 112 450 112 S640 48 750 48 S940 112 1050 112 S1150 100 1186 40" />
          </svg>
          <Pencil className="path-pencil" size={30} aria-hidden="true" />
          <ol>
            {PATH.map(({ key, href, icon: Icon }, i) => (
              <li key={key}>
                <Link href={href}>
                  <span className="path-stop"><Icon size={32} aria-hidden="true" /><b>{number.format(i + 1)}</b></span>
                  <strong>{t(`${key}.title`)}</strong>
                  <span>{t(`${key}.text`)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** The newest published notices, so a closed day or an exam date is seen without looking for it. */
export async function HomeNotices({ notices, locale }: { notices: { id: string; title: string; summary: string; createdAt: string }[]; locale: string }) {
  if (!notices.length) return null;
  const [t, pages] = await Promise.all([getTranslations("homeStart"), getTranslations("pages")]);
  const day = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
  return (
    <section className="home-notices" aria-labelledby="home-notices-title" data-home-notices>
      <div className="wrap">
        <header>
          <h2 id="home-notices-title">{t("noticesTitle")}</h2>
          <Link href="/notices" className="text-link">{pages("viewAll")}</Link>
        </header>
        <ul>
          {notices.slice(0, 3).map((notice) => (
            <li key={notice.id}>
              <time dateTime={notice.createdAt}>{day.format(new Date(notice.createdAt))}</time>
              <div>
                <strong>{notice.title}</strong>
                {notice.summary && <p>{notice.summary}</p>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
