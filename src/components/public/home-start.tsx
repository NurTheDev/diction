import { getTranslations } from "next-intl/server";
import {
  Atom, Bell, BookA, BookOpen, Briefcase, Calculator, ChartNoAxesCombined, ClipboardCheck, Dna, FileText, FlaskConical, Languages, Microscope,
  Monitor, NotebookPen, Pencil, Presentation, ReceiptText, Sigma, Sparkles, UserPlus,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import {
  COURSE_GRADE_LABEL_KEYS,
  COURSE_REGULAR_GRADES,
  courseBatchOptions,
} from "@/lib/content/course-catalog";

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

/** In the order of `pages.subjectMarquee`. */
const SUBJECT_ICONS = [Languages, BookA, Calculator, Microscope, Atom, FlaskConical, Dna, Sigma, Monitor, ReceiptText, Briefcase, BookOpen];

export function HomeSubjects({ names }: { names: string[] }) {
  return names.map((name, i) => {
    const Icon = SUBJECT_ICONS[i] ?? BookOpen;
    return <li key={name}><Icon size={18} aria-hidden="true" />{name}</li>;
  });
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
