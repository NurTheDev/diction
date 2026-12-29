import { Link } from "@/i18n/navigation";
import type { LearnerView } from "@/lib/academic-read";
import { signOut } from "@/lib/auth";
import { formatDate, formatDigits, formatMonth, formatNumber } from "@/lib/admin/format";
import { dhakaDay } from "@/lib/admin/today";
import type { ChildAcademics } from "@/lib/portal/student-pulse";
import { TextSizeToggle } from "@/components/theme/text-size-toggle";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { ArrowRight, Award, CalendarCheck, Flame, LogOut, ShieldCheck, Sparkles } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

/**
 * One learner at a glance. A parent sees a card for each child: did they come today, how the last exam
 * went, what is next. A student's own home (`own`) shows the attendance part only, because the name and
 * the exams are already on that page.
 */
export async function Learner({
  view,
  locale,
  academics,
  own = false,
  children,
}: {
  view: LearnerView;
  locale: string;
  academics?: ChildAcademics | null;
  own?: boolean;
  /** More about this child, under the facts. */
  children?: ReactNode;
}) {
  const [t, ph, ex] = await Promise.all([getTranslations("academic"), getTranslations("portalHome"), getTranslations("exams")]);
  const language = locale === "en" ? "en" : "bn";
  const number = (n: number) => formatNumber(n, language);
  const grade = view.grade.trim();
  const gradeText =
    grade === "—"
      ? "—"
      : /^\d+(?:\.\d+)?$/.test(grade)
        ? number(Number(grade))
        : view.grade;
  const streak = view.streak;
  const badges = streak
    ? [
        { key: "streak5", label: t("badgeStreak5"), earned: streak.badges.streak5 },
        { key: "streak10", label: t("badgeStreak10"), earned: streak.badges.streak10 },
        { key: "streak20", label: t("badgeStreak20"), earned: streak.badges.streak20 },
        { key: "fullMonth", label: t("badgeFullMonth"), earned: streak.badges.fullMonth },
      ]
    : [];
  const [only] = view.batches;
  // One class with nothing more to say fits in the name line; older batches keep their own rows.
  const oneLine = view.batches.length === 1 && !only.subjects?.length;
  const classLine = [
    oneLine ? only.name : `${/^[\d.]+$/.test(grade) ? `${t("class")} ` : ""}${gradeText}`,
    oneLine ? only.schedule : "",
    view.school,
  ].filter(Boolean).join(" · ");
  const today = dhakaDay();
  const todayMark = view.attendance.find((roll) => roll.day === today);
  const came = view.attendance.filter((roll) => roll.status !== "absent").length;
  const latest = academics?.history?.results[0];
  const next = academics?.upcoming[0];
  const base = own ? "/dashboard" : "/parent";
  if (own && !view.attendance.length && (oneLine || !view.batches.length)) return null;

  return (
    <section className="ph-panel learner-card" data-learner={view.id}>
      {own ? (
        <header className="ph-panel-head">
          <div className="ph-panel-title">
            <span className="ph-panel-icon" aria-hidden="true"><CalendarCheck size={17} /></span>
            <h2>{t("attendance")}</h2>
          </div>
          <Link href={`${base}/history`} className="ph-link">{ph("seeAll")} <ArrowRight size={14} aria-hidden="true" /></Link>
        </header>
      ) : (
        <header className="learner-head">
          <span className="learner-avatar" aria-hidden="true">{view.name.trim().charAt(0)}</span>
          <div>
            <h2>{view.name}</h2>
            <p>{classLine}</p>
          </div>
          {todayMark && (
            <span className={`learner-today ${todayMark.status}`} data-today-mark={todayMark.status}>
              {ph("todayBadge")}: {t(todayMark.status)}
            </span>
          )}
        </header>
      )}

      {academics && (
        <div className="learner-facts">
          <Link href={`/parent/results?student=${view.id}`} data-learner-result>
            <span>{ph("latestResult")}</span>
            <strong>
              {!latest ? "—" : latest.absent ? ph("absent") : `${number(Math.round(latest.percentage * 10) / 10)}% · ${latest.grade}`}
            </strong>
            <small>{latest ? latest.name : ph("noResultsShort")}</small>
          </Link>
          <Link href={`/parent/exam-routine?student=${view.id}`} data-learner-next-exam>
            <span>{ph("nextExam")}</span>
            <strong>{next ? formatDate(next.date, language, language) : "—"}</strong>
            <small>{next ? next.name : ph("noExamShort")}</small>
          </Link>
        </div>
      )}

      {children}

      {!oneLine && view.batches.length > 0 && (
        <div className="batch-list">
          {view.batches.map((b) => (
            <div className="batch-row" key={b.id}>
              <strong>{b.name}</strong>
              <span>{b.schedule || t("noRoutine")}</span>
              {!!b.subjects?.length&&<span className="batch-subject-portal" data-batch-subjects>{t("batchSubjects")}: {b.subjects.map(subject=>`${subject.name} — ${subject.teachers.join(', ')}`).join(' · ')}</span>}
            </div>
          ))}
        </div>
      )}

      {view.attendance.length > 0 ? (
        <div className="learner-rolls">
          <p className="learner-rolls-line">
            <strong>{ph("attendedOf", { count: number(came), total: number(view.attendance.length) })}</strong>
            {!own && <Link href={`${base}/history`} className="ph-link">{ph("seeAll")} <ArrowRight size={14} aria-hidden="true" /></Link>}
          </p>
          <ol className="learner-days">
            {[...view.attendance].reverse().map((roll) => (
              <li key={roll.id} className={roll.status} title={`${formatDate(roll.day, language, language)}: ${t(roll.status)}`}>
                <span aria-hidden="true">{formatDigits(String(Number(roll.day.slice(8))), language)}</span>
                <span className="sr-only">{formatDate(roll.day, language, language)}: {t(roll.status)}</span>
              </li>
            ))}
          </ol>
          {streak && (
            <div className="attendance-streak" data-attendance-streak>
              <p className="attendance-streak-now">
                <Flame size={18} aria-hidden="true" />
                <strong data-attendance-streak-current={streak.current}>{number(streak.current)}</strong>
                <span>{t("streakUnit")}</span>
              </p>
              <ul className="attendance-badges" aria-label={t("attendanceBadges")}>
                {badges.map((badge) => (
                  <li
                    key={badge.key}
                    className={`attendance-badge ${badge.earned ? "is-earned" : "is-locked"}`}
                    data-streak-badge={badge.key}
                    data-earned={badge.earned ? "true" : "false"}
                    aria-label={`${badge.label} — ${badge.earned ? t("badgeEarned") : t("badgeLocked")}`}
                  >
                    <Award size={13} aria-hidden="true" />
                    {badge.label}
                    {badge.key === "fullMonth" && badge.earned && streak.fullMonth && (
                      <span className="attendance-badge-meta">{formatMonth(streak.fullMonth, language, language)}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="ph-help">{t("noAttendance")}</p>
      )}
    </section>
  );
}

/** The top of every portal page. The home greets and holds the account buttons; the others say which page it is. */
export async function PortalHero({
  title,
  name,
  facts,
  preview = false,
  home = preview,
}: {
  title: string;
  name: string;
  /** One line under the greeting: the class, the shift, the ID. */
  facts?: string;
  preview?: boolean;
  home?: boolean;
}) {
  const [t, r, nav, locale] = await Promise.all([getTranslations("academic"), getTranslations("recovery"), getTranslations("nav"), getLocale()]);
  async function logout() {
    "use server";
    await signOut({ redirectTo: `/${locale}` });
  }
  return (
    <section className="portal-hero">
      <div className="wrap">
        <div className="portal-eyebrow">
          <Sparkles size={15} /> {preview ? t("preview") : title}
        </div>
        <h1>{home ? <>{t("welcome")} {name}</> : title}</h1>
        {home ? <p>{preview ? t("previewDesc") : facts || t("portalDesc")}</p> : <p><Link href="/portal">← {t("backToPortal")}</Link> · {name}</p>}
        {home && !preview && (
          <div className="portal-anchor">
            <ThemeToggle darkLabel={nav("themeDark")} lightLabel={nav("themeLight")} />
            <TextSizeToggle label={nav("textLarge")} />
            <Link href="/account/security" title={r("security")} aria-label={r("security")}><ShieldCheck size={18} aria-hidden="true" /></Link>
            <form action={logout}>
              <button className="portal-signout" title={t("logout")} aria-label={t("logout")}><LogOut size={18} aria-hidden="true" /></button>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
