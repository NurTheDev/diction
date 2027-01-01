import {assignedBatchFilter} from '@/lib/academic/batch-teachers';
import { PushCard } from "@/components/push/push-card";
import { BookOpen } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { PortalHero } from "@/components/portal/learner";
import { TeacherForms } from "@/components/portal/teacher-forms";
import { MyTaskBoard } from "@/components/work-tasks/task-board";
import { myTaskBoard } from "@/lib/work-task-board";
import { featureAccess } from "@/lib/admin/individual-permissions";
import { pickedMessages } from "@/i18n/client-namespaces";
import { TeacherHomePulse } from "@/components/portal/teacher-home-pulse";
import { PortalHomeShortcuts } from "@/components/portal/home-shortcuts";
import { MorningJobs } from "@/components/admin/home/morning-jobs";
import { loadMorningJobs } from "@/lib/admin/morning-jobs-data";
import { aiStatus } from "@/lib/ai";
import { formatNumber } from "@/lib/admin/format";
import type { DoorKey } from "@/lib/portal/doors";
import { dashboardDigits } from "@/lib/admin/digits";
import { getPortalUser } from "@/lib/portal-guard";
import { teacherVisitorMode } from "@/lib/leads/visitor-teachers";
import { visitorCallsDue } from "@/lib/leads/leads";
import { emptyTeacherPulse, getTeacherPulse } from "@/lib/portal/teacher-pulse";
import { Batch, Student } from "@/models/Academic";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

/**
 * Teacher home: today's classes with the roll call, marks to enter, the work that waits, the office's tasks,
 * coming exams, class results and notices, then every page as a small tile. Old batches show only to a teacher who has one.
 */
export default async function Teacher({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await getPortalUser("teacher");
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher`);
  const language = locale === "en" ? "en" : "bn";
  const local = (bn?: string, en?: string) =>
    (language === "en" ? en || bn : bn || en) || "";

  const [t, ph, digits] = await Promise.all([
    getTranslations("academic"),
    getTranslations("portalHome"),
    dashboardDigits(user.id),
  ]);

  const tasks = await myTaskBoard(user.id);
  const morningRead=loadMorningJobs({id:user.id,role:user.role,featurePermissions:user.featurePermissions},new Date(),tasks.remaining);
  const taskMessages = pickedMessages(await getMessages(), ['workTasks']);

  const pulse = await getTeacherPulse({ id: user.id, role: user.role }, language).catch(
    () => emptyTeacherPulse([], true),
  );

  const batches = await Batch.find({ ...assignedBatchFilter(user.id), active: true })
    .sort({ createdAt: -1 })
    .limit(200)
    .lean()
    .catch(() => []);
  const students = await Student.find({ batches: { $in: batches.map((b) => b._id) } })
    .limit(2000)
    .lean()
    .catch(() => []);
  const users = await User.find({
    _id: { $in: students.map((s) => s.user) },
    role: "student",
    active: true,
  })
    .select("name")
    .lean()
    .catch(() => []);
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  const options = batches.map((b) => ({
    id: String(b._id),
    name: local(b.titleBn, b.titleEn),
    students: students
      .filter(
        (s) =>
          names.has(String(s.user)) &&
          s.batches.some((x) => String(x) === String(b._id)),
      )
      .map((s) => ({ id: String(s._id), name: names.get(String(s.user))! })),
  }));

  const can = (feature: "exams" | "students" | "payments" | "sms", mode: "read" | "write" = "read") =>
    featureAccess("teacher", user.featurePermissions, feature, mode);
  const canExams = can("exams");
  const canWriteExams = can("exams", "write");
  const visitors = await teacherVisitorMode(user).catch(() => "none" as const);
  const visitorsDue = visitors === "none" ? 0 : await visitorCallsDue().catch(() => 0);
  const hidden: DoorKey[] = [
    ...(visitors === "none" ? ["visitors"] as const : []),
    ...(canExams ? [] : ["marks", "classResults"] as const),
    ...(can("students") || can("payments") || can("sms") ? [] : ["records"] as const),
    ...(can("payments") ? [] : ["unpaid"] as const),
    ...(aiStatus().ready ? [] : ["ai"] as const),
  ];
  const facts = [
    pulse.classes.length > 0 && (pulse.classes.length <= 3
      ? pulse.classes.map((c) => c.name).join(", ")
      : ph("classesCount", { count: formatNumber(pulse.classes.length, digits) })),
    pulse.periodsThisWeek > 0 && ph("weekPeriods", { count: formatNumber(pulse.periodsThisWeek, digits) }),
  ].filter(Boolean).join(" · ");
  return (
    <div className="portal-home portal-home--teacher">
      <PortalHero title={t("teacherPortal")} name={user.name} facts={facts} home />
      <section className="portal-area">
        <div className="wrap portal-container">
          <TeacherHomePulse pulse={pulse} digits={digits} language={language} canExams={canExams} canWriteExams={canWriteExams}>
            <MorningJobs read={morningRead} digits={digits}/>
            {tasks.active.length > 0 && <NextIntlClientProvider messages={taskMessages}><MyTaskBoard {...tasks} compact /></NextIntlClientProvider>}
          </TeacherHomePulse>
          <PortalHomeShortcuts role="teacher" hidden={hidden}
            counts={{ visitors: visitorsDue, tasks: tasks.remaining, marks: canWriteExams ? pulse.awaitingMarks.length : 0 }} />
          {/* Old batches only: a teacher without one works from the classes above. */}
          {batches.length > 0 && <><div className="notice-box">{t("teacherNote")}</div>

          <section className="portal-card" id="courses">
            <div className="portal-card-head">
              <div className="portal-icon">
                <BookOpen size={20} />
              </div>
              <div>
                <span>{t("overview")}</span>
                <h2>{t("teacherBatches")}</h2>
              </div>
            </div>
            <div className="batch-list">
              {batches.map((b) => (
                <div className="batch-row" key={String(b._id)}>
                  <strong>
                    {local(b.titleBn, b.titleEn)} · {t("class")} {b.grade}
                  </strong>
                  <span>{local(b.scheduleBn, b.scheduleEn) || t("noRoutine")}</span>
                  {!!b.subjectAssignments?.length&&<span className="batch-subject-portal" data-batch-subjects>{t('mySubjects')}: {b.subjectAssignments.filter(subject=>subject.teachers.some(id=>String(id)===user.id)).map(subject=>local(subject.subjectBn,subject.subjectEn)).join(', ')||'—'}</span>}
                </div>
              ))}
            </div>
          </section>

          <TeacherForms batches={options} /></>}

          <PushCard locale={locale} audience="teacher" />
        </div>
      </section>
    </div>
  );
}
