import { Link } from "@/i18n/navigation";
import {
  ArrowLeft,
  Flame,
  Sparkles,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Chat } from "./chat";
import { FocusTimer } from "./focus-timer";
import { MathChallenge } from "./math-challenge";
import { Planner, type PlannerValue } from "./planner";

export type StudyView = {
  question: string;
  completed: boolean;
  xp: number;
  streak: number;
  focusSessions: number;
  today: string;
  planner: PlannerValue;
};

type StudyLabProps = {
  view: StudyView;
  preview?: boolean;
  enabled?: boolean;
  aiEnabled?: boolean;
  locale: string;
};

type StatTone = "default" | "green" | "orange";

type Stat = {
  icon: LucideIcon;
  tone: StatTone;
  label: string;
  value: string;
  unit?: string;
};

export async function StudyLab({
  view,
  preview = false,
  enabled = true,
  aiEnabled = false,
  locale,
}: StudyLabProps) {
  const t = await getTranslations("study");

  const isBn = locale === "bn";
  const formatter = new Intl.NumberFormat(isBn ? "bn-BD" : "en");
  const n = (v: number) => formatter.format(v);

  // Localize any digits found inside the question string (handles decimals too).
  const question = isBn
    ? view.question.replace(/\d+(\.\d+)?/g, (x) => n(Number(x)))
    : view.question;

  const locked = preview || !enabled;
  const dash = "—";

  const stats: Stat[] = [
    {
      icon: Sparkles,
      tone: "default",
      label: t("xp"),
      value: preview ? dash : n(view.xp),
    },
    {
      icon: Flame,
      tone: "green",
      label: t("streak"),
      value: preview ? dash : n(view.streak),
      unit: t("streakUnit"),
    },
    {
      icon: Timer,
      tone: "orange",
      label: t("focusCount"),
      value: preview ? dash : n(view.focusSessions),
    },
  ];

  return (
    <>
      <section className="study-hero" aria-labelledby="study-title">
        <div className="wrap">
          <Link
            href={preview ? "/portal-preview" : "/dashboard"}
            className="study-back">
            <ArrowLeft size={15} aria-hidden="true" />
            {t("back")}
          </Link>

          <span className="study-eyebrow">
            <Sparkles size={14} aria-hidden="true" /> {t("tag")}
          </span>

          <h1 id="study-title">{t("title")}</h1>
          <p>{t("description")}</p>
        </div>
      </section>

      <section className="study-area" aria-label={t("title")}>
        <div className="wrap study-container">
          <p>
            <a href="#ai-study-buddy" className="button button-navy">
              {t("goToStudyBuddy")}
            </a>
          </p>

          {locked && (
            <div className="notice-box" role="status">
              {preview ? t("previewNote") : t("unavailable")}
            </div>
          )}

          <ul className="study-stats" aria-label={t("tag")}>
            {stats.map(({ icon: Icon, tone, label, value, unit }) => (
              <li key={label}>
                <span
                  className={`study-stat-icon${tone !== "default" ? ` ${tone}` : ""}`}
                  aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span>{label}</span>
                <strong>
                  {value}
                  {unit && (
                    <>
                      {" "}
                      <small>{unit}</small>
                    </>
                  )}
                </strong>
              </li>
            ))}
          </ul>

          <div className="study-grid">
            <MathChallenge
              question={question}
              completed={view.completed}
              preview={locked}
            />
            <FocusTimer preview={locked} />
            <Planner
              initial={view.planner}
              today={view.today}
              preview={locked}
            />
            <Chat enabled={!preview && enabled && aiEnabled} />
          </div>

          <div className="portal-coming">
            <strong>{t("coming")}</strong>
            <p>{t("comingText")}</p>
          </div>
        </div>
      </section>
    </>
  );
}
