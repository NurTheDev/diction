import { ArrowRight, Sparkles } from "lucide-react";
import { PushCard } from "@/components/push/push-card";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import {
  ComingFeatures,
  Learner,
  PortalHero,
} from "@/components/portal/learner";
import {studentSchedule,currentMonth} from "@/lib/exam-routine/data";
import {ExamRoutineSheet} from "@/components/exams/monthly-routine";
import {PrintProgressButton} from "@/components/progress/print-button";
import { StudentHomePulse } from "@/components/portal/student-home-pulse";
import { PortalHomeShortcuts } from "@/components/portal/home-shortcuts";
import {TodayBriefing} from "@/components/admin/today-briefing";
import {buildFamilyBriefing} from "@/lib/admin/briefing";
import {familyBriefingData} from "@/lib/portal/family-briefing";
import { Link } from "@/i18n/navigation";
import { learnerView } from "@/lib/academic-read";
import { dashboardDigits } from "@/lib/admin/digits";
import { getPortalUser } from "@/lib/portal-guard";
import { getStudentPulse } from "@/lib/portal/student-pulse";
import { Student } from "@/models/Academic";

export const dynamic = "force-dynamic";

/**
 * UX-E · Student home: centre-class academics first (today's routine, upcoming class exams, latest
 * published result + improvement trend, notices), then legacy batch profile and self-study links.
 */
export default async function Dashboard({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await getPortalUser("student");
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/dashboard`);
  const language = locale === "en" ? "en" : "bn";

  const [t, study, quiz, mat, pub, notices, exams, history, fee, ph, pr, digits] =
    await Promise.all([
      getTranslations("academic"),
      getTranslations("study"),
      getTranslations("modelTest"),
      getTranslations("materials"),
      getTranslations("publicPages.dashboard"),
      getTranslations("portalNotices"),
      getTranslations("exams"),
      getTranslations("history"),
      getTranslations("fees"),
      getTranslations("portalHome"),
      getTranslations("progress"),
      dashboardDigits(user.id),
    ]);

  const pulse = await getStudentPulse(
    { id: user.id, role: user.role },
    language,
  ).catch(() => null);

  const schedule = await studentSchedule(user.id,currentMonth()).catch(() => null);
  // A failed read shows no list rather than a false "all caught up".
  const family = await familyBriefingData({ id: user.id, role: user.role }, locale).catch(() => null);
  const scheduleT=await getTranslations("examRoutine");

  const profile = await Student.findOne({ user: user.id })
    .lean()
    .catch(() => null);
  const view = profile ? await learnerView(profile, locale) : null;

  return (
    <div className="portal-home portal-home--student">
      <PortalHero
        title={t("studentPortal")}
        name={user.name}
        showAnchors={!!view}
      />
      <section className="portal-area">
        <div className="wrap portal-container">
          <PortalHomeShortcuts role="student" examCount={pulse?.history?.results.length || 0} />
          {family&&<TodayBriefing namespace="portalBriefing" digits={digits} items={buildFamilyBriefing({base:'/dashboard',dueMonths:family.children.reduce((sum,child)=>sum+child.dueMonths.length,0),examsSoon:family.examsSoon})}/>}
          {pulse && (
            <StudentHomePulse pulse={pulse} digits={digits} language={language} />
          )}

          {schedule?.shift && <div className="exam-routine-editor" data-dashboard-exam-routine><div className="exam-routine-toolbar"><div><h2>{scheduleT("title")}</h2><p>{scheduleT("studentHelp")}</p></div><div className="exam-routine-buttons"><Link className="admin-mini-button" href="/dashboard/exam-routine">{scheduleT("dashboardLink")}</Link><PrintProgressButton label={scheduleT("print")}/></div></div><ExamRoutineSheet entries={schedule.entries} month={currentMonth()} shift={schedule.shift} className={(language==='en'?schedule.className.en:schedule.className.bn)||schedule.className.bn} locale={locale} digits={digits}/></div>}
          {schedule?.needsShift && <p className="progress-callout">{scheduleT("needsShift")}</p>}

          {view ? (
            <Learner view={view} locale={locale} />
          ) : (
            !pulse?.studentId && (
              <div className="portal-card">
                <p className="portal-empty">{t("noStudent")}</p>
              </div>
            )
          )}

          <h2 className="ph-section-label">{ph("directoryTitle")}</h2>
          <div className="portal-directory">
          {view && (
            <div className="study-entry">
              <div>
                <strong>{study("buddy")}</strong>
                <span>{study("buddySub")}</span>
              </div>
              <Link
                href="/dashboard/study#ai-study-buddy"
                className="button button-navy"
              >
                {study("openBuddy")} <ArrowRight size={15} />
              </Link>
            </div>
          )}
          {view && (
            <div className="study-entry">
              <div>
                <Sparkles size={20} />
                <strong>{study("title")}</strong>
                <span>{study("description")}</span>
              </div>
              <Link href="/dashboard/study" className="button button-navy">
                {study("open")} <ArrowRight size={15} />
              </Link>
            </div>
          )}
          {view && (
            <div className="study-entry">
              <div>
                <strong>{pub("savedResults")}</strong>
              </div>
              <Link
                href="/dashboard/practice-history"
                className="button button-navy"
              >
                {pub("viewResults")}
              </Link>
            </div>
          )}
          {view && (
            <div className="study-entry">
              <div>
                <strong>{quiz("title")}</strong>
                <span>{quiz("subtitle")}</span>
              </div>
              <Link
                href="/dashboard/model-tests"
                className="button button-navy"
              >
                {quiz("open")} <ArrowRight size={15} />
              </Link>
            </div>
          )}
          <div className="study-entry">
            <div>
              <strong>{mat("title")}</strong>
              <span>{mat("description")}</span>
            </div>
            <Link href="/dashboard/materials" className="button button-navy">
              {mat("open")} <ArrowRight size={15} />
            </Link>
          </div>
          <div className="study-entry">
            <div>
              <strong>{fee("title")}</strong>
              <span>{fee("description")}</span>
            </div>
            <Link className="button button-navy" href="/dashboard/fees">
              {fee("open")}
            </Link>
          </div>
          <div className="study-entry"><div><strong>{pr("title")}</strong><span>{pr("subtitle")}</span></div><Link className="button button-navy" href="/dashboard/progress">{pr("open")}</Link></div>
          <div className="study-entry">
            <div>
              <strong>{exams("results.portalTitle")}</strong>
              <span>{exams("results.portalDesc")}</span>
            </div>
            <Link className="button button-navy" href="/dashboard/results">
              {exams("results.portalOpen")}
            </Link>
          </div>
          <div className="study-entry">
            <div>
              <strong>{notices("title")}</strong>
              <span>{notices("description")}</span>
            </div>
            <Link className="button button-navy" href="/dashboard/notices">
              {notices("open")}
            </Link>
          </div>
          <div className="study-entry">
            <div>
              <strong>{history("title")}</strong>
              <span>{history("description")}</span>
            </div>
            <Link className="button button-navy" href="/dashboard/history">
              {history("open")}
            </Link>
          </div>
          </div><PushCard locale={locale} audience="student" /><ComingFeatures />
        </div>
      </section>
    </div>
  );
}
