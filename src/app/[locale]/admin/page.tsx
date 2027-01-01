import { MyTaskBoard } from "@/components/work-tasks/task-board";
import { AdminTaskPulse } from "@/components/work-tasks/task-pulse";
import { myTaskBoard, adminTaskPulse } from "@/lib/work-task-board";
import { CardRetry } from "@/components/admin/card-retry";
import { MoneyTodayCard } from "@/components/admin/money/money-today";
import { MonthlyEvaluationCard } from "@/components/admin/students/monthly-evaluation-card";
import { TodayClasses } from "@/components/admin/home/dashboard-focus";
import { DashboardWorkTabs } from "@/components/admin/home/dashboard-work-tabs";
import { FeeYearLine } from "@/components/admin/money/fee-year-line";
import { loadYearSummary } from "@/lib/reports/year-summary-data";
import { printNotice, type DayNotice } from "@/lib/routine/read";
import { Fragment, Suspense, type ReactNode } from "react";
import { dhakaDay } from "@/lib/admin/today";
import { readBackupStale } from "@/lib/admin/backup-stale";
import { TodayBriefing } from "@/components/admin/home/today-briefing";
import { MorningJobs } from "@/components/admin/home/morning-jobs";
import { absenceWork, loadMorningJobs } from "@/lib/admin/morning-jobs-data";
import { buildBriefing, LOW_SMS_BALANCE_TAKA } from "@/lib/admin/briefing";
import { officeWaiting } from "@/lib/admin/office-waiting";
import { starterCounts, starterTotal } from "@/lib/content/starter";
import { CenterDatabaseUsage } from "@/components/admin/data/center-database-usage";
import { DailyOperations } from "@/components/admin/home/daily-operations";
import { LeadFollowUps } from "@/components/admin/leads/lead-follow-ups";
import { DueFollowUpNotice } from "@/components/admin/money/due-follow-up-notice";
import { TrialReviewNotice } from "@/components/admin/leads/trial-review-notice";
import { PhoneFold } from "@/components/admin/phone-fold";
import { permitted } from "@/components/admin/nav-items";
import { OverviewHeading, RecentAdmissions } from "@/components/admin/home/overview";
import { OverviewExams } from "@/components/admin/exams/overview-exams";
import { SiteManagement } from "@/components/admin/site/site-management";
import { SmsAutoProblems } from "@/components/admin/sms/sms-auto-problems";
import { loadDailyOperations, type DailyOperations as OperationsData } from "@/lib/admin/daily-operations";
import { loadWorkspacePulse, type WorkspacePulse } from "@/lib/admin/workspace-pulse";
import {
  formatClass,
  formatDate,
  type Digits,
} from "@/lib/admin/format";
import { getStaff, requireAdmin, getFeaturePermission, getArchiver } from "@/lib/admin/guard";
import { HOME_CARDS, homeCards, type HomeCard } from "@/lib/admin/home-layout";
import { HomeLayout } from "@/components/admin/home/home-layout";
import { overviewScope } from "@/lib/admin/overview-access";
import { currentStore } from "@/lib/cloud/store";
import { CenterClassGroup } from "@/models/CenterRecords";
import { Editorial } from "@/models/Editorial";
import { User } from "@/models/User";
import { Admission, ContactMessage } from "@/models/Intake";
import { MasterRoutine } from "@/models/Routine";
import { SiteSettingsContent, TeacherContent } from "@/models/PublicContent";
import { subjectValues } from "@/schemas/intake";
import { dashboardDigits } from "@/lib/admin/digits";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Link } from "@/i18n/navigation";

