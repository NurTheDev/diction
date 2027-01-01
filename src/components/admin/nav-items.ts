import {featureAccess, type IndividualFeature, type PermissionOverrides} from '@/lib/admin/individual-permissions';
import {
  Award,
  Bell,
  BookOpen,
  Bot,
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
  Hourglass,
  Images,
  Inbox,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  MessageCircle,
  MessageSquare,
  MessageSquareHeart,
  Newspaper,
  PanelsTopLeft,
  Scale,
  School,
  Settings,
  ShieldCheck,
  Timer,
  TrendingUp,
  UsersRound,
  Video,
  Wallet,
  type LucideIcon,
  UserCheck,
} from "lucide-react";
/**
 * The menu: eight sections, in the order a day at the desk happens (owner approved, 2026-12-28).
 *
 *   today · visitors · students · classes · exams · finance · communication · settings
 *
 * The first item of a section is its main screen, and a click on the section goes there. Every screen lives
 * in ONE section, and the tab bar on a page (`SECTION_TABS`) names the same family.
 *
 * Two rules this file does not break:
 *
 * · **Grouping is presentation, permission is not.** `permitted()` below is the whole of who may see
 *   what, and moving an item between sections never changes its answer — `tests/nav-groups.test.ts`
 *   holds the visible set of every role against a frozen table for exactly that reason.
 * · **`NAV_FOLDS` is the single list of sub-groups**: the sidebar and the rail flyouts both read it here.
 */
