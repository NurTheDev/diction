import {featureAccess, type IndividualFeature, type PermissionOverrides} from '@/lib/admin/individual-permissions';
import {
  Award,
  Bell,
  BookOpen,
  Bot,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  Contact,
  FilePenLine,
  FileText,
  FileUp,
  FolderSearch,
  GraduationCap,
  History,
  Images,
  Inbox,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Newspaper,
  PanelsTopLeft,
  Phone,
  Scale,
  School,
  Settings,
  ShieldCheck,
  TrendingUp,
  UsersRound,
  Video,
  Wallet,
  type LucideIcon,
  UserCheck,
} from "lucide-react";
/**
 * UX-G · Six task-based sections, in the order the day happens.
 *
 * The owner asked for every job to live in ONE place rather than being split across sections:
 *   1. `daily`         — Overview, all five Visitors screens (folded), Admissions, Trial bookings, Trial times.
 *   2. `students`      — Classes & batches, Students, portal Batches, weekly/daily Routine, Exams & tests (folded).
 *   3. `finance`       — Collect fee, Due list, Monthly fee sheet, older Fee invoices, and all money Reports (folded).
 *   4. `communication` — SMS, contact Messages, Portal notices, public Notices.
 *   5. `website`       — Courses, Learning materials, Lecture sheets, public Faculty profiles, Website CMS (folded).
 *   6. `system`        — Portal logins (teacher/student/parent), Teacher CVs, Intake settings, Roles, AI, Data & history (folded).
 *
 * Two rules this file does not break:
 *
 * · **Grouping is presentation, permission is not.** `permitted()` below is the whole of who may see
 *   what, and moving an item between sections never changes its answer — `tests/nav-groups.test.ts`
 *   holds the visible set of every role against a frozen table for exactly that reason.
 * · **Screens that belong together stay in one section AND one fold.** `NAV_FOLDS` is the single list
 *   of sub-groups: the sidebar, the rail flyouts and `tests/sidebar-rail.test.ts` all read it here, so a
 *   screen can never join a subject on a page tab while being left out of its sidebar fold.
 */
export const navGroups = [
  {
    key: "daily",
    items: [
      ["/admin", "overview", LayoutDashboard],
      ["/admin/tasks", "workTasks", ListChecks],
      /* Manual calls and SMS sends have separate schedules; neither label promises the other. */
      ["/admin/leads", "leads", Contact],
      ["/admin/leads?followUp=today", "followUps", CalendarClock],
      ["/admin/leads/calls", "leadCalls", Phone],
      ["/admin/leads/schedules", "leadSchedules", CalendarClock],
      ["/admin/leads/funnel", "leadsFunnel", TrendingUp],
      ["/admin/leads/import", "importLeads", FileUp],
      /* Walk-in / web intake and the trial slots those bookings sit in stay together. */
      ["/admin/admissions", "admissions", ClipboardList],
      ["/admin/bookings", "bookings", CalendarCheck],
      ["/admin/slots", "slots", CalendarDays],
      ["/admin/intake-setup", "intake", ShieldCheck],
      ["/admin/teacher-cvs", "teacherCvs", FolderSearch],
    ],
  },
  {
    key: "students",
    items: [
      ["/admin/classes", "classes", School],
      ["/admin/students", "centerStudents", UsersRound],
      ["/admin/students/attendance", "attendance", UserCheck],
      ["/admin/batches", "batches", CalendarRange],
      ["/admin/routine/master", "routineMaster", CalendarClock],
      ["/admin/routine/daily", "routineDaily", ClipboardCheck],
      /* Exams & tests ▸ centre exams & results, grading scales, online model tests, practice tests. */
      ["/admin/center-exams", "centerExams", ClipboardCheck],
      ["/admin/students/exam-routine", "examRoutine", CalendarDays],
      ["/admin/grading-scale", "gradingScale", Scale],
      ["/admin/model-tests", "modelTests", ClipboardCheck],
      ["/admin/practice-tests", "practice", ClipboardCheck],
    ],
  },
  /* Every money screen in one section: taking a fee, who owes, the month's grid, older invoices, reports. */
  {
    key: "finance",
    items: [
      ["/admin/students/collect", "centerDailyCash", Wallet],
      ["/admin/students/dues", "centerDues", Wallet],
      ["/admin/students/fees-grid", "centerSheetView", FileText],
      ["/admin/fees", "fees", Wallet],
      ["/admin/reports", "reportsHub", TrendingUp],
      ["/admin/reports/daily", "reportsDaily", Wallet],
      ["/admin/reports/monthly", "reportsMonthly", CalendarRange],
      ["/admin/reports/receipt-audit", "reportsAudit", ClipboardCheck],
      ["/admin/reports/year", "reportsYear", FileText],
    ],
  },
  {
    key: "communication",
    items: [
      ["/admin/sms", "sms", MessageSquare],
      ["/admin/messages", "messages", Inbox],
      ["/admin/portal-notices", "portalNotices", Bell],
      ["/admin/parent-videos", "parentVideos", Video],
      ["/admin/content?kind=notice", "notice", Newspaper],
    ],
  },
  {
    key: "website",
    items: [
      /* Learning content a family reads or downloads stays together (Courses, Materials, Lecture sheets). */
      ["/admin/courses", "courses", BookOpen],
      ["/admin/materials", "materials", FileText],
      ["/admin/public-sheets", "sheets", FileText],
      /* Public website teacher cards — NOT teacher logins (those are Portal logins in `system`). */
      ["/admin/faculty", "faculty", GraduationCap],
      ["/admin/hero", "hero", PanelsTopLeft],
      ["/admin/content?kind=blog", "blog", FilePenLine],
      ["/admin/content?kind=video", "video", Video],
      ["/admin/content?kind=gallery", "gallery", Images],
      ["/admin/content?kind=other", "otherContent", FileText],
      ["/admin/achievements", "achievements", Award],
      ["/admin/alumni", "alumni", GraduationCap],
      ["/admin/site-content", "siteContent", ListChecks],
      ["/admin/media", "media", Images],
      ["/admin/site-settings", "siteSettings", Settings],
    ],
  },
  {
    key: "system",
    items: [
      ["/admin/accounts", "accounts", UsersRound],
      ["/admin/permissions", "roles", ShieldCheck],
      ["/admin/ai", "ai", Bot],
      ["/admin/backup", "backup", FileUp],
      ["/admin/recycle-bin", "recycleBin", History],
      ["/admin/audit", "audit", History],
    ],
  },
] as const;

