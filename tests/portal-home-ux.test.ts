/**
 * UX-E · Teacher & student portal home guard.
 *
 * Proves without a browser or database:
 *   - schedule fallback (today → next non-empty day in the 7-day window → null);
 *   - class performance math (absence is not 0%, pass rate divides by present, null when empty);
 *   - the aggregation pipeline matches ONLY the teacher's exams & class groups;
 *   - stored Bangla shift labels map back to canonical keys for English screens;
 *   - teacher & student pulse readers/components NEVER query or render fee/due/guardian/ledger fields
 *     (checked on comment-stripped source, not just comments about intent);
 *   - both home pages put the day's work first and every page of a portal is exactly one tile;
 *   - every `portalHome.*` key used by the components resolves in both catalogs.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  barHeightPct,
  classPerformancePipeline,
  displayShift,
  enrolledInClasses,
  localName,
  meanPercent,
  nextTeachingDay,
  passRate,
} from "../src/lib/portal/teacher-summary";
import { PORTAL_DOORS, PORTAL_HOME } from "../src/lib/portal/doors";
import bn from "../src/messages/bn.json";
import en from "../src/messages/en.json";

const read = (f: string) => readFileSync(f, "utf8");
/** Strip block + line comments so rules inspect executable code, never explanatory prose. */
const code = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const compact = (s: string) => s.replace(/\s+/g, "");

// ── 1. Schedule fallback ───────────────────────────────────────────────────────────────────────
assert.deepEqual(nextTeachingDay(null), { day: null, isToday: false });
const today = { date: "2026-12-07", rows: [] as unknown[] };
const mon = { date: "2026-12-08", rows: [] as unknown[] };
const tue = { date: "2026-12-09", rows: [{}] };
const wed = { date: "2026-12-10", rows: [{}, {}] };
assert.deepEqual(
  nextTeachingDay({ today, week: [today, mon, tue, wed] }),
  { day: tue, isToday: false },
  "empty today falls forward to the first non-empty day, skipping empty days",
);
const busyToday = { date: "2026-12-07", rows: [{}] };
assert.deepEqual(
  nextTeachingDay({ today: busyToday, week: [busyToday, tue] }),
  { day: busyToday, isToday: true },
  "today with periods wins over later days",
);
assert.deepEqual(
  nextTeachingDay({ today, week: [today, mon] }),
  { day: null, isToday: false },
  "an entirely empty week has no next teaching day",
);

// ── 2. Performance math (absence is not zero) ─────────────────────────────────────────────────
assert.equal(passRate(0, 0), null, "no present candidates → null, never a fake 0%");
assert.equal(passRate(5, 0), null);
assert.equal(passRate(0, 10), 0);
assert.equal(passRate(2, 3), 66.7);
assert.equal(passRate(-2, 10), 0, "negative passed clamps to 0");
assert.equal(meanPercent([]), null);
assert.equal(meanPercent([NaN, Infinity, -1]), null);
assert.equal(meanPercent([80, 70]), 75);
assert.equal(meanPercent([80, 70, 90.04]), 80);

assert.equal(
  enrolledInClasses(new Map([["a", 12], ["b", 9], ["other-class", 50]]), ["a", "b", "missing"]),
  21,
  "only the teacher's own classes of this exam are summed",
);

const examIds = ["exam-1", "exam-2"];
const classIds = ["cls-1"];
const pipeline = classPerformancePipeline(examIds, classIds) as Record<string, any>[];
assert.deepEqual(pipeline[0], {
  $match: { exam: { $in: examIds }, classGroup: { $in: classIds } },
});
const group = pipeline[1].$group;
assert.deepEqual(group.present, { $sum: { $cond: [{ $ne: ["$grade", "ABSENT"] }, 1, 0] } });
assert.deepEqual(group.avgPct, {
  $avg: { $cond: [{ $ne: ["$grade", "ABSENT"] }, "$percentage", null] },
});
assert.deepEqual(group.topPct, {
  $max: { $cond: [{ $ne: ["$grade", "ABSENT"] }, "$percentage", null] },
});
assert.equal(
  JSON.stringify(group.passed),
  JSON.stringify({
    $sum: {
      $cond: [
        { $and: [{ $ne: ["$grade", "ABSENT"] }, { $ne: ["$grade", "F"] }] },
        1,
        0,
      ],
    },
  }),
  "F and ABSENT do not count as passes",
);

assert.equal(barHeightPct(null), 0);
assert.equal(barHeightPct(0), 0);
assert.equal(barHeightPct(2), 10, "tiny positive averages keep a visible 10% bar");
assert.equal(barHeightPct(64.4), 64);
assert.equal(barHeightPct(140), 100);

// ── 3. Localization helpers ───────────────────────────────────────────────────────────────────
const bnShifts = [
  bn.classAdmin.shiftMorning,
  bn.classAdmin.shiftDay,
  bn.classAdmin.shiftEvening,
];
assert.equal(displayShift("morning", bnShifts), "morning");
assert.equal(displayShift(bnShifts[0], bnShifts), "morning");
assert.equal(displayShift(bnShifts[1], bnShifts), "day");
assert.equal(displayShift(bnShifts[2], bnShifts), "evening");
assert.equal(displayShift("প্রভাতী", bnShifts), null, "owner's free-text shift stays verbatim");
assert.equal(displayShift("", bnShifts), null);

