import { MyTaskBoard } from "@/components/work-tasks/task-board";
import { AdminTaskPulse } from "@/components/work-tasks/task-pulse";
import { myTaskBoard, adminTaskPulse } from "@/lib/work-task-board";
import { AdminCommandBar } from "@/components/admin/admin-command-bar";
import { CardRetry } from "@/components/admin/card-retry";
import { MoneyTodayCard } from "@/components/admin/money-today";
import { MonthlyEvaluationCard } from "@/components/admin/monthly-evaluation-card";
import { DashboardDues, TodayClasses, runningClasses } from "@/components/admin/dashboard-focus";
import { DashboardWorkTabs } from "@/components/admin/dashboard-work-tabs";
import { FeeYearLine } from "@/components/admin/fee-year-line";
import { loadYearSummary } from "@/lib/reports/year-summary-data";
import { printNotice, type DayNotice } from "@/lib/routine/read";
import { Suspense } from "react";
import { dhakaDay } from "@/lib/admin/today";
import { BackupReminder, readBackupStale } from "@/components/admin/backup-reminder";
import { TodayBriefing } from "@/components/admin/today-briefing";
import { MorningJobs } from "@/components/admin/morning-jobs";
import { loadMorningJobs } from "@/lib/admin/morning-jobs-data";
import { buildBriefing, LOW_SMS_BALANCE_TAKA } from "@/lib/admin/briefing";
import { CenterDatabaseUsage } from "@/components/admin/center-database-usage";
import { DailyOperations } from "@/components/admin/daily-operations";
import { LeadFollowUps } from "@/components/admin/lead-follow-ups";
import { DueFollowUpNotice } from "@/components/admin/due-follow-up-notice";
import { TrialReviewNotice } from "@/components/admin/trial-review-notice";
import { PhoneFold } from "@/components/admin/phone-fold";
import { StudentCountStrip } from "@/components/admin/student-count-strip";
import { readStudentCounts, type StudentCounts } from "@/lib/center/student-counts";
import { permitted } from "@/components/admin/nav-items";
import { Overview, OverviewHeading } from "@/components/admin/overview";
import { OverviewExams } from "@/components/admin/overview-exams";
import { SiteManagement } from "@/components/admin/site-management";
import { SmsAutoProblems } from "@/components/admin/sms-auto-problems";
import { loadDailyOperations, type DailyOperations as OperationsData } from "@/lib/admin/daily-operations";
import { loadWorkspacePulse, type WorkspacePulse } from "@/lib/admin/workspace-pulse";
import {
  formatClass,
  formatDate,
  formatTime,
  type Digits,
} from "@/lib/admin/format";
import { getStaff, requireAdmin, getFeaturePermission, getArchiver } from "@/lib/admin/guard";
import { overviewScope } from "@/lib/admin/overview-access";
import { dhakaToday } from "@/lib/admin/today";
import { Editorial } from "@/models/Editorial";
import { Admission, ContactMessage, Slot, TrialBooking } from "@/models/Intake";
import { SiteSettingsContent, TeacherContent } from "@/models/PublicContent";
import { subjectValues } from "@/schemas/intake";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Link } from "@/i18n/navigation";

/** Per-user digit preference (Bangla by default), stored in a cookie keyed by the user id. */
const readDigits = (
  store: Awaited<ReturnType<typeof cookies>>,
  id: string,
): Digits => (store.get(`diction_digits_${id}`)?.value === "en" ? "en" : "bn");