export interface NavFold {
  key: string;
  group: string;
  items: readonly string[];
}

/** Sub-groups inside a section, rendered in place where their first item sits. Labels: adminRedesign.folds.<key>. */
export const NAV_FOLDS: readonly NavFold[] = [
  {
    key: "visitors",
    group: "daily",
    items: [
      "leads",
      "followUps",
      "leadCalls",
      "leadSchedules",
      "leadsFunnel",
      "importLeads",
    ],
  },
  {
    key: "exams",
    group: "students",
    items: ["centerExams", "examRoutine", "gradingScale", "modelTests", "practice"],
  },
  {
    key: "moneyReports",
    group: "finance",
    items: [
      "reportsHub",
      "reportsDaily",
      "reportsMonthly",
      "reportsAudit",
      "reportsYear",
    ],
  },
  {
    key: "siteCms",
    group: "website",
    items: [
      "hero",
      "blog",
      "video",
      "gallery",
      "otherContent",
      "achievements",
      "alumni",
      "siteContent",
      "media",
      "siteSettings",
    ],
  },
  {
    key: "maintenance",
    group: "system",
    items: ["backup", "recycleBin", "audit"],
  },
] as const;

export const FOLD_ICONS: Record<string, LucideIcon> = {
  visitors: Contact,
  exams: GraduationCap,
  moneyReports: TrendingUp,
  siteCms: PanelsTopLeft,
  maintenance: History,
};

/** Below this many visible doors in a section, folds flatten so narrow roles see every door at once. */
export const FOLD_MIN_ITEMS = 6;

export function foldOfItem(key: string): NavFold | undefined {
  return NAV_FOLDS.find((fold) => fold.items.includes(key));
}

/* Permission sets are unchanged by UX-G: student money/records, classes, CV bank, call schedules and
   grading scales belong to admin/superadmin; owner-only tools stay owner-only; narrow roles keep their
   exact screens, now each inside a single section. */
const CENTER_STUDENT_SCREENS = [
  "centerStudents",
  "centerDailyCash",
  "centerSheetView",
  "centerDues",
];
const ADMIN_ONLY_SCREENS = [
  "classes",
  "teacherCvs",
  "intake",
  "gradingScale",
  "leadSchedules",
  "reportsProfit",
  "alumni",
];

export const featureForNav:Record<string,IndividualFeature>={
  blog:'blog',notice:'notice',video:'video',gallery:'gallery',otherContent:'otherContent',sheets:'sheets',hero:'hero',faculty:'faculty',
  centerExams:'centerExams',examRoutine:'examRoutine',modelTests:'modelTests',practice:'practice',
  classes:'classes',routineMaster:'schedule',routineDaily:'schedule',centerStudents:'students',
  centerDailyCash:'payments',centerDues:'payments',centerSheetView:'payments',sms:'sms',
};
export function permitted(key:string,role:string,overrides?:PermissionOverrides){
  const feature=featureForNav[key];
  if(feature&&overrides){
    const mode=overrides[feature];
    const group=feature==='blog'||['notice','video','gallery','otherContent','sheets','hero','faculty'].includes(feature)?overrides.content:
      ['centerExams','examRoutine','modelTests','practice'].includes(feature)?overrides.exams:undefined;
    if(mode&&mode!=='inherit'||group&&group!=='inherit')return featureAccess(role,overrides,feature,key==='centerDailyCash'?'write':'read');
  }
  if(CENTER_STUDENT_SCREENS.includes(key)||ADMIN_ONLY_SCREENS.includes(key))return role==='admin'||role==='superadmin';
  if(role==='content_editor')return ['workTasks','blog','sheets'].includes(key);
  if(role==='exam_manager')return ['workTasks','centerExams','examRoutine','modelTests','practice'].includes(key);
  if(key==='roles')return role==='admin'||role==='superadmin';
  if(['audit','ai','backup'].includes(key))return role==='superadmin';
  if(key==='sms')return role==='admin'||role==='superadmin';
  return role==='admin'||role==='superadmin'||role==='staff';
}
