import { PushCard } from "@/components/push/push-card";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Learner, PortalHero } from "@/components/portal/learner";
import { StudentHomePulse } from "@/components/portal/student-home-pulse";
import { PortalHomeShortcuts } from "@/components/portal/home-shortcuts";
import { ClassGroupJoin } from "@/components/portal/class-group-join";
import { TodayBriefing } from "@/components/admin/today-briefing";
import { buildFamilyBriefing } from "@/lib/admin/briefing";
import { familyBriefingData } from "@/lib/portal/family-briefing";
import { homeworkToHandIn } from "@/lib/homework/data";
import { portalLearnerViews } from "@/lib/academic-read";
import { aiStatus } from "@/lib/ai";
import { intakeEnabled } from "@/lib/service-status";
import { studyProfile } from "@/lib/study-profile";
import { formatDigits } from "@/lib/admin/format";
import { dashboardDigits } from "@/lib/admin/digits";
import { getPortalUser } from "@/lib/portal-guard";
import { getStudentPulse } from "@/lib/portal/student-pulse";
import type { DoorKey } from "@/lib/portal/doors";

export const dynamic = "force-dynamic";

/**
 * Student home: who you are, what to do next, the day's classes and next exams, then every page as a
 * small tile, attendance, the last result and notices. A part with nothing to say is not drawn.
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
      <PortalHomeShortcuts role="student" counts={{ homework }} hidden={hidden} />
      {view && <Learner view={view} locale={locale} own />}
    </>
  );

  return (
    <div className="portal-home portal-home--student">
      <PortalHero title={t("studentPortal")} name={pulse?.name || user.name} facts={facts} home />
      <section className="portal-area">
        <div className="wrap portal-container">
          {family&&<TodayBriefing namespace="portalBriefing" digits={digits} items={buildFamilyBriefing({base:'/dashboard',dueMonths:family.children.reduce((sum,child)=>sum+child.dueMonths.length,0),homework,examsSoon:family.examsSoon})}/>}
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
