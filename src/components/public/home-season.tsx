import { getTranslations } from "next-intl/server";
import { ArrowRight, Bot } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { admissionYear, examCountdowns, type ExamDays } from "@/lib/content/home-season";
import { intakeEnabled } from "@/lib/service-status";
import { HomeAskBox } from "./home-ask";

/** What is near now: the days left to the board exams on tear-off pages, and next year's admission in its season. */
export async function HomeSeason({ examDays, locale }: { examDays: ExamDays; locale: string }) {
  const exams = examCountdowns(examDays), year = intakeEnabled() ? admissionYear() : null; // no form, no invitation
  if (!exams.length && !year) return null;
  const t = await getTranslations("homeStart.season");
  const language = locale === "bn" ? "bn-BD" : "en", plain = new Intl.NumberFormat(language, { useGrouping: false });
  const date = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <section className="home-season" aria-label={t("label")} data-home-season>
      <div className="wrap">
        {exams.map(({ exam, day, year: of, left }) => (
          <article key={exam} className="season-exam" data-countdown={exam} data-left={left}>
            <p className="season-days" aria-label={t("left", { count: plain.format(left) })}>
              <span aria-hidden="true">{[...plain.format(left)].map((digit, i) => <b key={i} style={{ animationDelay: `${i * 130}ms` }}>{digit}</b>)}</span>
              <small aria-hidden="true">{t("days")}</small>
            </p>
            <div>
              <h2>{t(exam, { year: plain.format(of) })}</h2>
              <p>{t("starts", { date: date.format(new Date(`${day}T00:00:00Z`)) })}</p>
              <Link href={`/courses?grade=${exam}-model-test`}>{t("model")} <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
          </article>
        ))}
        {year && (
          <article className="season-admission" data-admission-year={year}>
            <span className="season-form" aria-hidden="true"><i /><i /><i /><b>{plain.format(year)}</b></span>
            <div>
              <h2>{t("admission", { year: plain.format(year) })}</h2>
              <p>{t("admissionText")}</p>
              <Link href="/admission">{t("apply")} <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
          </article>
        )}
      </div>
    </section>
  );
}

/** A question box that works at once: it opens the study helper with the question written in, for the visitor to send. */
export async function HomeAsk({ locale }: { locale: string }) {
  const t = await getTranslations("homeStart.ask");
  const samples = (["one", "two", "three"] as const).map((key) => t(`sample.${key}`));
  return (
    <article className="home-ask" aria-labelledby="home-ask-title" data-home-ask>
      <header>
        <span aria-hidden="true"><Bot size={26} /></span>
        <div>
          <h2 id="home-ask-title">{t("title")}</h2>
          <p>{t("text")}</p>
        </div>
      </header>
      <HomeAskBox action={`/${locale}/study-buddy`} samples={samples} words={{ label: t("label"), send: t("send") }} />
      <small>{t("note")}</small>
    </article>
  );
}
