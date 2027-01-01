import { PushCard } from "@/components/push/push-card";
import { getMessages, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Learner, PortalHero } from "@/components/portal/learner";
import { StudentHomePulse } from "@/components/portal/student-home-pulse";
import { PortalHomeShortcuts } from "@/components/portal/home-shortcuts";
import { ClassGroupJoin } from "@/components/portal/class-group-join";
import { TodayBriefing } from "@/components/admin/home/today-briefing";
import { buildFamilyBriefing } from "@/lib/admin/briefing";
import { splitDues } from "@/lib/portal/parent-home-dues";
import { familyBriefingData } from "@/lib/portal/family-briefing";
import { homeworkToHandIn } from "@/lib/homework/data";
import { LessonList } from "@/components/family/lesson-list";
import { lessonsForStudents } from "@/lib/lessons/data";
import { portalLearnerViews } from "@/lib/academic-read";
import { aiStatus } from "@/lib/ai";
import { intakeEnabled } from "@/lib/service-status";
import { studyProfile } from "@/lib/study-profile";
import { formatDigits } from "@/lib/admin/format";
import { dashboardDigits } from "@/lib/admin/digits";
import { getPortalUser } from "@/lib/portal-guard";
import { getStudentPulse } from "@/lib/portal/student-pulse";
import type { DoorKey } from "@/lib/portal/doors";
import { NextIntlClientProvider } from "next-intl";
import { MyGoals } from "@/components/portal/my-goals";
import { PractiseWeak } from "@/components/portal/practise-weak";
import { pickedMessages } from "@/i18n/client-namespaces";
import { studentResultHistory } from "@/lib/exams/student-results";
import { goalState, lastMarks } from "@/lib/portal/goals";
import { StudentGoal } from "@/models/StudentGoal";

export const dynamic = "force-dynamic";

/**
 * Student home: who you are, what to do next, the day's classes, next exams and the last result, then
 * every page as a small tile, attendance and notices. A part with nothing to say is not drawn.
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
  const self = { id: user.id, role: user.role };

  // A failed read shows no list rather than a false "all caught up".
  const [t, ph, digits, pulse, family, [view = null], profile] = await Promise.all([
    getTranslations("academic"),
    getTranslations("portalHome"),
    dashboardDigits(user.id),
    getStudentPulse(self, language).catch(() => null),
    familyBriefingData(self, locale).catch(() => null),
    portalLearnerViews(self, locale),
    studyProfile(user.id),
  ]);
  const homework = pulse?.studentId ? await homeworkToHandIn([pulse.studentId], locale).catch(() => 0) : 0;

  const lessons = pulse?.studentId ? (await lessonsForStudents([pulse.studentId], locale, 7).catch(() => null))?.get(pulse.studentId) || [] : [];

  // Targets are kept under the Bangla subject name; an English page reads the same rows with its own words.
  const results = pulse?.history?.results || [], bangla = language === "bn" || !pulse?.studentId ? results : (await studentResultHistory(pulse.studentId, "bn").catch(() => null))?.results || [];
  const words = new Map(bangla.flatMap((result, i) => result.subjects.map((subject, j) => [subject.name, results[i]?.subjects[j]?.name || subject.name] as const)));
  const goals = pulse?.studentId && results.length ? await StudentGoal.find({ student: pulse.studentId, closedAt: null }).sort({ createdAt: 1 }).limit(3).lean().catch(() => []) : [];
  const latest = results[0];

  // A card is shown only when its page can really be used by this student.
  const canStudy = !!profile && intakeEnabled();
  const hidden: DoorKey[] = [
    ...(canStudy ? [] : ["study", "modelTests"] as const),
    ...(profile ? [] : ["practice"] as const),
    ...(aiStatus().ready ? [] : ["ai"] as const),
  ];
  const facts = pulse?.studentId ? [
    pulse.className || view?.batches[0]?.name,
    view?.batches[0]?.schedule,
    pulse.idLabel && `${ph("studentId")} ${formatDigits(pulse.idLabel, digits)}`,
    pulse.roll && ph("roll", { roll: formatDigits(pulse.roll, digits) }),
  ].filter(Boolean).join(" · ") : "";

  const pages = (
    <>
      {lessons.length > 0 && <section className="ph-panel"><LessonList latest lessons={lessons} locale={locale} href="/dashboard/lessons" /></section>}
      <PortalHomeShortcuts role="student" counts={{ homework }} hidden={hidden} />
      {results.length > 0 && <div className="ph-grid">
        <NextIntlClientProvider messages={pickedMessages(await getMessages(), ['studentGoals'])}>
          <MyGoals digits={digits} choices={lastMarks(bangla).filter((row) => row.obtained < row.full).map((row) => ({ ...row, name: words.get(row.subject) || row.subject }))}
            goals={goals.map((goal) => ({ id: String(goal._id), name: words.get(goal.subject) || goal.subject, from: goal.from, full: goal.full, target: goal.target, ...goalState(goal, bangla) }))} />
        </NextIntlClientProvider>
        {latest && !latest.absent && <PractiseWeak subjects={latest.subjects} className={pulse?.className || latest.className} digits={digits} grade={profile?.grade} />}
      </div>}
      {view && <Learner view={view} locale={locale} own />}
    </>
  );

  return (
    <div className="portal-home portal-home--student">
      <PortalHero title={t("studentPortal")} name={pulse?.name || user.name} facts={facts} home />
      <section className="portal-area">
        <div className="wrap portal-container">
          {family&&<TodayBriefing namespace="portalBriefing" digits={digits} items={buildFamilyBriefing({base:'/dashboard',dueMonths:family.children.reduce((sum,child)=>sum+splitDues(child).months.length,0),payByDay:Number(family.children.find(child=>child.notYet)?.notYet?.payBy.slice(8))||undefined,homework,examsSoon:family.examsSoon})}/>}
          <ClassGroupJoin user={self} locale={locale} />
          {!view && !pulse?.studentId && (
            <div className="portal-card">
              <p className="portal-empty">{t("noStudent")}</p>
            </div>
          )}
          {pulse
            ? <StudentHomePulse pulse={pulse} digits={digits} language={language}>{pages}</StudentHomePulse>
            : pages}
          <PushCard locale={locale} audience="student" />
        </div>
      </section>
    </div>
  );
}
