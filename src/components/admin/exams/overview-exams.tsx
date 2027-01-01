/**
 * UX-D · Overview exam pulse panel: upcoming exam dates beside held exams still waiting for marks,
 * each one tap away from its marks grid. Rendered on the server from `loadWorkspacePulse`.
 */
import { Link } from "@/i18n/navigation";
import { formatDate, formatNumber, type Digits } from "@/lib/admin/format";
import type { PulseExam, WorkspacePulse } from "@/lib/admin/workspace-pulse";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  PenLine,
  Plus,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { CardRetry } from "@/components/admin/card-retry";

function dayBadge(
  iso: string,
  today: string,
  t: (key: string) => string,
): string | null {
  if (iso === today) return t("todayBadge");
  const next = new Date(`${today}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  if (iso === next.toISOString().slice(0, 10)) return t("tomorrowBadge");
  return null;
}

export async function OverviewExams({
  pulse,
  digits,
  canCreate,
}: {
  pulse: WorkspacePulse;
  digits: Digits;
  canCreate: boolean;
}) {
  const [t, locale] = await Promise.all([
    getTranslations("adminRedesign.workspace"),
    getLocale(),
  ]);
  const lang = locale === "en" ? "en" : "bn";
  const num = (n: number) => formatNumber(n, digits);
  const dateOf = (iso: string) =>
    formatDate(`${iso}T00:00:00+06:00`, digits, lang);

  const renderRow = (exam: PulseExam, mode: "upcoming" | "marks") => {
    const badge = mode === "upcoming" ? dayBadge(exam.date, pulse.today, (k) => t(k as "todayBadge")) : null;
    const daysAgo = mode === "marks" ? Math.round((Date.parse(`${pulse.today}T00:00:00Z`)-Date.parse(`${exam.date}T00:00:00Z`))/86_400_000) : 0;
    return (
      <li className="oxp-row" key={`${mode}-${exam.id}`}>
        <Link href={`/admin/center-exams/${exam.id}`} className="oxp-main">
          <span className="oxp-top">
            <strong>{exam.name}</strong>
            {badge && <span className="oxp-day">{badge}</span>}
            {daysAgo > 0 && <span className="oxp-day">{t("daysAgo", {count:num(daysAgo)})}</span>}
          </span>
          <span className="oxp-meta">
            <span>{dateOf(exam.date)}</span>
            {exam.classes.length > 0 && <span>{exam.classes.join(", ")}</span>}
            <span>
              {mode === "upcoming"
                ? t("subjectsCount", { count: num(exam.subjectCount) })
                : t("resultsCount", { count: num(exam.results) })}
            </span>
          </span>
        </Link>
        <Link
          href={`/admin/center-exams/${exam.id}`}
          className={`oxp-action ${mode === "marks" ? "oxp-action-primary" : ""}`}
          aria-label={`${mode === "marks" ? t("enterMarks") : t("viewExam")}: ${exam.name}`}>
          {mode === "marks" ? (
            <PenLine size={14} aria-hidden="true" />
          ) : (
            <ArrowRight size={14} aria-hidden="true" />
          )}
          <span>{mode === "marks" ? t("enterMarks") : t("viewExam")}</span>
        </Link>
      </li>
    );
  };

  return (
    <section className="ov-panel oxp" aria-labelledby="oxp-title" data-exam-pulse>
      <div className="ov-panel-head">
        <h2 id="oxp-title">
          <ClipboardCheck size={18} aria-hidden="true" className="oxp-title-icon" />
          {t("examPulseTitle")}
        </h2>
        <div className="oxp-head-links">
          {canCreate && (
            <Link href="/admin/center-exams?new=1" className="ov-link">
              <Plus size={14} aria-hidden="true" />
              {t("newExam")}
            </Link>
          )}
          <Link href="/admin/center-exams" className="ov-link">
            {t("viewAll")}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
      <p className="oxp-lede">{t("examPulseLede")}</p>

      {pulse.error ? (
        <div className="ov-empty oxp-error" role="alert">
          <AlertCircle size={26} aria-hidden="true" />
          <strong>{t("pulseError")}</strong>
          <CardRetry label={t("retry")}/>
        </div>
      ) : (
        <div className="oxp-sections">
          <div className="oxp-section">
            <h3 className="oxp-subhead">
              <CalendarDays size={14} aria-hidden="true" />
              {t("upcoming")}
              {pulse.upcoming.length > 0 && (
                <span className="ov-count">{num(pulse.upcoming.length)}</span>
              )}
            </h3>
            {pulse.upcoming.length ? (
              <ul className="oxp-list">
                {pulse.upcoming.map((exam) => renderRow(exam, "upcoming"))}
              </ul>
            ) : (
              <div className="oxp-empty-inline">
                <strong>{t("emptyUpcoming")}</strong>
                <span>{t("emptyUpcomingHelp")}</span>
                {canCreate && (
                  <Link href="/admin/center-exams?new=1" className="oxp-inline-cta">
                    <Plus size={14} aria-hidden="true" />
                    {t("newExam")}
                  </Link>
                )}
              </div>
            )}
          </div>

          <div className="oxp-section">
            <h3 className="oxp-subhead">
              <PenLine size={14} aria-hidden="true" />
              {t("awaitingMarks")}
              {pulse.awaitingMarks.length > 0 && (
                <span className="ov-count">{num(pulse.awaitingMarks.length)}</span>
              )}
            </h3>
            {pulse.awaitingMarks.length ? (
              <ul className="oxp-list">
                {pulse.awaitingMarks.map((exam) => renderRow(exam, "marks"))}
              </ul>
            ) : (
              <p className="oxp-calm">{t("allMarked")}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