export const navGroups = [
  {
    key: "today",
    items: [
      ["/admin", "overview", LayoutDashboard],
      ["/admin/tasks", "workTasks", ListChecks],
    ],
  },
  {
    key: "visitors",
    items: [
      ["/admin/leads", "leads", Contact],
      ["/admin/leads?followUp=today", "followUps", CalendarClock],
      ["/admin/admissions", "admissions", ClipboardList],
      ["/admin/leads/schedules", "leadSchedules", CalendarClock],
      ["/admin/leads/funnel", "leadsFunnel", TrendingUp],
      ["/admin/leads/import", "importLeads", FileUp],
      ["/admin/intake-setup", "intake", ShieldCheck],
    ],
  },
  {
    key: "students",
    items: [
      ["/admin/students", "centerStudents", UsersRound],
      ["/admin/students/attendance", "attendance", UserCheck],
      ["/admin/accounts", "accounts", KeyRound],
    ],
  },
  {
    key: "classes",
    items: [
      ["/admin/classes", "classes", School],
      ["/admin/routine/master", "routineMaster", CalendarClock],
      ["/admin/routine/daily", "routineDaily", ClipboardCheck],
      ["/admin/materials", "materials", FileText],
      /* Every teacher once: website profile, login and classes. */
      ["/admin/faculty", "faculty", GraduationCap],
      ["/admin/teacher-pay", "teacherPay", Timer],
      ["/admin/teacher-cvs", "teacherCvs", FolderSearch],
    ],
  },
  {
    key: "exams",
    items: [
      ["/admin/center-exams", "centerExams", ClipboardCheck],
      ["/admin/students/exam-routine", "examRoutine", CalendarDays],
      ["/admin/model-tests", "modelTests", Timer],
      ["/admin/practice-tests", "practice", ListChecks],
      ["/admin/grading-scale", "gradingScale", Scale],
    ],
  },
  /* Every money screen in one section: taking a fee, who owes, the month's grid, reports. */
  {
    key: "finance",
    items: [
      ["/admin/students/collect", "centerDailyCash", Wallet],
      ["/admin/students/dues", "centerDues", Hourglass],
      ["/admin/students/fees-grid", "centerSheetView", FileText],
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
      ["/admin/portal-notices", "portalNotices", Bell],
      ["/admin/whatsapp", "whatsappGroups", MessageCircle],
      ["/admin/messages", "messages", Inbox],
      ["/admin/family-voice", "familyVoice", MessageSquareHeart],
      ["/admin/parent-videos", "parentVideos", Video],
    ],
  },
  {
    key: "settings",
    items: [
      ["/admin/site-settings", "siteSettings", Settings],
      ["/admin/hero", "hero", PanelsTopLeft],
      ["/admin/content?kind=notice", "notice", Newspaper],
      ["/admin/content?kind=blog", "blog", FilePenLine],
      ["/admin/content?kind=gallery", "gallery", Images],
      ["/admin/content?kind=video", "video", Video],
      ["/admin/content?kind=other", "otherContent", FileText],
      ["/admin/achievements", "achievements", Award],
      ["/admin/alumni", "alumni", GraduationCap],
      ["/admin/site-content", "siteContent", ListChecks],
      ["/admin/media", "media", Images],
      ["/admin/courses", "courses", BookOpen],
      ["/admin/public-sheets", "sheets", FileText],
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
    key: "moneyReports",
    group: "finance",
    items: ["reportsHub", "reportsDaily", "reportsMonthly", "reportsAudit", "reportsYear"],
  },
  {
    key: "siteCms",
    group: "settings",
    items: ["siteSettings", "hero", "notice", "blog", "gallery", "video", "otherContent", "achievements", "alumni", "siteContent", "media"],
  },
  { key: "learning", group: "settings", items: ["courses", "sheets"] },
  { key: "maintenance", group: "settings", items: ["backup", "recycleBin", "audit"] },
] as const;

export const FOLD_ICONS: Record<string, LucideIcon> = {
  moneyReports: TrendingUp,
  siteCms: PanelsTopLeft,
  learning: BookOpen,
  maintenance: History,
};

/** Below this many visible doors in a section, folds flatten so narrow roles see every door at once. */
export const FOLD_MIN_ITEMS = 6;

export function foldOfItem(key: string): NavFold | undefined {
  return NAV_FOLDS.find((fold) => fold.items.includes(key));
}

/* Permission sets are never changed by regrouping: student money/records, classes, CV bank, call schedules and
   grading scales belong to admin/superadmin; owner-only tools stay owner-only; narrow roles keep their
   exact screens, now each inside a single section. */
const CENTER_STUDENT_SCREENS = [
  "centerStudents",
  "centerDailyCash",
  "centerSheetView",
  "centerDues",
];
/* The centre's totals. Nobody below admin sees them until an admin gives that person "Money reports" (owner, 2027-01-01). */
const MONEY_REPORTS = ["reportsHub", "reportsDaily", "reportsMonthly", "reportsAudit", "reportsYear", "reportsProfit", "reportsMonthEnd"];
const ADMIN_ONLY_SCREENS = [
  "classes",
  "whatsappGroups",
  "teacherCvs",
  "teacherPay",
  "intake",
  "gradingScale",
  "leadSchedules",
  "alumni",
];

export const featureForNav:Record<string,IndividualFeature>={
  blog:'blog',notice:'notice',video:'video',gallery:'gallery',otherContent:'otherContent',sheets:'sheets',hero:'hero',faculty:'faculty',
  centerExams:'centerExams',examRoutine:'examRoutine',modelTests:'modelTests',practice:'practice',
  classes:'classes',whatsappGroups:'classes',routineMaster:'schedule',routineDaily:'schedule',centerStudents:'students',
  centerDailyCash:'payments',centerDues:'payments',centerSheetView:'payments',sms:'sms',teacherPay:'teacherPay',
  ...Object.fromEntries(MONEY_REPORTS.map(key=>[key,'reports' as const])),
};
export function permitted(key:string,role:string,overrides?:PermissionOverrides){
  const feature=featureForNav[key];
  /* Whoever takes fees closes their own drawer on the daily report; the page shows them only their own receipts. */
  if(key==='reportsDaily'&&featureAccess(role,overrides,'payments','write')&&role!=='teacher')return true;
  if(feature&&overrides){
    const mode=overrides[feature];
    const group=feature==='blog'||['notice','video','gallery','otherContent','sheets','hero','faculty'].includes(feature)?overrides.content:
      ['centerExams','examRoutine','modelTests','practice'].includes(feature)?overrides.exams:undefined;
    if(mode&&mode!=='inherit'||group&&group!=='inherit')return featureAccess(role,overrides,feature,key==='centerDailyCash'?'write':'read');
  }
  if(CENTER_STUDENT_SCREENS.includes(key)||MONEY_REPORTS.includes(key)||ADMIN_ONLY_SCREENS.includes(key))return role==='admin'||role==='superadmin';
  if(role==='content_editor')return ['workTasks','blog','sheets'].includes(key);
  if(role==='exam_manager')return ['workTasks','centerExams','examRoutine','modelTests','practice'].includes(key);
  if(key==='roles')return role==='admin'||role==='superadmin';
  if(['audit','ai','backup','familyVoice'].includes(key))return role==='superadmin';
  if(key==='sms')return role==='admin'||role==='superadmin';
  return role==='admin'||role==='superadmin'||role==='staff';
}
