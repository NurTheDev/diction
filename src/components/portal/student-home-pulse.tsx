import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  Award,
  CalendarClock,
  FileClock,
  Info,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ResultTrend } from "@/components/exams/result-history";
import { formatDate, formatNumber, type Digits } from "@/lib/admin/format";
import { EXAM_TYPE_LABEL_KEYS, type ExamType } from "@/lib/exams/vocab";
import { localName } from "@/lib/portal/teacher-summary";
import type { StudentPulse } from "@/lib/portal/student-pulse";
import { daysLeft } from "@/lib/content/home-season";
import { dayHeading, rangeWord } from "@/lib/routine/time";
import { HomeNotices } from "./home-notices";

/**
 * The student's home: the day's classes, the next exams and the last result first, then `children`
 * (all pages, attendance), then the trend of the results, and notices. A card with nothing in it is not drawn.
 */
export async function StudentHomePulse({
  pulse,
  digits,
  language,
  children,
}: {
  pulse: StudentPulse;
  digits: Digits;
  language: "bn" | "en";
  children?: ReactNode;
}) {
  const [t, ex, rt] = await Promise.all([
    getTranslations("portalHome"),
    getTranslations("exams"),
    getTranslations("routine"),
  ]);
  const num = (n: number) => formatNumber(n, digits);
  const typeWord = (type: string) =>
    ex(EXAM_TYPE_LABEL_KEYS[type as ExamType] || "typeLabels.other");

  const latest = pulse.history?.results[0] ?? null;
  // In the evening, or on a day off, the next day's classes are what a student opens this for.
  const tomorrow = pulse.tomorrowSheet?.periods.length && pulse.tomorrowSheet.status !== "holiday" ? pulse.tomorrowSheet : null;
  const sheet = tomorrow ?? pulse.todaySheet;
  const isHoliday = !!sheet && (sheet.status === "holiday" || (!sheet.stored && sheet.dayType === "off"));
  const isExamDay = !!sheet && !isHoliday && sheet.dayType === "exam";
  const examOnly = isExamDay && sheet.examMode === "exam";

  return (
    <div className="ph-root" data-student-home-pulse>
      {pulse.degraded && <p className="notice-box ph-degraded">{t("readError")}</p>}
      {pulse.onHold && (
        <p className="notice-box" data-student-on-hold>
          <Info size={15} aria-hidden="true" /> {t("onHoldNote")}
        </p>
      )}

      <div className="ph-grid">
        {pulse.studentId && <section className="ph-panel" data-student-today={tomorrow ? "tomorrow" : "today"}>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><CalendarClock size={17} /></span>
              <h2>{tomorrow ? t("tomorrowClasses") : t("todayClasses")}</h2>
            </div>
            {sheet && <span className="ph-muted ph-head-meta">{dayHeading(sheet.date, digits, language)}</span>}
          </header>
          {!sheet ? (
            <p className="ph-empty">{rt("portal.noneDay")}</p>
          ) : isHoliday ? (
            <div className="ph-empty-block">
              <p className="ph-empty">{rt("daily.holidayBanner")}</p>
              <p className="ph-help">
                {sheet.holidayReason || (!sheet.stored ? rt("day.type.off") : t("holidayToday"))}
              </p>
            </div>
          ) : (
            <>
              {isExamDay && (
                <p className="ph-banner">
                  {rt("daily.examBanner")}
                  {localName({ bn: sheet.examSubjectBn, en: sheet.examSubjectEn }, language)
                    ? ` · ${localName({ bn: sheet.examSubjectBn, en: sheet.examSubjectEn }, language)}`
                    : ""}
                </p>
              )}
              {examOnly ? (
                <p className="ph-empty">{rt("daily.examOnlyBanner")}</p>
              ) : sheet.periods.length === 0 ? (
                <p className="ph-empty">{rt("portal.noneDay")}</p>
              ) : (
                <ul className="ph-row-list">
                  {sheet.periods.map((p) => (
                    <li key={p.id} className="ph-schedule-row">
                      <span className="ph-time">{rangeWord(p.start, p.end, digits)}</span>
                      <div className="ph-row-main">
                        <strong>
                          {localName({ bn: p.subjectBn, en: p.subjectEn }, language)}
                        </strong>
                        <span>
                          {[p.teacherName, p.room ? rt("portal.roomWord", { room: p.room }) : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>}

        {pulse.upcoming.length > 0 && <section className="ph-panel" data-student-upcoming data-dashboard-exam-routine>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><FileClock size={17} /></span>
              <h2>{t("upcomingExams")}</h2>
            </div>
            <Link href="/dashboard/exam-routine" className="ph-link">
              {t("fullRoutine")} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </header>
            <ul className="ph-row-list">
              {pulse.upcoming.map((exam, at) => (
                <li key={exam.id} className={`ph-schedule-row${at ? "" : " ph-exam-next"}`} data-student-upcoming-exam={exam.id}>
                  {!at && <p className="ph-exam-count" data-exam-left={daysLeft(exam.date)}><b>{daysLeft(exam.date) ? num(daysLeft(exam.date)) : t("examToday")}</b>{daysLeft(exam.date) > 0 && <small>{t("examDaysLeft")}</small>}</p>}
                  <time className="ph-date-pill" dateTime={exam.date}>
                    {formatDate(exam.date, digits, language)}
                  </time>
                  <div className="ph-row-main">
                    <strong>{exam.name}</strong>
                    <span>
                      {[
                        typeWord(exam.type),
                        exam.subjectCount
                          ? t("subjectsLine", { count: num(exam.subjectCount) })
                          : "",
                        exam.fullTotal
                          ? t("fullMarksShort", { marks: num(exam.fullTotal) })
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {exam.syllabus && <p className="exam-routine-syllabus">{exam.syllabus}</p>}
                  </div>
                </li>
              ))}
            </ul>
        </section>}

        {latest && pulse.history && <section className="ph-panel" data-student-latest-result>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><Award size={17} /></span>
              <h2>{t("latestResult")}</h2>
            </div>
            <Link href="/dashboard/results" className="ph-link">
              {ex("results.portalOpen")} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </header>
              <div className="ph-result-hero">
                <div className="ph-row-main">
                  <strong>{latest.name}</strong>
                  <span>
                    {typeWord(latest.type)} · {formatDate(latest.date, digits, language)}
                  </span>
                </div>
                {latest.absent ? (
                  <span className="ph-grade-badge ph-grade-badge--muted">{t("absent")}</span>
                ) : (
                  <span className="ph-grade-badge">{latest.grade}</span>
                )}
              </div>
              {!latest.absent && (
                <div className="ph-perf-stats ph-perf-stats--three">
                  <div>
                    <span>{ex("col.total")}</span>
                    <strong>
                      {num(latest.total)}/{num(latest.fullTotal)}
                    </strong>
                  </div>
                  <div>
                    <span>{ex("col.percentage")}</span>
                    <strong>{num(Math.round(latest.percentage * 100) / 100)}%</strong>
                  </div>
                  <div>
                    <span>{ex("col.rank")}</span>
                    <strong>
                      {latest.position ? num(latest.position) : ex("results.positionNone")}
                    </strong>
                  </div>
                </div>
              )}
              <div className="ph-actions">
                <Link
                  href={`/dashboard/results?student=${pulse.studentId}&report=${latest.examId}`}
                  className="button button-navy"
                >
                  {t("reportCard")} <ArrowRight size={14} aria-hidden="true" />
                </Link>
                {pulse.averagePct !== null && pulse.history.results.length > 1 && (
                  <span className="ph-muted">{t("averageScore")}: {num(pulse.averagePct)}%</span>
                )}
              </div>
        </section>}
      </div>

      {children}

      <div className="ph-grid">
        {pulse.history && pulse.history.trend.points.length > 1 && (
          <div className="ph-panel-host">
            <ResultTrend history={pulse.history} digits={digits} language={language} />
          </div>
        )}

        {pulse.notices.length > 0 && <div className="ph-span-2">
          <HomeNotices
            items={pulse.notices}
            allHref="/dashboard/notices"
            digits={digits}
            language={language}
          />
        </div>}
      </div>
    </div>
  );
}