assert.equal(localName({ bn: "নবম", en: "Nine" }, "en"), "Nine");
assert.equal(localName({ bn: "নবম", en: "" }, "en"), "নবম");
assert.equal(localName({ bn: "নবম", en: "Nine" }, "bn"), "নবম");
assert.equal(localName({ bn: "", en: "Nine" }, "bn"), "Nine");
assert.equal(localName(null, "en"), "");

// ── 4. No payment / guardian / ledger fields in teacher pulse (or student pulse) ──────────────
const FORBIDDEN_CODE =
  /\b(guardianPhone|altPhone|studentPhone|guardianName|feeHistory|monthlyFee|feeFree|dues?|payment|receipt|cashbook|ledger|instalment|installment|waiver|discount|Fees|CashEntry)\b/;

const teacherPulseSrc = code(read("src/lib/portal/teacher-pulse.ts"));
const teacherViewSrc = code(read("src/components/portal/teacher-home-pulse.tsx"));
const teacherSummarySrc = code(read("src/lib/portal/teacher-summary.ts"));
const studentPulseSrc = code(read("src/lib/portal/student-pulse.ts"));
const studentViewSrc = code(read("src/components/portal/student-home-pulse.tsx"));

for (const [name, src] of [
  ["teacher-pulse.ts", teacherPulseSrc],
  ["teacher-home-pulse.tsx", teacherViewSrc],
  ["teacher-summary.ts", teacherSummarySrc],
  ["student-pulse.ts", studentPulseSrc],
  ["student-home-pulse.tsx", studentViewSrc],
] as const) {
  assert.ok(
    !FORBIDDEN_CODE.test(src),
    `${name} must not reference payment/fee/guardian identifiers: ${src.match(FORBIDDEN_CODE)?.[0]}`,
  );
}

/* Student home still links to `/dashboard/fees` from its top cards (own receipts), but the
   centre-class pulse itself never reads money. */
