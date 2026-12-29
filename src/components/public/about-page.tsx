import { safeImage } from "@/lib/safe-image";
import { subjectPlan } from "@/lib/exams/subject-plan";
import { DEFAULT_SUBJECT_PLAN, planSubjects } from "@/lib/exams/subject-groups";
import { nameInitial } from "@/lib/content/name-initial";
import type { PublicTeacher } from "@/lib/content/faculty";
import type { SocialProof } from "@/schemas/social-proof";
import { connectDB } from "@/lib/db";
import { Link } from "@/i18n/navigation";
import { ArrowRight, Award, CalendarCheck, Flag, Lightbulb, ListChecks, Medal, PencilLine, Star, Target, Telescope, Trophy } from "lucide-react";
import { getTranslations } from "next-intl/server";
import Image from "next/image";
import type { CSSProperties } from "react";

/** The year on the logo. */
const START = 2011;
const PINS = [Trophy, Star, Award, Medal];
const plain = (locale: string) => new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en", { useGrouping: false });

/** Four things that are true today; none of them is typed by hand. */
export async function AboutFacts({ locale, teachers }: { locale: string; teachers: number }) {
  const [t, plan] = await Promise.all([getTranslations("aboutPage"), connectDB().then(() => subjectPlan()).catch(() => DEFAULT_SUBJECT_PLAN)]);
  const number = plain(locale), facts = [
    [number.format(new Date().getFullYear() - START), t("facts.years")],
    [`${number.format(4)}–${number.format(12)}`, t("facts.classes")],
    [number.format(planSubjects(plan).length), t("facts.subjects")],
    ...(teachers ? [[number.format(teachers), t("facts.teachers")]] : []),
  ];
  return <dl className="about-facts" data-about-facts>{facts.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

/**
 * The owner's milestones as stops on one winding road. Every stop draws the same bend, turned the other way each time, so
 * the road stays whole for any number of stops. The bus follows the scroll (about.css); without that it is not drawn.
 */
export async function AboutRoad({ milestones, locale }: { milestones: SocialProof["milestones"]; locale: string }) {
  const t = await getTranslations("aboutPage"), proof = await getTranslations("proof"), number = plain(locale);
  const stops = [...milestones].sort((a, b) => a.year - b.year);
  return (
    <section className="content-section about-road" aria-labelledby="about-road-title">
      <div className="wrap">
        <div className="section-head">
          <div className="section-tag">✦ &nbsp; {proof("historyTag")}</div>
          <h2 id="about-road-title">{proof("historyTitle")}</h2>
          <p>{proof("historyDesc")}</p>
        </div>
        <p className="road-start"><Flag size={18} aria-hidden="true" /> <strong>{number.format(START)}</strong> {t("road.start")}</p>
        <div className="road" style={{ "--bends": stops.length / 2 } as CSSProperties}>
          <ol data-about-road={stops.length}>
            {stops.map((stop, i) => {
              const Pin = PINS[i % PINS.length], after = stop.year - START;
              return (
                <li key={`${stop.year}-${i}`}>
                  <p className="road-year">{number.format(stop.year)}{after > 0 && <small>{t("road.after", { n: after, count: number.format(after) })}</small>}</p>
                  <svg viewBox="0 0 240 200" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M119-1L120 0C186.7 66.7 186.7 133.3 120 200L119 201" /><path d="M119-1L120 0C186.7 66.7 186.7 133.3 120 200L119 201" /><path d="M119-1L120 0C186.7 66.7 186.7 133.3 120 200L119 201" pathLength={100} />
                  </svg>
                  <span className="road-pin" aria-hidden="true"><Pin size={22} /></span>
                  <h3>{stop.title[locale === "bn" ? "bn" : "en"]}</h3>
                </li>
              );
            })}
          </ol>
          <div className="road-lane" aria-hidden="true"><span className="road-bus"><span className="theme-keep">
            <svg viewBox="0 0 30 56"><rect x="1" y="1" width="28" height="54" rx="7" /><rect x="5" y="40" width="20" height="8" rx="2.5" /><rect x="6" y="7" width="18" height="26" rx="3" /><path d="M6 15.5h18M6 24.5h18" /></svg>
          </span></span></div>
        </div>
        <div className="road-end" data-road-end>
          <span className="section-tag">{t("road.today")}</span>
          <h3>{t("road.nextTitle")}</h3>
          <p>{t("road.nextText")}</p>
          <Link className="button button-red" href="/trial-class">{t("road.nextButton")} <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  );
}

const STEPS = [["learn", Lightbulb], ["quiz", PencilLine], ["exam", CalendarCheck], ["fix", ListChecks]] as const;
/** What happens around one lesson, in its order. */
export async function AboutTeaching({ locale }: { locale: string }) {
  const t = await getTranslations("aboutPage.teach"), number = plain(locale);
  return (
    <section className="content-section about-teach" aria-labelledby="about-teach-title">
      <div className="wrap">
        <div className="section-head"><h2 id="about-teach-title">{t("title")}</h2><p>{t("text")}</p></div>
        <ol className="teach-steps">{STEPS.map(([key, Icon], i) => (
          <li key={key}><span className="teach-mark"><Icon size={26} aria-hidden="true" /><b aria-hidden="true">{number.format(i + 1)}</b></span><h3>{t(`${key}.title`)}</h3><p>{t(`${key}.text`)}</p></li>
        ))}</ol>
      </div>
    </section>
  );
}

function Face({ person, size }: { person: PublicTeacher; size: string }) {
  const photo = safeImage(person.photoUrl);
  return photo ? <Image src={photo} alt="" fill sizes={size} /> : <span aria-hidden="true">{nameInitial(person.name)}</span>;
}

/** The director, what the center wants, and the faces of the teachers: all from the teachers' list. */
export async function AboutPeople({ faculty, locale }: { faculty: PublicTeacher[]; locale: string }) {
  const [t, pages] = await Promise.all([getTranslations("aboutPage.people"), getTranslations("pages")]);
  const director = faculty.find((person) => person.director), others = faculty.filter((person) => person !== director);
  return (
    <section className="content-section about-people">
      <div className="wrap">
        <div className="people-grid" data-director={!!director}>
          {director && <Link className="people-director" href={`/teachers/${director.id}`} data-about-director>
            <span className="people-photo"><Face person={director} size="(max-width: 800px) 90vw, 260px" /></span>
            <span className="people-words"><small>{pages("director")}</small><strong>{director.name}</strong><span>{director.qualification}</span>
              <em>{pages("learnMore")} <ArrowRight size={16} aria-hidden="true" /></em></span>
          </Link>}
          <article><Target size={26} aria-hidden="true" /><h2>{pages("mission")}</h2><p>{pages("missionDesc")}</p></article>
          <article><Telescope size={26} aria-hidden="true" /><h2>{pages("vision")}</h2><p>{pages("visionDesc")}</p></article>
        </div>
        {others.length > 0 && <Link className="people-faces" href="/teachers" data-about-teachers>
          <span aria-hidden="true">{others.slice(0, 7).map((person) => <i key={person.id}><Face person={person} size="56px" /></i>)}</span>
          <strong>{t("teachers", { count: plain(locale).format(faculty.length) })}</strong>
          <em>{t("meet")} <ArrowRight size={16} aria-hidden="true" /></em>
        </Link>}
      </div>
    </section>
  );
}
