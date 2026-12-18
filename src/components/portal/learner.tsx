import { Link } from "@/i18n/navigation";
import type { LearnerView } from "@/lib/academic-read";
import { signOut } from "@/lib/auth";
import { formatMonth } from "@/lib/admin/format";
import {
  Award,
  BookOpen,
  CalendarCheck,
  Flame,
  GraduationCap,
  Sparkles,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
export async function Learner({
  view,
  locale,
  anchors = true,
}: {
  view: LearnerView;
  locale: string;
  anchors?: boolean;
}) {
  const t = await getTranslations("academic");
  const number = (n: number) =>
    new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en").format(n);
  const grade = view.grade.trim();
  const gradeText =
    grade === "—"
      ? "—"
      : /^\d+(?:\.\d+)?$/.test(grade)
        ? number(Number(grade))
        : view.grade;
  const language = locale === "en" ? "en" : "bn";
  const streak = view.streak;
  const badges = streak
    ? [
        {
          key: "streak5",
          label: t("badgeStreak5"),
          earned: streak.badges.streak5,
        },
        {
          key: "streak10",
          label: t("badgeStreak10"),
          earned: streak.badges.streak10,
        },
        {
          key: "streak20",
          label: t("badgeStreak20"),
          earned: streak.badges.streak20,
        },
        {
          key: "fullMonth",
          label: t("badgeFullMonth"),
          earned: streak.badges.fullMonth,
        },
      ]
    : [];
  return (
    <div className="learner-wrap">
      <div className="learner-profile">
        <div className="learner-avatar">
          <GraduationCap size={25} />
        </div>
        <div>
          <span>{t("profile")}</span>
          <h2>{view.name}</h2>
          <p>
            {t("class")} {gradeText}{" "}
            {view.school ? ` · ${view.school}` : ""}
          </p>
        </div>
      </div>
      <div className="portal-panels">
        <section className="portal-card" id={anchors ? "courses" : undefined}>
          <div className="portal-card-head">
            <div className="portal-icon">
              <BookOpen size={20} />
            </div>
            <div>
              <span>{t("overview")}</span>
              <h2>{t("courses")}</h2>
            </div>
          </div>
          {view.batches.length ? (
            <div className="batch-list">
              {view.batches.map((b) => (
                <div className="batch-row" key={b.id}>
                  <strong>{b.name}</strong>
                  <span>{b.schedule || t("noRoutine")}</span>
                  {!!b.subjects?.length&&<span className="batch-subject-portal" data-batch-subjects>{t("batchSubjects")}: {b.subjects.map(subject=>`${subject.name} — ${subject.teachers.join(', ')}`).join(' · ')}</span>}
                </div>
              ))}
            </div>
          ) : (
            <p className="portal-empty">{t("noBatches")}</p>
          )}
        </section>
        <section
          className="portal-card"
          id={anchors ? "attendance" : undefined}>
          <div className="portal-card-head">
            <div className="portal-icon green">
              <CalendarCheck size={20} />
            </div>
            <div>
              <span>{t("attendanceSummary")}</span>
              <h2>{t("attendance")}</h2>
            </div>
          </div>
          {streak && view.attendance.length > 0 && (
            <div className="attendance-streak" data-attendance-streak>
              <div className="attendance-streak-now">
                <span className="attendance-streak-icon" aria-hidden="true">
                  <Flame size={18} />
                </span>
                <div>
                  <span className="attendance-streak-label">
                    {t("presentStreak")}
                  </span>
                  <div>
                    <strong data-attendance-streak-current={streak.current}>
                      {number(streak.current)}
                    </strong>
                    <span className="attendance-streak-unit">
                      {t("streakUnit")}
                    </span>
                  </div>
                </div>
              </div>
              <div className="attendance-badges-wrap">
                <span className="attendance-badges-title">
                  {t("attendanceBadges")}
                </span>
                <ul className="attendance-badges">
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
                      {badge.key === "fullMonth" &&
                        badge.earned &&
                        streak.fullMonth && (
                          <span className="attendance-badge-meta">
                            {formatMonth(streak.fullMonth, language, language)}
                          </span>
                        )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {view.attendance.length ? (
            <div className="portal-table-wrap">
              <table className="portal-table">
                <thead>
                  <tr>
                    <th>{t("date")}</th>
                    <th>{t("batch")}</th>
                    <th>{t("status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {view.attendance.map((a) => (
                    <tr key={a.id}>
                      <td>{a.day}</td>
                      <td>{a.batch}</td>
                      <td>
                        <span className={`portal-status ${a.status}`}>
                          {t(a.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="portal-empty">{t("noAttendance")}</p>
          )}
        </section>
      </div>
    </div>
  );
}
export async function PortalHero({
  title,
  name,
  preview = false,
  showAnchors = true,
}: {
  title: string;
  name: string;
  preview?: boolean;
  showAnchors?: boolean;
}) {
  const t = await getTranslations("academic");
  const r = await getTranslations("recovery");
  const locale = await getLocale();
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
        <h1>
          {t("welcome")} {name}
        </h1>
        <p>{preview ? t("previewDesc") : t("portalDesc")}</p>
        <div className="portal-anchor">
          {showAnchors && (
            <>
              <a href="#courses">{t("courses")}</a>
              <a href="#attendance">{t("attendance")}</a>
            </>
          )}
          {!preview && <Link href="/account/security">{r("security")}</Link>}
          {!preview && (
            <form action={logout}>
              <button className="portal-signout">{t("logout")}</button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
export async function ComingFeatures() {
  const t = await getTranslations("academic");
  return (
    <div className="portal-coming">
      <strong>{t("pendingFeatures")}</strong>
      <p>{t("pendingFeaturesDesc")}</p>
    </div>
  );
}