export default async function AdminHome({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [staff, { locale }] = await Promise.all([getStaff(), params]);
  if (staff?.role === "content_editor") redirect(`/${locale}/admin/tasks`);
  if (staff?.role === "exam_manager")
    redirect(`/${locale}/admin/tasks`);

  /* R3.11 (owner decision): the front desk's Overview is the visitor queue — today's follow-ups and the count of promises whose day has passed, which is exactly what LeadFollowUps renders. Nothing else on this page is theirs: the intake counters, the auto-SMS problems and the database usage all stay behind requireAdmin(), so a staff session returns here rather than falling into it and being refused. */
  const scope = overviewScope(staff?.role || "");
  const language = locale === "bn" ? "bn" : "en";

  if (scope.followUps && !scope.intake) {
    const sDigits = await dashboardDigits(staff?.id || "");
    const progress = await getTranslations("progress");
    const tasks = await myTaskBoard(staff!.id,staff!.role);
    const morningRead=loadMorningJobs({id:staff!.id,role:staff!.role,featurePermissions:staff!.featurePermissions},new Date(),tasks.remaining);
    return (
      <div className="ov-page">
        <div className="ov-block">
          <OverviewHeading name={staff?.name || ""} digits={sDigits} />
          <p><Link className="admin-mini-button" href="/admin/students/progress">{progress("entry")}</Link></p>
        </div>
        <div className="ov-block"><LeadFollowUps digits={sDigits} language={language} addNew /></div>
        <div className="ov-block"><Suspense fallback={null}><MorningJobs read={morningRead} digits={sDigits}/></Suspense></div>
        {tasks.active.length>0&&<div className="ov-block"><MyTaskBoard {...tasks} compact allHref="/admin/tasks" role={staff!.role} /></div>}
        <div className="ov-block"><Suspense fallback={null}><TrialReviewNotice digits={sDigits}/></Suspense></div>
        {!!await getFeaturePermission('payments','read')&&<div className="ov-block"><Suspense fallback={null}><DueFollowUpNotice digits={sDigits} language={language}/></Suspense></div>}
      </div>
    );
  }

  const admin = await requireAdmin();
  // Dashboard figures follow the language switch; the separate digit preference remains elsewhere.
  const digits: Digits = language;
  const [t, a, p, c] = await Promise.all([
    getTranslations("adminRedesign"),
    getTranslations("admin"),
    getTranslations("pages"),
    getTranslations("common"),
  ]);
  // Each admin keeps their own cards (home-layout.ts); a card that is not shown is not read either.
  const [archiver, mine] = await Promise.all([
    getArchiver(),
    User.findById(admin.id).select("homeLayout").lean<{ homeLayout?: string[] }>(),
  ]);
  const may = (card: HomeCard) => card !== "feeYear" || !!archiver;
  const cards = homeCards(mine?.homeLayout, may);
  // Start independent existing reads together; each card streams with its own skeleton.
  const absencesRead = absenceWork().catch(()=>undefined);
  const operationsRead = loadDailyOperations(language).catch(():OperationsData=>({
    cash:{total:0,receipts:0,today:'',error:true},
    students:{total:0,active:0,held:0,removed:0,error:true},
    dues:{outstanding:0,students:0,year:0,error:true},
    leads:{newToday:0,dueToday:0,overdue:0,error:true},
    sms:{balance:{ok:false},problems:0,error:true},
  }));
  const examsRead = loadWorkspacePulse(language);
  // One read of the team's task counts, shared by the briefing and the tasks tab.
  const tasksRead = adminTaskPulse().catch(() => undefined);
  const subjects = p.raw("subjects") as string[];
  const subject = (s: string) =>
    subjects[subjectValues.indexOf(s as (typeof subjectValues)[number])] ||
    s ||
    "";

  const [pending, unread] = await Promise.all([
    Admission.countDocuments({ status: "pending" }),
    ContactMessage.countDocuments({ read: false }),
  ]);

  const f = (k: string, v: unknown): [string, string] => [
    t(`fieldNames.${k}`),
    String(v || ""),
  ];

  async function RequestsRead(){
    const admissions=await Admission.find({ status: "pending" }).sort({ createdAt: -1 }).limit(5).lean().catch(() => null);
    if(!admissions)return <section className="ov-panel db-state" role="alert">{t("dashboard.readError")} <CardRetry label={t("dashboard.retry")}/></section>;
    return (
      <RecentAdmissions digits={digits} total={pending}
        admissions={admissions.map((x) => ({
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
            }))}/>
    );
  }

  const loading=<CardSkeleton label={t("loadingHelp")}/>;
  const drawn:Record<HomeCard,()=>ReactNode>={
    trial:()=><div className="ov-block"><Suspense fallback={null}><TrialReviewNotice digits={digits}/></Suspense></div>,
    // The one toolbar of the page: not repeated in the command bar or farther down.
    numbers:()=><div className="ov-block db-actions"><Suspense fallback={loading}><ActionsRead read={operationsRead} digits={digits} role={admin.role} currency={c("currency")}/></Suspense></div>,
    classes:()=><div className="ov-block"><PhoneFold title={t("dashboard.folds.classes")} body="db-duo">
      <div className="ov-block db-today"><Suspense fallback={loading}><ClassesRead read={printNotice(dhakaDay(),language).catch(()=>undefined)} digits={digits} language={language}/></Suspense></div>
      {/* Roadmap #37: the owner's money glance (this page is admin and super admin only). */}
      <div className="ov-block db-money"><Suspense fallback={loading}><MoneyTodayCard locale={language} digits={digits} currency={c("currency")}/></Suspense></div>
    </PhoneFold></div>,
    exams:()=><div className="ov-block"><PhoneFold title={t("dashboard.folds.exams")} body="db-exams"><Suspense fallback={loading}>
      <ExamsRead read={examsRead} digits={digits} canCreate={permitted("centerExams",admin.role)}/></Suspense><MonthlyEvaluationCard digits={digits}/></PhoneFold></div>,
    dues:()=><div className="ov-block"><PhoneFold title={t("dashboard.folds.dueCalls")}><Suspense fallback={loading}><DueFollowUpNotice digits={digits} language={language}/></Suspense></PhoneFold></div>,
    work:()=><div className="ov-block"><PhoneFold title={t("dashboard.folds.work")}><DashboardWorkTabs title={t("dashboard.todayWork")}
      leadLabel={t("dashboard.leadTab")} taskLabel={t("dashboard.taskTab")}
      leads={<Suspense fallback={loading}><LeadFollowUps digits={digits} language={language}/></Suspense>}
      tasks={<Suspense fallback={loading}><TaskRead read={tasksRead} digits={digits}/></Suspense>}/></PhoneFold></div>,
    requests:()=>pending>0&&<div className="ov-block"><PhoneFold title={t("dashboard.folds.requests")}><Suspense fallback={loading}><RequestsRead/></Suspense></PhoneFold></div>,
    // Metro Line signature: the fee year as stations; same gate as the year report it links to.
    feeYear:()=><div className="ov-block"><PhoneFold title={t("dashboard.folds.feeYear")}><Suspense fallback={loading}><FeeYearRead locale={locale} digits={digits} currency={c("currency")}/></Suspense></PhoneFold></div>,
    // The public site's own work and what is still to be set up.
    site:()=><div className="ov-block"><Suspense fallback={loading}><SiteRead role={admin.role} digits={digits} userId={admin.id}/></Suspense></div>,
  };

  return (
    <div className="ov-page db-page">
      <div className="db-top">
        <div className="ov-block"><OverviewHeading name={admin.name} digits={digits} /><HomeLayout shown={cards} all={HOME_CARDS.filter(may)}/></div>
      </div>
      {new Date(`${dhakaDay()}T00:00:00Z`).getUTCDay()===6&&<div className="ov-block" data-weekly-visitors-shortcut>
        <Link className="admin-mini-button" href="/admin/leads/weekly">{(await getTranslations('leads.weekly'))('shortcut')}</Link>
      </div>}
      {dhakaDay().endsWith('-01')&&<div className="ov-block" data-month-end-shortcut>
        <Link className="admin-mini-button" href="/admin/reports/month-end">{(await getTranslations('reports.monthEnd'))('firstDayShortcut')}</Link>
      </div>}
      <div className="ov-block"><Suspense fallback={<CardSkeleton label={t("loadingHelp")}/>}>
        <BriefingRead operations={operationsRead} exams={examsRead} tasks={tasksRead} absences={absencesRead} intake={{pendingAdmissions:pending,unreadMessages:unread}} superadmin={admin.role==="superadmin"} classes={!!await getFeaturePermission('classes','write')} digits={digits}/>
      </Suspense></div>
      {cards.map(card=><Fragment key={card}>{drawn[card]()}</Fragment>)}
      {/* Both are silent while nothing is wrong. */}
      {scope.smsProblems&&<div className="ov-block"><SmsAutoProblems digits={digits}/></div>}
      {scope.database&&admin.role==="superadmin"&&<div className="ov-block"><CenterDatabaseUsage digits={digits} onlyWhenFull/></div>}
    </div>
  );
}

function CardSkeleton({label}:{label:string}){
  return <div className="ov-panel db-skeleton" aria-busy="true" aria-label={label}><div className="mec-skeleton"/></div>;
}
async function SiteRead({role,digits,userId}:{role:string;digits:Digits;userId:string}){
  const superadmin=role==="superadmin";
  const [site,teacherPhoto,notice,routine,unpriced,anyClass,teacherLogin,photos,store]=await Promise.all([
    SiteSettingsContent.exists({key:"main","name.bn":{$type:"string",$ne:""},"address.bn":{$type:"string",$ne:""}}),
    TeacherContent.exists({photoUrl:{$type:"string",$ne:""}}),
    Editorial.exists({kind:"notice",published:true}),
    MasterRoutine.exists({}),
    // Zero without the "free" mark means nobody has set the fee yet.
    CenterClassGroup.exists({active:true,monthlyFee:{$not:{$gt:0}},feeFree:{$ne:true}}),
    CenterClassGroup.exists({active:true}),
    User.exists({role:"teacher",active:true}),
    Editorial.countDocuments({kind:"gallery",published:true}),
    superadmin?currentStore():null,
  ]);
  return <SiteManagement role={role} digits={digits} userId={userId} checklist={{site:!!site,fees:!!anyClass&&!unpriced,routine:!!routine,
    teacherLogin:!!teacherLogin,teacherPhoto:!!teacherPhoto,notice:!!notice,gallery:photos>=3,
    // The backup page opens for a super admin only.
    ...(superadmin?{backup:!!store}:{})}}/>;
}
async function ActionsRead({read,digits,role,currency}:{read:Promise<OperationsData>;digits:Digits;role:string;currency:string}){
  return <DailyOperations data={await read} digits={digits} role={role} currency={currency}
    canAddStudent={permitted("centerStudents",role)} canCreateExam={permitted("centerExams",role)}/>;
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
async function ExamsRead({read,digits,canCreate}:{read:Promise<WorkspacePulse>;digits:Digits;canCreate:boolean}){
  return <OverviewExams pulse={await read} digits={digits} canCreate={canCreate}/>;
}
async function TaskRead({read,digits}:{read:Promise<Awaited<ReturnType<typeof adminTaskPulse>>|undefined>;digits:Digits}){
  const pulse=await read;
  if(pulse)return <AdminTaskPulse pulse={pulse} digits={digits}/>;
  const t=await getTranslations('adminRedesign.dashboard');
  return <section className="ov-panel db-state" role="alert">{t('readError')} <CardRetry label={t('retry')}/></section>;
}
/** Today's briefing waits for the reads the cards below already make; a failed read is said in words, never shown as done. */
async function BriefingRead({operations,exams,tasks,absences,intake,superadmin,classes,digits}:{operations:Promise<OperationsData>;exams:Promise<WorkspacePulse>;tasks:Promise<Awaited<ReturnType<typeof adminTaskPulse>>|undefined>;absences:Promise<Awaited<ReturnType<typeof absenceWork>>|undefined>;intake:{pendingAdmissions:number;unreadMessages:number};superadmin:boolean;classes:boolean;digits:Digits}){
  const [ops,pulse,taskPulse,absenceCalls,backupStale,more,starter]=await Promise.all([operations,exams.catch(()=>undefined),tasks,absences,superadmin?readBackupStale().catch(()=>false):false,officeWaiting(superadmin,classes),starterCounts().then(starterTotal).catch(()=>undefined)]);
  const balance=ops.sms.balance;
  const items=buildBriefing({
    intake,backupStale,absences:absenceCalls,...more.waiting,starter,
    leads:ops.leads.error?undefined:ops.leads,
    tasks:taskPulse,
    sms:ops.sms.error?undefined:{problems:ops.sms.problems,lowBalance:balance.ok&&balance.balance<LOW_SMS_BALANCE_TAKA},
    examsAwaitingMarks:pulse&&!pulse.error?pulse.awaitingMarks.length:undefined,
    owingStudents:ops.dues.error?undefined:ops.dues.students,
  });
  const incomplete=ops.leads.error||ops.sms.error||ops.dues.error||!pulse||pulse.error||!taskPulse||!absenceCalls||more.incomplete;
  return <TodayBriefing items={items} digits={digits} incomplete={!!incomplete}/>;
}
