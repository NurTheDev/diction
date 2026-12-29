import { getTranslations } from "next-intl/server";
import { ArrowRight, Bot } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { admissionCardYear, nearEvents, type HomeCards, type HomeText } from "@/lib/content/home-season";
import { intakeEnabled } from "@/lib/service-status";
import { HomeAskBox } from "./home-ask";

function CardLink({ link, label }: { link: string; label: string }) {
  if (!link || !label) return null;
  const inside = <>{label} <ArrowRight size={16} aria-hidden="true" /></>;
  return link.startsWith("/") ? <Link href={link}>{inside}</Link> : <a href={link} target="_blank" rel="noreferrer">{inside}</a>;
}

/** What is near now, as the owner wrote it in Website settings: days left on tear-off pages, and next year's admission. */
export async function HomeSeason({ cards, locale }: { cards: HomeCards; locale: string }) {
  const events = nearEvents(cards.events), { admission } = cards;
  // Without a form of our own there is nothing to invite to, unless the owner points somewhere else.
  const year = intakeEnabled() || admission.link && !admission.link.startsWith("/admission") ? admissionCardYear(admission.show) : null;
  if (!events.length && !year) return null;
  const t = await getTranslations("homeStart.season"), say = (text: HomeText) => (locale === "en" && text.en) || text.bn;
  const plain = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en", { useGrouping: false });
  const date = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <section className="home-season" aria-label={t("label")} data-home-season>
      <div className="wrap">
        {events.map((event) => (
          <article key={event.day + event.title.bn} className="season-exam" data-countdown={event.day} data-left={event.left}>
            <p className="season-days" aria-label={event.left ? t("left", { count: plain.format(event.left) }) : t("today")}>
              {event.left ? <>
                <span aria-hidden="true">{[...plain.format(event.left)].map((digit, i) => <b key={i} style={{ animationDelay: `${i * 130}ms` }}>{digit}</b>)}</span>
                <small aria-hidden="true">{t("days")}</small></> : <span aria-hidden="true"><b className="season-today">{t("today")}</b></span>}
            </p>
            <div>
              <h2>{say(event.title)}</h2>
              <p>{`${say(event.text)} ${date.format(new Date(`${event.day}T00:00:00Z`))}`.trim()}</p>
              <CardLink link={event.link} label={say(event.button)} />
            </div>
          </article>
        ))}
        {year && (
          <article className="season-admission" data-admission-year={year}>
            <span className="season-form" aria-hidden="true"><i /><i /><i /><b>{plain.format(year)}</b></span>
            <div>
              <h2>{say(admission.title) || t("admission", { year: plain.format(year) })}</h2>
              <p>{say(admission.text) || t("admissionText")}</p>
              <CardLink link={admission.link || "/admission"} label={say(admission.button) || t("apply")} />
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