assert.match(teacherPulseSrc, /getExamScope\(\)/);
assert.match(compact(teacherPulseSrc), /CenterStudent\.aggregate<\{[^}]*\}>\(\[\{\$match:\{classGroup:\{\$in:groupIds\},status:"active"\}\}/);
assert.match(compact(teacherPulseSrc), /CenterExamResult\.aggregate/);
assert.match(compact(teacherPulseSrc), /CenterExam\.find\(\{classGroups:\{\$in:groupIds\},status:"published"\}\)/);
assert.ok(
  !teacherPulseSrc.includes("CenterStudent.find"),
  "teacher pulse never reads student documents — headcounts are aggregated only",
);
assert.match(teacherPulseSrc, /\.select\("name active order"\)/, "class groups select name/active/order only");

assert.match(studentPulseSrc, /account\?\.centerStudent/);
assert.match(studentPulseSrc, /portalResultStudents\(/);
assert.match(studentPulseSrc, /studentResultHistory\(studentId, locale\)/);
assert.match(studentPulseSrc, /const IDENTITY_SELECT = "studentId name roll status classGroup examShift group subjectsOff subjectsOn"/);
assert.match(studentPulseSrc, /dailySheet\(group\.id, groupShift, todayIso\(\), language\)/);
assert.match(compact(studentPulseSrc), /CenterExam\.find\(\{classGroups:student\.classGroup,examShift:.*date:\{\$gte:todayIso\(\)\},?\}\)/);

// ── 5. Notices reader ──────────────────────────────────────────────────────────────────────────
const noticesSrc = code(read("src/lib/portal/portal-notices.ts"));
assert.match(compact(noticesSrc), /Editorial\.find\(\{kind:"notice",published:true\}\)/);
assert.match(compact(noticesSrc), /PortalNotice\.find\(\{\$and:\[\{published:true\},mine\]\}\)/);
assert.match(noticesSrc, /mine = await readablePosts\(user\)/);

// ── 6. Page ordering & preserved contracts ────────────────────────────────────────────────────
const teacherPage = read("src/app/[locale]/teacher/page.tsx");
assert.ok(
  teacherPage.indexOf("<TeacherHomePulse") > -1 &&
    teacherPage.indexOf("<TeacherHomePulse") < teacherPage.indexOf('id="courses"') &&
    teacherPage.indexOf("<TeacherHomePulse") < teacherPage.indexOf("<TeacherForms"),
  "teacher pulse sits above #courses and TeacherForms",
);
assert.ok(teacherPage.indexOf('<PortalHomeShortcuts role="teacher"') > teacherPage.indexOf("</TeacherHomePulse>") && teacherViewSrc.includes("data-take-roll"),
  "a teacher starts with today's classes and their roll call; the tiles come last");
for (const hook of [
  'id="courses"',
  "<TeacherForms",
  "<MorningJobs",
  '<PortalHomeShortcuts role="teacher"',
]) {
  assert.ok(teacherPage.includes(hook), `teacher page keeps ${hook}`);
}
assert.ok(!teacherPage.includes("locale==='bn'?"), "no compact locale ternaries in teacher page");

const studentPage = read("src/app/[locale]/dashboard/page.tsx");
assert.ok(
  /<StudentHomePulse [^>]*>\{pages\}<\/StudentHomePulse>/.test(studentPage) &&
    studentViewSrc.indexOf("data-student-today") < studentViewSrc.indexOf("data-student-latest-result") &&
    studentViewSrc.indexOf("data-student-latest-result") < studentViewSrc.indexOf("{children}"),
  "the day's classes come first, then the last result, then every page as a tile",
);
assert.ok(/canStudy = !!profile && intakeEnabled\(\)/.test(studentPage) && studentPage.includes('canStudy ? [] : ["study", "modelTests"]'), "no tile leads to a page that is locked");
/* Every page of a portal is one tile: a new page nobody can reach fails here, and so does a tile to nowhere. */
for (const role of ["student", "parent", "teacher"] as const) {
  const home = PORTAL_HOME[role], doors = PORTAL_DOORS[role];
  const pages = readdirSync(`src/app/[locale]${home}`, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => `${home}/${entry.name}`);
  assert.deepEqual(doors.map((door) => door.href).filter((href) => href.startsWith(home)).sort(), pages.sort(), `${role}: one tile for each page`);
  assert.equal(new Set(doors.map((door) => door.key)).size, doors.length, `${role}: no door twice`);
  assert.ok(doors.some((door) => door.href === "/study-buddy"), `${role}: the AI helper is one tap away`);
  assert.equal(doors.filter((door) => door.bar).length, 4, `${role}: the phone bar holds home and four more`);
  for (const catalog of [bn, en]) for (const door of doors) {
    assert.ok((catalog.portalShortcuts.door as Record<string, string>)[door.key]?.trim(), `portalShortcuts.door.${door.key}`);
    if (door.bar) assert.ok((catalog.portalShortcuts.bar as Record<string, string>)[door.key]?.trim(), `portalShortcuts.bar.${door.key}`);
  }
  assert.match(read(`src/app/[locale]${home}/layout.tsx`), new RegExp(`<PortalShell role="${role}"`), `${role}: every page sits in the portal frame`);
}
assert.match(teacherPage, /can\("payments"\) \? \[\] : \["unpaid"\]/, "a teacher without the money permission is not offered the unpaid list");
for (const hook of ["<Learner", "<PortalHomeShortcuts", 't("noStudent")']) {
  assert.ok(studentPage.includes(hook), `student page keeps ${hook}`);
}

assert.match(studentViewSrc, /<ResultTrend history=\{pulse\.history\} digits=\{digits\} language=\{language\}/);
assert.match(read("src/components/portal/learner.tsx"), /own && !view\.attendance\.length/, "a student with no roll call yet sees no empty attendance card");
for (const [name, src] of [['teacher', teacherViewSrc], ['student', studentViewSrc], ['student page', studentPage]] as const)
  assert.equal(/gapsTitle|ComingFeatures/.test(src), false, `the ${name} home never tells its reader what the program cannot do yet`);

// ── 7. Catalog completeness & CSS manifest ────────────────────────────────────────────────────
const viewSources = [
  read("src/components/portal/teacher-home-pulse.tsx"),
  read("src/components/portal/student-home-pulse.tsx"),
  read("src/components/portal/home-notices.tsx"),
  teacherPage,
  studentPage,
];
const usedPortalKeys = new Set<string>();
for (const src of viewSources) {
  for (const m of src.matchAll(/\b(?:t|ph)\("([a-zA-Z0-9]+)"\)/g)) {
    if (m[1] in en.portalHome) usedPortalKeys.add(m[1]);
  }
}
for (const key of Object.keys(en.portalHome)) {
  assert.equal(typeof (bn.portalHome as Record<string, string>)[key], "string", `bn.portalHome.${key}`);
}
for (const key of usedPortalKeys) {
  assert.ok((en.portalHome as Record<string, string>)[key]?.trim(), `en.portalHome.${key}`);
  assert.ok((bn.portalHome as Record<string, string>)[key]?.trim(), `bn.portalHome.${key}`);
}

const globals = read("src/app/globals.css");
assert.equal(
  globals.split('@import "../styles/portals/home-pulse.css";').length - 1,
  1,
  "home-pulse.css imported exactly once",
);
const pulseCss = read("src/styles/portals/home-pulse.css");
assert.match(pulseCss, /@media \(max-width: 1023px\)/);
assert.match(pulseCss, /@media \(max-width: 599px\)/);
assert.match(pulseCss, /@media print/);

console.log(
  `portal-home-ux: schedule fallback, absence-aware performance math & pipeline, shift/name localization, zero ledger/payment identifiers in pulse readers & views, page ordering + frozen hooks, and ${Object.keys(en.portalHome).length} portalHome catalog keys verified.`,
);