export default async function AdminHome({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ find?: string }>;
}) {
  const [staff, { locale }, { find }] = await Promise.all([getStaff(), params, searchParams]);
  /* #35 · the sidebar's "search records" link lands here with the words already typed. */
  const findQuery = typeof find === "string" ? find.slice(0, 80) : "";
  if (staff?.role === "content_editor") redirect(`/${locale}/admin/tasks`);
  if (staff?.role === "exam_manager")
    redirect(`/${locale}/admin/tasks`);

  /* R3.11 (owner decision): the front desk's Overview is the visitor queue — today's follow-ups and the count of promises whose day has passed, which is exactly what LeadFollowUps renders. Nothing else on this page is theirs: the intake counters, the auto-SMS problems and the database usage all stay behind requireAdmin(), so a staff session returns here rather than falling into it and being refused. */
  const scope = overviewScope(staff?.role || "");
  const cookieStore = await cookies();
  const language = locale === "bn" ? "bn" : "en";

  if (scope.followUps && !scope.intake) {
    const sDigits = readDigits(cookieStore, staff?.id || "");
    const progress = await getTranslations("progress");
    const tasks = await myTaskBoard(staff!.id,staff!.role);
    const morningRead=loadMorningJobs({id:staff!.id,role:staff!.role,featurePermissions:staff!.featurePermissions},new Date(),tasks.remaining);
    return (
      <div className="ov-page">
        <div className="ov-block">
          <OverviewHeading name={staff?.name || ""} digits={sDigits} />
        </div>
        <div className="ov-block"><Suspense fallback={null}><MorningJobs read={morningRead} digits={sDigits}/></Suspense></div>
        <div className="ov-block"><Suspense fallback={null}><TrialReviewNotice digits={sDigits}/></Suspense></div>
        <div className="ov-block"><MyTaskBoard {...tasks} compact allHref="/admin/tasks" role={staff!.role} /></div>
        <div className="ov-block">
          <p><Link className="admin-mini-button" href="/admin/students/progress">{progress("entry")}</Link></p>
          <LeadFollowUps digits={sDigits} language={language} />
        </div>
        {!!await getFeaturePermission('payments','read')&&<div className="ov-block"><Suspense fallback={null}><DueFollowUpNotice digits={sDigits} language={language}/></Suspense></div>}
      </div>
    );
  }

  const admin = await requireAdmin();
  const morningRead=loadMorningJobs({id:admin.id,role:admin.role,featurePermissions:admin.featurePermissions});
  // Dashboard figures follow the language switch; the separate digit preference remains elsewhere.
  const digits: Digits = language;
  const [t, a, p, c] = await Promise.all([
    getTranslations("adminRedesign"),
    getTranslations("admin"),
    getTranslations("pages"),
    getTranslations("common"),
  ]);
  // Start independent existing reads before the requests block; each card streams with its own skeleton.
  const studentCountsRead = readStudentCounts();
  const operationsRead = loadDailyOperations(language,new Date(),studentCountsRead).catch(():OperationsData=>({
    cash:{total:0,receipts:0,today:'',error:true},
    students:{total:0,active:0,held:0,removed:0,error:true},
    dues:{outstanding:0,students:0,year:0,error:true},
    leads:{newToday:0,dueToday:0,overdue:0,error:true},
    sms:{balance:{ok:false},problems:0,error:true},
  }));
  const examsRead = loadWorkspacePulse(language);
  // One read of the team's task counts, shared by the briefing and the tasks tab.
  const tasksRead = adminTaskPulse().catch(() => undefined);
  const routineRead = printNotice(dhakaDay(),language).catch(()=>undefined);
  const subjects = p.raw("subjects") as string[];
  const subject = (s: string) =>
    subjects[subjectValues.indexOf(s as (typeof subjectValues)[number])] ||
    s ||
    "";

  const { start, end } = dhakaToday();
  const slots = await Slot.find({ startAt: { $gte: start, $lt: end } })
    .select("_id startAt")
    .lean();
  const bookedToday = {
    slot: { $in: slots.map((s) => s._id) },
    status: "booked",
  };

  const requestsRead=Promise.all([
    Admission.find({ status: "pending" })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    TrialBooking.find(bookedToday).sort({ createdAt: -1 }).limit(5).lean(),
  ]).catch(()=>null);
  /* The day's four numbers ride in the same pass as the intake counters: one round trip, not two. */
  const [
    pending,
    newToday,
    booked,
    unread,
    settings,
    teacher,
    editorialNotice,
    anySlot,
  ] = await Promise.all([
    Admission.countDocuments({ status: "pending" }),
    Admission.countDocuments({
      status: "pending",
      createdAt: { $gte: start, $lt: end },
    }),
    TrialBooking.countDocuments(bookedToday),
    ContactMessage.countDocuments({ read: false }),
    SiteSettingsContent.exists({
      key: "main",
      "name.bn": { $type: "string", $ne: "" },
      "address.bn": { $type: "string", $ne: "" },
    }),
    TeacherContent.exists({ photoUrl: { $type: "string", $ne: "" } }),
    Editorial.exists({ kind: "notice", published: true }),
    Slot.exists({ enabled: true }),
  ]);

  const times = new Map(slots.map((s) => [String(s._id), s.startAt]));
  const f = (k: string, v: unknown): [string, string] => [
    t(`fieldNames.${k}`),
    String(v || ""),
  ];

  async function RequestsRead(){
    const requests=await requestsRead;
    if(!requests)return <section className="ov-panel db-state" role="alert">{t("dashboard.readError")} <CardRetry label={t("dashboard.retry")}/></section>;
    const [admissions,bookings]=requests;
    return (
      <Overview
          name={admin.name}
          digits={digits}
          withHeading={false}
          part="requests"
          data={{
            counts: [pending, booked, unread],
            newToday,
            admissions: admissions.map((x) => ({
              id: String(x._id),
              reference: x.reference,
              studentName: x.studentName,
              grade: x.grade,
              status: x.status,
              phone: x.phone,
              whatsapp: x.whatsapp,
              date: x.createdAt.toISOString(),
              fields: [
                f("reference", x.reference),
                f("student", x.studentName),
                f("grade", formatClass(x.grade, digits, language, a("class"))),
                f("guardian", x.guardianName),
                f("phone", x.phone),
                f("email", x.email),
                f("dob", x.dob),
                f("gender", x.gender),
                f("relation", x.relation),
                f("school", x.school),
                f("medium", x.medium),
                f("previous", x.previousResult),
                f("course", x.courseType),
                f("subjects", (x.subjects || []).map(subject).join(", ")),
                f("package", x.packageName),
                f("preference", x.batchPreference),
                f("status", a(x.status)),
                f("notes", x.notes),
                f("date", formatDate(x.createdAt, digits, language)),
              ],
            })),
            bookings: bookings.map((x) => {
              const time = times.get(String(x.slot));
              return {
                id: String(x._id),
                reference: x.reference,
                studentName: x.studentName,
                grade: x.grade || "",
                phone: x.phone,
                status: x.status,
                subject: subject(x.subject),
                time: time?.toISOString(),
                fields: [
                  f("reference", x.reference),
                  f("student", x.studentName),
                  f(
                    "grade",
                    formatClass(x.grade || "", digits, language, a("class")),
                  ),
                  f("subjects", subject(x.subject)),
                  f("phone", x.phone),
                  f("email", x.email),
                  f(
                    "time",
                    time
                      ? formatTime(time, digits, language, (k) =>
                          c(`dayPeriod.${k}`),
                        )
                      : "",
                  ),
                  f("status", a(x.status)),
                ],
              };
            }),
          }}
        />
    );
  }

  return (
    <div className="ov-page db-page">
      <div className="db-top">
        <div className="ov-block"><OverviewHeading name={admin.name} digits={digits} /></div>
        <div className="ov-block db-search"><AdminCommandBar key={findQuery}
          canAddStudent={permitted("centerStudents",admin.role)}
          canCreateExam={permitted("centerExams",admin.role)} digits={digits} showCreate={false} initialQuery={findQuery}/></div>
      </div>
      <div className="ov-block"><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}><MorningJobs read={morningRead} digits={digits}/></Suspense></div>
      {new Date(`${dhakaDay()}T00:00:00Z`).getUTCDay()===6&&<div className="ov-block" data-weekly-visitors-shortcut>
        <Link className="admin-mini-button" href="/admin/leads/weekly">{(await getTranslations('leads.weekly'))('shortcut')}</Link>
      </div>}
      {dhakaDay().endsWith('-01')&&<div className="ov-block" data-month-end-shortcut>
        <Link className="admin-mini-button" href="/admin/reports/month-end">{(await getTranslations('reports.monthEnd'))('firstDayShortcut')}</Link>
      </div>}
      <div className="ov-block"><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}>
        <BriefingRead operations={operationsRead} exams={examsRead} tasks={tasksRead} intake={{pendingAdmissions:pending,trialsToday:booked,unreadMessages:unread}} superadmin={admin.role==="superadmin"} digits={digits}/>
      </Suspense></div>
      <div className="ov-block"><Suspense fallback={null}><TrialReviewNotice digits={digits}/></Suspense></div>
      {/* The four live morning numbers and their doors lead the intake summary. Keep the one
          toolbar here rather than duplicating it in the command bar or farther down the page. */}
      <div className="ov-block db-actions"><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}>
        <ActionsRead read={operationsRead} digits={digits} role={admin.role} currency={c("currency")}/>
      </Suspense></div>
      {/* Metro Line signature: the fee year as stations; same gate as the year report it links to. */}
      {!!await getArchiver()&&<div className="ov-block"><PhoneFold title={t("dashboard.folds.feeYear")}><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}>
        <FeeYearRead locale={locale} digits={digits} currency={c("currency")}/>
      </Suspense></PhoneFold></div>}
      <div className="ov-block"><PhoneFold title={t("dashboard.folds.numbers")}><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}>
        <KpisRead read={routineRead} counts={[pending,booked,unread]} digits={digits} name={admin.name} newToday={newToday}/>
      </Suspense></PhoneFold></div>
      <div className="ov-block"><PhoneFold title={t("dashboard.folds.students")}><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}><StudentCountsRead read={studentCountsRead} digits={digits}/></Suspense></PhoneFold></div>
      <div className="ov-block"><PhoneFold title={t("dashboard.folds.classes")} body="db-duo">
        <div className="ov-block db-today"><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}>
          <ClassesRead read={routineRead} digits={digits} language={language}/>
        </Suspense></div>
        <div className="ov-block db-money"><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}>
          <DuesRead read={operationsRead} digits={digits} currency={c("currency")}/>
        </Suspense></div>
      </PhoneFold></div>
      {/* Roadmap #37: the owner's money glance (this page is admin and super admin only). */}
      <div className="ov-block"><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}><MoneyTodayCard locale={language} digits={digits} currency={c("currency")}/></Suspense></div>
      <div className="ov-block"><PhoneFold title={t("dashboard.folds.dueCalls")}><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}><DueFollowUpNotice digits={digits} language={language}/></Suspense></PhoneFold></div>
      <div className="ov-block"><PhoneFold title={t("dashboard.folds.exams")} body="db-exams"><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}>
        <ExamsRead read={examsRead} digits={digits} canCreate={permitted("centerExams",admin.role)}/>
      </Suspense><MonthlyEvaluationCard digits={digits}/></PhoneFold></div>
      <div className="ov-block"><PhoneFold title={t("dashboard.folds.work")}><DashboardWorkTabs title={t("dashboard.todayWork")}
        leadLabel={t("dashboard.leadTab")} taskLabel={t("dashboard.taskTab")}
        leads={<Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}><LeadFollowUps digits={digits} language={language}/></Suspense>}
        tasks={<Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}><TaskRead read={tasksRead} digits={digits}/></Suspense>}/></PhoneFold></div>
      <div className="ov-block"><PhoneFold title={t("dashboard.folds.requests")}><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}><RequestsRead/></Suspense></PhoneFold></div>
      <section className="ov-block db-more"><h2>{t("dashboard.more")}</h2>
        <BackupReminder />
      {/* G2 · tier 2: the public site's own work — banner, testimonials, the lecture sheet, the blog — folded under one heading below the day's work, because it is real work that is not today's. */}
      <div className="ov-block">
        <SiteManagement
          role={admin.role}
          digits={digits}
          userId={admin.id}
          checklist={[!!settings, !!teacher, !!editorialNotice, !!anySlot]}
        />
      </div>

      {scope.smsProblems && (
        <div className="ov-block">
          <SmsAutoProblems digits={digits} />
        </div>
      )}
      {scope.database && admin.role === "superadmin" && (
        <div className="ov-block">
          <CenterDatabaseUsage digits={digits} />
        </div>
      )}
      </section>
    </div>
  );
}

