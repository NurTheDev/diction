import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  FileClock,
  GraduationCap,
  Info,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { classShiftWords } from "@/lib/classes/shift-words";
import { formatDate, formatNumber, type Digits } from "@/lib/admin/format";
import { EXAM_TYPE_LABEL_KEYS, type ExamType } from "@/lib/exams/vocab";
import {
  barHeightPct,
  displayShift,
  nextTeachingDay,
  localName,
} from "@/lib/portal/teacher-summary";
import type { TeacherPulse } from "@/lib/portal/teacher-pulse";
import { dayHeading, rangeWord } from "@/lib/routine/time";
import { HomeNotices } from "./home-notices";

/**
 * UX-E · Teacher home workspace: what needs doing today sits above the legacy batch forms and links.
 * Renders only academic data already returned by `getTeacherPulse` (assigned classes, own routine,
 * draft exams awaiting marks, published class performance, notices). Never renders money/guardian data.
 */
export async function TeacherHomePulse({
  pulse,
  digits,
  language,
  canExams = true,
  canWriteExams = true,
}: {
  pulse: TeacherPulse;
  canExams?: boolean;
  canWriteExams?: boolean;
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
  const classLabel = pulse.classes.length === 1 ? pulse.classes[0].name : num(pulse.classes.length);
  const { day: teachDay, isToday } = nextTeachingDay(pulse.schedule);
  const latestPerf = pulse.performance[0] ?? null;
  const chartPoints = [...pulse.performance].slice(0, 6).reverse();

  return (
    <div className="ph-root" data-teacher-home-pulse>
      {pulse.degraded && <p className="notice-box ph-degraded">{t("readError")}</p>}

      <div className="ph-kpis">
        <Link href="/teacher/routine" className="ph-kpi">
          <span className="ph-kpi-icon" aria-hidden="true"><BookOpen size={18} /></span>
          <span className="ph-kpi-label">{t("classes")}</span>
          <strong className="ph-kpi-value">{classLabel}</strong>
        </Link>
        <Link href="/teacher/routine" className="ph-kpi">
          <span className="ph-kpi-icon" aria-hidden="true"><CalendarClock size={18} /></span>
          <span className="ph-kpi-label">{t("periodsWeek")}</span>
          <strong className="ph-kpi-value">{num(pulse.periodsThisWeek)}</strong>
        </Link>
        {canExams && <Link href="/teacher/exams" className="ph-kpi">
          <span className="ph-kpi-icon" aria-hidden="true"><FileClock size={18} /></span>
          <span className="ph-kpi-label">{t("upcomingExams")}</span>
          <strong className="ph-kpi-value">{num(pulse.upcoming.length)}</strong>
        </Link>}
        {canWriteExams && <Link
          href="/teacher/exams"
          className={`ph-kpi${pulse.awaitingMarks.length ? " ph-kpi--alert" : ""}`}
        >
          <span className="ph-kpi-icon" aria-hidden="true"><ClipboardCheck size={18} /></span>
          <span className="ph-kpi-label">{t("awaitingMarks")}</span>
          <strong className="ph-kpi-value">{num(pulse.awaitingMarks.length)}</strong>
        </Link>}
      </div>

      <div className="ph-scope-line">
        <Info size={15} aria-hidden="true" />
        <span>{ex("teacher.scopeNote", { classes: num(pulse.classes.length) })}</span>
      </div>

      <div className="ph-grid">
        <section className="ph-panel" data-teacher-today>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><CalendarClock size={17} /></span>
              <h2>{isToday ? t("todayClasses") : t("nextClasses")}</h2>
            </div>
            <Link href="/teacher/routine" className="ph-link">
              {t("fullRoutine")} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </header>
          {!teachDay ? (
            <p className="ph-empty">
              {pulse.schedule?.today?.rows.length === 0 && pulse.periodsThisWeek > 0
                ? t("noClassesToday")
                : t("noWeekClasses")}
            </p>
          ) : (
            <>
              <p className="ph-subline">
                {isToday ? `${rt("portal.today")} · ` : ""}
                {dayHeading(teachDay.date, digits, language)}
                {" · "}
                {rt("portal.periods", { count: num(teachDay.rows.length) })}
              </p>
              <ul className="ph-row-list">
                {teachDay.rows.map((row, i) => {
                  const r = row as {
                    start: string;
                    end: string;
                    classId: string;
                    className: string;
                    shift: string;
                    room: string;
                    subjectBn: string;
                    subjectEn: string;
                    daily: boolean;
                  };
                  return (
                    <li key={`${r.classId}-${r.start}-${i}`} className="ph-schedule-row">
                      <span className="ph-time">{rangeWord(r.start, r.end, digits)}</span>
                      <div className="ph-row-main">
                        <strong>{localName({ bn: r.subjectBn, en: r.subjectEn }, language)}</strong>
                        <span>
                          {r.className}
                          {r.shift ? ` · ${shiftWord(r.shift)}` : ""}
                          {r.room ? ` · ${rt("portal.roomWord", { room: r.room })}` : ""}
                        </span>
                      </div>
                      {r.daily && <span className="ph-chip">{rt("portal.daily")}</span>}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        {canWriteExams && <section className="ph-panel" data-teacher-awaiting-marks>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><ClipboardCheck size={17} /></span>
              <h2>{t("awaitingMarks")}</h2>
            </div>
            <span className="ph-count-pill">{num(pulse.awaitingMarks.length)}</span>
          </header>
          {pulse.classes.length === 0 ? (
            <div className="ph-empty-block">
              <p className="ph-empty">{t("noClassesAssigned")}</p>
              <p className="ph-help">{t("noClassesAssignedHelp")}</p>
            </div>
          ) : pulse.awaitingMarks.length === 0 ? (
            <p className="ph-empty">{t("allCaughtUp")}</p>
          ) : (
            <ul className="ph-row-list">
              {pulse.awaitingMarks.map((exam) => (
                <li key={exam.id} className="ph-action-row">
                  <div className="ph-row-main">
                    <strong>{exam.name}</strong>
                    <span>
                      {typeWord(exam.type)} · {formatDate(exam.date, digits, language)}
                    </span>
                    {exam.classNames && <span className="ph-muted">{exam.classNames}</span>}
                    <span className="ph-progress-text">
                      {exam.studentCount > 0
                        ? t("markedOf", {
                            marked: num(exam.markedCount),
                            total: num(exam.studentCount),
                          })
                        : ex("teacher.enterMarks")}
                    </span>
                    {exam.studentCount > 0 && (
                      <div className="ph-progress" aria-hidden="true">
                        <span
                          style={{
                            width: `${Math.min(100, Math.round((exam.markedCount / exam.studentCount) * 100))}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                  <Link
                    href={`/teacher/exams/${exam.id}`}
                    className="button button-navy ph-row-cta"
                  >
                    {t("enterMarks")}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>}

        {canExams && <section className="ph-panel" data-teacher-upcoming>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><FileClock size={17} /></span>
              <h2>{t("upcomingExams")}</h2>
            </div>
            <Link href="/teacher/exams" className="ph-link">
              {ex("teacher.portalOpen")} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </header>
          {pulse.upcoming.length === 0 ? (
            <p className="ph-empty">{t("noUpcomingTeacher")}</p>
          ) : (
            <ul className="ph-row-list">
              {pulse.upcoming.map((exam) => (
                <li key={exam.id} className="ph-action-row">
                  <div className="ph-row-main">
                    <strong>{exam.name}</strong>
                    <span>
                      {typeWord(exam.type)} · {formatDate(exam.date, digits, language)}
                    </span>
                    {exam.classNames && <span className="ph-muted">{exam.classNames}</span>}
                  </div>
                  <Link href={`/teacher/exams/${exam.id}`} className="ph-link ph-row-cta">
                    {exam.status === "draft" ? ex("teacher.enterMarks") : ex("teacher.viewMarks")}
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>}

        {canExams && <section className="ph-panel" data-teacher-performance>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><BarChart3 size={17} /></span>
              <h2>{t("perfTitle")}</h2>
            </div>
            {latestPerf && (
              <span className="ph-muted ph-head-meta">
                {formatDate(latestPerf.date, digits, language)}
              </span>
            )}
          </header>
          {!latestPerf ? (
            <p className="ph-empty">{t("perfEmpty")}</p>
          ) : (
            <>
              <p className="ph-help">
                {t("perfLede", { count: num(pulse.performance.length) })}
              </p>
              <div className="ph-perf-stats">
                <div>
                  <span>{t("classAverage")}</span>
                  <strong>{latestPerf.avgPct === null ? "—" : `${num(latestPerf.avgPct)}%`}</strong>
                </div>
                <div>
                  <span>{t("passRate")}</span>
                  <strong>{latestPerf.passRate === null ? "—" : `${num(latestPerf.passRate)}%`}</strong>
                </div>
                <div>
                  <span>{t("aPlusCount")}</span>
                  <strong>{num(latestPerf.aPlus)}</strong>
                </div>
                <div>
                  <span>{t("highestScore")}</span>
                  <strong>{latestPerf.topPct === null ? "—" : `${num(latestPerf.topPct)}%`}</strong>
                </div>
              </div>
              {chartPoints.length > 1 && (
                <div
                  className="ph-bars"
                  role="img"
                  aria-label={`${t("perfTitle")}: ${chartPoints
                    .map((p) => `${p.name} ${p.avgPct === null ? "—" : num(p.avgPct)}`)
                    .join(", ")}`}
                >
                  {chartPoints.map((p) => (
                    <div key={p.examId} className="ph-bar-col" data-perf-point={p.examId}>
                      <span className="ph-bar-val">
                        {p.avgPct === null ? "—" : num(p.avgPct)}
                      </span>
                      <div className="ph-bar-track">
                        <span
                          className="ph-bar-fill"
                          style={{ height: `${barHeightPct(p.avgPct)}%` }}
                        />
                      </div>
                      <span className="ph-bar-label" title={p.name}>
                        {formatDate(p.date, digits, language)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="ph-subline">{t("latestExam", { name: latestPerf.name })}</p>
            </>
          )}
        </section>}

        <section className="ph-panel" data-teacher-classes>
          <header className="ph-panel-head">
            <div className="ph-panel-title">
              <span className="ph-panel-icon" aria-hidden="true"><GraduationCap size={17} /></span>
              <h2>{t("classes")}</h2>
            </div>
            <span className="ph-count-pill">{num(pulse.classes.length)}</span>
          </header>
          {pulse.classes.length === 0 ? (
            <p className="ph-empty">{t("noClassesAssigned")}</p>
          ) : (
            <ul className="ph-chip-grid">
              {pulse.classes.map((c) => (
                <li key={c.id} className="ph-class-chip" data-teacher-class={c.id}>
                  <strong>{c.name}</strong>
                  <span>
                    {t("studentsCount", { count: num(c.students) })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <HomeNotices
          items={pulse.notices}
          allHref="/teacher/notices"
          digits={digits}
          language={language}
        />
      </div>

      <aside className="ph-gaps" data-portal-gaps>
        <strong>{t("gapsTitle")}</strong>
        <p>{t("gapsLede")}</p>
        <ul>
          <li>{t("gapCenterAttendance")}</li>
          <li>{t("gapSubjectTeacher")}</li>
        </ul>
      </aside>
    </div>
  );
}
