import {assignedBatchFilter} from '@/lib/academic/batch-teachers';
import { PushCard } from "@/components/push/push-card";
import { BookOpen } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { ComingFeatures, PortalHero } from "@/components/portal/learner";
import { TeacherForms } from "@/components/portal/teacher-forms";
import { MyTaskBoard } from "@/components/work-tasks/task-board";
import { myTaskBoard } from "@/lib/work-task-board";
import { featureAccess } from "@/lib/admin/individual-permissions";
import { pickedMessages } from "@/i18n/client-namespaces";
import { TeacherHomePulse } from "@/components/portal/teacher-home-pulse";
import { PortalHomeShortcuts } from "@/components/portal/home-shortcuts";
import { TodayBriefing } from "@/components/admin/today-briefing";
import { MorningJobs } from "@/components/admin/morning-jobs";
import { loadMorningJobs } from "@/lib/admin/morning-jobs-data";
import { buildTeacherBriefing } from "@/lib/admin/briefing";
import { dhakaDay } from "@/lib/admin/today";
import { Link } from "@/i18n/navigation";
import { dashboardDigits } from "@/lib/admin/digits";
import { getPortalUser } from "@/lib/portal-guard";
import { emptyTeacherPulse, getTeacherPulse } from "@/lib/portal/teacher-pulse";
import { Batch, Student } from "@/models/Academic";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

/**
 * UX-E · Teacher home: actionable centre-class work (today's periods, marks awaiting entry, upcoming
 * exams, published class performance, notices) leads; legacy batch overview, forms and directory links
 * follow unchanged below it.
 */
export default async function Teacher({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const schedule=await getTranslations("examRoutine");
  const tr=await getTranslations("teacherRecords");
  const user = await getPortalUser("teacher");
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher`);
  const language = locale === "en" ? "en" : "bn";
  const local = (bn?: string, en?: string) =>
    (language === "en" ? en || bn : bn || en) || "";

  const [t, mat, notices, ex, rt, ph, pr, digits] = await Promise.all([
    getTranslations("academic"),
    getTranslations("materials"),
    getTranslations("portalNotices"),
    getTranslations("exams"),
    getTranslations("routine"),
    getTranslations("portalHome"),
    getTranslations("progress"),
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

  const canExams = featureAccess(user.role,user.featurePermissions,'exams','read');
  const canWriteExams = featureAccess(user.role,user.featurePermissions,'exams','write');
  const weekEnd = dhakaDay(new Date(Date.now() + 7 * 86_400_000));
  return (
    <div className="portal-home portal-home--teacher">
      <PortalHero title={t("teacherPortal")} name={user.name} showAnchors={false} />
      <section className="portal-area">
        <div className="wrap portal-container">
          <MorningJobs read={morningRead} digits={digits}/>
          <PortalHomeShortcuts role="teacher" taskCount={tasks.remaining} marksCount={canWriteExams ? pulse.awaitingMarks.length : 0} canExams={canExams} />
          <TodayBriefing namespace="portalBriefing" digits={digits} items={buildTeacherBriefing({
            marks: canWriteExams ? pulse.awaitingMarks.length : undefined,
            tasks: tasks.remaining,
            classesToday: pulse.schedule?.today.rows.length || 0,
            examsSoon: canExams ? pulse.upcoming.filter((exam) => exam.date <= weekEnd).length : undefined,
          })} />
          <NextIntlClientProvider messages={taskMessages}><MyTaskBoard {...tasks} compact /></NextIntlClientProvider>
          <TeacherHomePulse pulse={pulse} digits={digits} language={language} canExams={canExams} canWriteExams={canWriteExams} />
          <div className="notice-box">{t("teacherNote")}</div>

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
            {batches.length ? (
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
            ) : (
              <p className="portal-empty">{t("noBatches")}</p>
            )}
          </section>

          <TeacherForms batches={options} />

          {(['students','payments','sms'] as const).some(feature=>featureAccess('teacher',user.featurePermissions,feature,'read'))&&<div className="study-entry" data-teacher-records-entry><div><strong>{tr('entryTitle')}</strong><span>{tr('entryDesc')}</span></div><Link className="button button-navy" href="/teacher/records">{tr('open')}</Link></div>}
          <h2 className="ph-section-label">{ph("directoryTitle")}</h2>
          <div className="portal-directory"><div className="study-entry">
            <div>
              <strong>{mat("title")}</strong>
              <span>{mat("description")}</span>
            </div>
            <Link className="button button-navy" href="/teacher/materials">
              {mat("open")}
            </Link>
          </div>
          <div className="study-entry">
            <div>
              <strong>{notices("title")}</strong>
              <span>{notices("description")}</span>
            </div>
            <Link className="button button-navy" href="/teacher/notices">
              {notices("open")}
            </Link>
          </div>
          {/* R5: the way into the marks grid. A teacher reaches their exams from the portal they already use,
              not from an address somebody has to remember, and the entry says what it does not show. */}
          <div className="study-entry" data-teacher-exams-entry>
            <div>
              <strong>{ex("teacher.title")}</strong>
              <span>{ex("teacher.portalDesc")}</span>
            </div>
            <Link className="button button-navy" href="/teacher/exams">
              {ex("teacher.portalOpen")}
            </Link>
          </div>
          <div className="study-entry"><div><strong>{pr("entry")}</strong><span>{pr("teacherNote")}</span></div><Link className="button button-navy" href="/teacher/progress">{pr("open")}</Link></div>
          <div className="study-entry"><div><strong>{schedule('title')}</strong><span>{schedule('intro')}</span></div><Link className="button button-navy" href="/teacher/exam-routine">{schedule('dashboardLink')}</Link></div>
          {/* R9 Slice 2: a teacher's own routine. The way in is the portal they already open, and the entry
              says what it holds — today and the week ahead, not the centre's whole timetable. */}
          <div className="study-entry" data-teacher-routine-entry>
            <div>
              <strong>{rt("portal.entryTitle")}</strong>
              <span>{rt("portal.entryDesc")}</span>
            </div>
            <Link
              className="button button-navy"
              href="/teacher/routine"
              data-teacher-routine-open
            >
              {rt("portal.entryOpen")}
            </Link>
          </div>
          </div><PushCard locale={locale} audience="teacher" /><ComingFeatures />
        </div>
      </section>
    </div>
  );
}