function CardSkeleton({label}:{label:string}){
  return <div className="ov-panel db-skeleton" aria-busy="true" aria-label={label}><div className="mec-skeleton"/></div>;
}
async function ActionsRead({read,digits,role,currency}:{read:Promise<OperationsData>;digits:Digits;role:string;currency:string}){
  return <DailyOperations data={await read} digits={digits} role={role} currency={currency} part="all"
    canAddStudent={permitted("centerStudents",role)} canCreateExam={permitted("centerExams",role)}/>;
}
async function StudentCountsRead({read,digits}:{read:Promise<StudentCounts>;digits:Digits}){
  return <StudentCountStrip counts={await read} digits={digits} canOpenRemoved/>;
}
async function KpisRead({read,counts,digits,name,newToday}:{read:Promise<DayNotice|null|undefined>;counts:[number,number,number];digits:Digits;name:string;newToday:number}){
  const notice=await read;
  const t=notice===undefined?await getTranslations('adminRedesign.dashboard'):null;
  return <div className="db-kpis"><Overview name={name} digits={digits} withHeading={false} part="kpis"
    todayClasses={notice===undefined?t!('readError'):runningClasses(notice).length}
    data={{counts,newToday,admissions:[],bookings:[]}}/>
    {notice===undefined&&<div className="db-state" role="alert"><CardRetry label={t!('retry')}/></div>}
  </div>;
}
async function ClassesRead({read,digits,language}:{read:Promise<DayNotice|null|undefined>;digits:Digits;language:'bn'|'en'}){
  return <TodayClasses notice={await read} digits={digits} language={language}/>;
}
async function FeeYearRead({locale,digits,currency}:{locale:string;digits:Digits;currency:string}){
  const year=Number(dhakaDay().slice(0,4));
  try{return <FeeYearLine year={year} months={(await loadYearSummary(year,locale)).months} digits={digits} currency={currency}/>}
  catch(error){
    // The fee engine refuses a malformed record (e.g. no fee for a month); say which, so it can be fixed.
    console.error('[dashboard] fee year summary failed:',error);
    const t=await getTranslations('adminRedesign.dashboard');
    return <section className="ov-panel db-state" role="alert">{t('readError')} <CardRetry label={t('retry')}/></section>;
  }
}
async function DuesRead({read,digits,currency}:{read:Promise<OperationsData>;digits:Digits;currency:string}){
  return <DashboardDues data={await read} digits={digits} currency={currency}/>;
}
async function ExamsRead({read,digits,canCreate}:{read:Promise<WorkspacePulse>;digits:Digits;canCreate:boolean}){
  return <OverviewExams pulse={await read} digits={digits} canCreate={canCreate}/>;
}
async function TaskRead({read,digits}:{read:Promise<Awaited<ReturnType<typeof adminTaskPulse>>|undefined>;digits:Digits}){
  const pulse=await read;
  if(pulse)return <AdminTaskPulse pulse={pulse} digits={digits}/>;
  const t=await getTranslations('adminRedesign.dashboard');
  return <section className="ov-panel db-state" role="alert">{t('readError')} <CardRetry label={t('retry')}/></section>;
}
/** Today's briefing waits for the reads the cards below already make; a failed read just adds no line. */
async function BriefingRead({operations,exams,tasks,intake,superadmin,digits}:{operations:Promise<OperationsData>;exams:Promise<WorkspacePulse>;tasks:Promise<Awaited<ReturnType<typeof adminTaskPulse>>|undefined>;intake:{pendingAdmissions:number;trialsToday:number;unreadMessages:number};superadmin:boolean;digits:Digits}){
  const [ops,pulse,taskPulse,backupStale]=await Promise.all([operations,exams.catch(()=>undefined),tasks,superadmin?readBackupStale().catch(()=>false):false]);
  const balance=ops.sms.balance;
  const items=buildBriefing({
    intake,backupStale,
    leads:ops.leads.error?undefined:ops.leads,
    tasks:taskPulse,
    sms:ops.sms.error?undefined:{problems:ops.sms.problems,lowBalance:balance.ok&&balance.balance<LOW_SMS_BALANCE_TAKA},
    examsAwaitingMarks:pulse&&!pulse.error?pulse.awaitingMarks.length:undefined,
    owingStudents:ops.dues.error?undefined:ops.dues.students,
  });
  return <TodayBriefing items={items} digits={digits}/>;
}
