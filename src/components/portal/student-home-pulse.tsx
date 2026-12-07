import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  FileClock,
  FileText,
  Info,
  TrendingUp,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ResultTrend } from "@/components/exams/result-history";
import { classShiftWords } from "@/lib/classes/shift-words";
import { formatDate, formatDigits, formatNumber, type Digits } from "@/lib/admin/format";
import { EXAM_TYPE_LABEL_KEYS, type ExamType } from "@/lib/exams/vocab";
import { displayShift, localName } from "@/lib/portal/teacher-summary";
import type { StudentPulse } from "@/lib/portal/student-pulse";
import { rangeWord } from "@/lib/routine/time";
import { HomeNotices } from "./home-notices";

/**
 * UX-E · Student home workspace: today's classes, upcoming class exams, latest published result +
 * improvement trend, and notices — above the legacy batch panels and self-study directory links.
 */
export async function StudentHomePulse({
  pulse,
  digits,
  language,
}: {
  pulse: StudentPulse;
  digits: Digits;
  language: "bn" | "en";
}) {
  const [t, ex, rt, ca] = await Promise.all([
    getTranslations("portalHome"),
    getTranslations("exams"),
    getTranslations("routine"),
    getTranslations("classAdmin"),
  ]);
  const bnShifts = await classShiftWords().catch(() => []);
  const num = (n: number) => formatNumber(n, digits);
  const typeWord = (type: string) =>
    ex(EXAM_TYPE_LABEL_KEYS[type as ExamType] || "typeLabels.other");
  const shiftWord = (word: string) => {
    const key = displayShift(word, bnShifts);
    if (key === "morning") return ca("shiftMorning");
    if (key === "day") return ca("shiftDay");
    if (key === "evening") return ca("shiftEvening");
    return word;
  };

  const latest = pulse.history?.results[0] ?? null;
  const sheet = pulse.todaySheet;
  const isHoliday = !!sheet && (sheet.status === "holiday" || (!sheet.stored && sheet.dayType === "off"));
  const isExamDay = !!sheet && !isHoliday && sheet.dayType === "exam";
  const examOnly = isExamDay && sheet.examMode === "exam";
  const classLine = pulse.className
    ? `${pulse.className}${pulse.shift ? ` · ${shiftWord(pulse.shift)}` : ""}`
    : "—";

  return (
    <div className="ph-root" data-student-home-pulse>
      {pulse.degraded && <p className="notice-box ph-degraded">{t("readError")}</p>}
      {pulse.onHold && (
        <p className="notice-box" data-student-on-hold>
          <Info size={15} aria-hidden="true" /> {t("onHoldNote")}
        </p>
      )}

      {pulse.studentId && (
        <div className="ph-id-strip" data-student-identity>
          <strong>{pulse.name}</strong>
          {pulse.idLabel && (
            <span>
              {t("studentId")}: {formatDigits(pulse.idLabel, digits)}
            </span>
          )}
          {pulse.roll && <span>{t("roll", { roll: formatDigits(pulse.roll, digits) })}</span>}
          {pulse.className && <span>{classLine}</span>}
        </div>
      )}

      <div className="ph-kpis">
        <div className="ph-kpi">
          <span className="ph-kpi-icon" aria-hidden="true"><BookOpen size={18} /></span>
          <span className="ph-kpi-label">{t("classes")}</span>
          <strong className="ph-kpi-value ph-kpi-value--text">{classLine}</strong>
        </div>
        <Link href="/dashboard/results" className="ph-kpi">
          <span className="ph-kpi-icon" aria-hidden="true"><FileText size={18} /></span>
          <span className="ph-kpi-label">{t("publishedResults")}</span>
          <strong className="ph-kpi-value">{num(pulse.history?.results.length ?? 0)}</strong>
        </Link>
        <Link href="/dashboard/results" className="ph-kpi">
          <span className="ph-kpi-icon" aria-hidden="true"><Award size={18} /></span>
          <span className="ph-kpi-label">{t("latestResult")}</span>
          <strong className="ph-kpi-value">
            {!latest
              ? "—"
              : latest.absent
                ? t("absent")
                : `${num(Math.round(latest.percentage * 10) / 10)}% · ${latest.grade}`}
          </strong>
        </Link>
        <Link href="/dashboard/results" className="ph-kpi">
          <span className="ph-kpi-icon" aria-hidden="true"><TrendingUp size={18} /></span>
          <span className="ph-kpi-label">{t("averageScore")}</span>
          <strong className="ph-kpi-value">
            {pulse.averagePct === null ? "—" : `${num(pulse.averagePct)}%`}
          </strong>
        </Link>
      </div>

      <div className="ph-grid">
        <section className="ph-panel" data-student-today>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><CalendarClock size={17} /></span>
              <h2>{t("todayClasses")}</h2>
            </div>
            <span className="ph-chip">{t("todayBadge")}</span>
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
        </section>

        <section className="ph-panel" data-student-upcoming>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><FileClock size={17} /></span>
              <h2>{t("upcomingExams")}</h2>
            </div>
            <span className="ph-count-pill">{num(pulse.upcoming.length)}</span>
          </header>
          {pulse.upcoming.length === 0 ? (
            <p className="ph-empty">{t("noUpcomingStudent")}</p>
          ) : (
            <ul className="ph-row-list">
              {pulse.upcoming.map((exam) => (
                <li key={exam.id} className="ph-schedule-row" data-student-upcoming-exam={exam.id}>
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
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ph-panel" data-student-latest-result>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><Award size={17} /></span>
              <h2>{t("latestResult")}</h2>
            </div>
            <Link href="/dashboard/results" className="ph-link">
              {ex("results.portalOpen")} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </header>
          {!latest || !pulse.history ? (
            <div className="ph-empty-block">
              <p className="ph-empty">{t("noResultsYet")}</p>
              <p className="ph-help">{t("noResultsHelp")}</p>
            </div>
          ) : (
            <>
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
                {pulse.history.results.length > 1 && (
                  <span className="ph-muted">
                    {t("recentResults")}: {num(pulse.history.results.length)}
                  </span>
                )}
              </div>
            </>
          )}
        </section>

        {pulse.history ? (
          <div className="ph-panel-host">
            <ResultTrend history={pulse.history} digits={digits} language={language} />
          </div>
        ) : (
          <section className="ph-panel">
            <header className="ph-panel-head">
              <div className="ph-panel-title">
                <span className="ph-panel-icon" aria-hidden="true"><TrendingUp size={17} /></span>
                <h2>{ex("results.trendTitle")}</h2>
              </div>
            </header>
            <p className="ph-empty">{t("noResultsYet")}</p>
          </section>
        )}

        <div className="ph-span-2">
          <HomeNotices
            items={pulse.notices}
            allHref="/dashboard/notices"
            digits={digits}
            language={language}
          />
        </div>
      </div>

      <aside className="ph-gaps" data-portal-gaps>
        <strong>{t("gapsTitle")}</strong>
        <p>{t("gapsLede")}</p>
        <ul>
          <li>{t("gapStudentAttendance")}</li>
          <li>{t("gapStudyPlan")}</li>
        </ul>
      </aside>
    </div>
  );
}
