/**
 * UX-D · Admin workspace UX guard.
 *
 * Proves the click-reduction rules without a browser:
 *   - exam defaults: ⅓ pass marks (100→33, 50→17, 25→8), Bangla/Latin mark parsing, active scale
 *     preselection, type+month+year title suggestions, and Written+MCQ split totals;
 *   - quick search is role-gated by the sidebar's own `permitted()` table, ReDoS-escaped, capped,
 *     and answers { ok: false } on failure rather than leaking an error or throwing;
 *   - the exam pulse degrades to an inline error state instead of blanking the Overview;
 *   - the command bar drops stale responses and has loading, error/retry and empty+prefill states;
 *   - the morning toolbar holds exactly the four owner-named verbs in order;
 *   - staff Overview stays visitor-queue only.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  defaultScaleId,
  MARK_PRESETS,
  marksNumber,
  modelTestSubjectName,
  passMarkFor,
  SPLIT_PRESETS,
  splitTotal,
  suggestExamName,
} from "../src/lib/exams/exam-defaults";
import bn from "../src/messages/bn.json";
import en from "../src/messages/en.json";

const read = (f: string) => readFileSync(f, "utf8");
const compact = (s: string) => s.replace(/\s+/g, "");

// ── 1. Pass marks & parsing ────────────────────────────────────────────────────────────────────
const expectedPasses: [number, number][] = [
  [100, 33],
  [50, 17],
  [25, 8],
  [30, 10],
  [70, 23],
  [60, 20],
  [20, 7],
  [15, 5],
  [10, 3],
  [1, 1],
];
for (const [full, pass] of expectedPasses) {
  assert.equal(passMarkFor(full), pass, `pass mark for ${full} is ${pass}`);
  assert.ok(passMarkFor(full) <= full, "pass never exceeds full marks");
}
for (const bad of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
  assert.equal(passMarkFor(bad), 0, `non-positive/invalid full mark ${bad} gives 0`);
}
assert.equal(marksNumber("১০০"), 100, "Bangla digits parse as marks");
assert.equal(marksNumber("50"), 50);
assert.equal(marksNumber(""), 0);
assert.equal(marksNumber("abc"), 0);
assert.equal(marksNumber("-20"), 0);
for (const preset of MARK_PRESETS) {
  assert.equal(preset.pass, passMarkFor(preset.full), `preset ${preset.full}/${preset.pass} agrees with passMarkFor`);
}
for (const split of SPLIT_PRESETS) {
  const { full, pass } = splitTotal(split.written, split.mcq);
  assert.equal(full, split.written + split.mcq);
  assert.equal(pass, passMarkFor(full));
}

// ── 2. Scale & name suggestions ────────────────────────────────────────────────────────────────
const scales = [
  { id: "s-old", name: "Old", active: false },
  { id: "s-live", name: "Standard", active: true },
];
assert.equal(defaultScaleId(scales), "s-live", "the centre's active scale is preselected on create");
assert.equal(defaultScaleId(scales, "Old"), "s-old", "editing keeps the exam's own saved scale");
assert.equal(defaultScaleId(scales, "Gone"), "s-live", "a deleted saved scale falls back to the active one");
assert.equal(defaultScaleId([{ id: "s-old", name: "Old", active: false }]), "", "no active scale means the standard default bands");

const enMonths = Object.values(en.common.months);
const bnMonths = Object.values(bn.common.months);
assert.equal(
  suggestExamName("Monthly exam", "2026-12-07", enMonths),
  "Monthly exam · December 2026",
);
assert.equal(
  suggestExamName(bn.exams.typeLabels.monthly, "2026-01-15", bnMonths, "২০২৬"),
  `${bn.exams.typeLabels.monthly} · ${bn.common.months.january} ২০২৬`,
  "the suggested Bangla title uses the operator's own digits",
);
assert.equal(suggestExamName("Monthly exam", "", enMonths), "", "an incomplete date suggests nothing");
assert.equal(suggestExamName("  ", "2026-12-07", enMonths), "", "an empty type suggests nothing");

assert.equal(modelTestSubjectName('মডেল টেস্ট · রাউন্ড ১','model_test',['গণিত']),
  'মডেল টেস্ট · রাউন্ড ১ · গণিত','older saved rounds acquire a readable subject on the list without rewriting the saved title');
assert.equal(modelTestSubjectName('মডেল টেস্ট · রাউন্ড ১ · বাংলা','model_test',['বাংলা']),
  'মডেল টেস্ট · রাউন্ড ১ · বাংলা','a title already naming the subject is not doubled');
assert.equal(modelTestSubjectName('Custom monthly','monthly',['Math']),
  'Custom monthly','other exam types remain unchanged');
assert.equal(modelTestSubjectName('Round 1','model_test',[]),'Round 1','an empty subject is never guessed');

// ── 3. Quick search & pulse guards ─────────────────────────────────────────────────────────────
const search = read("src/actions/admin-workspace.ts");
assert.ok(search.startsWith('"use server";'), "quickWorkspaceSearch is a server action module");
assert.ok(search.includes("await getStaff()"), "requires a signed-in staff session");
assert.ok(search.includes('permitted("centerStudents", staff.role)'), "student hits require centerStudents permission");
assert.ok(search.includes('permitted("centerExams", staff.role)'), "exam hits require centerExams permission");
assert.ok(search.includes("literalSearch(q)"), "user text is escaped before becoming a RegExp");
assert.ok(search.includes('formatDigits(q, "en")'), "Bangla phone digits match normalized stored phones");
assert.ok(search.includes(".limit(6)") && search.includes(".limit(4)"), "result counts are capped");
assert.ok(/catch\s*\{\s*return \{ ok: false, \.\.\.EMPTY \};/.test(search), "DB errors return ok:false, never throw or leak details");
assert.ok(/const EMPTY[^=]*=\s*\{\s*students: \[\],\s*exams: \[\],\s*visitors: \[\],\s*receipts: \[\],?\s*\}/.test(search), "the empty answer carries no records of any kind");
// #35 · visitors and receipts join the same search, behind the same permission table.
assert.ok(search.includes('permitted("leads", staff.role)'), "visitor hits require the leads permission");
assert.ok(/canStudents \? findReceipts\(q, lang\)/.test(search), "receipt hits require student-record permission (admin roles)");
assert.ok(search.includes("deletedAt: null"), "binned visitors never appear in search");
const receiptSearch = read("src/lib/center/receipt-search.ts");
assert.ok(receiptSearch.includes("receiptKey: key") && !/amount|total/.test(receiptSearch), "receipt lookup is an exact key match with no money math");
const sidebarSrc = read("src/components/admin/sidebar.tsx");
assert.ok(sidebarSrc.includes("/admin?find=${encodeURIComponent(search.trim())}"), "sidebar hands its words to the overview record search");
assert.ok(read("src/components/admin/admin-command-bar.tsx").includes('get("find")') && read("src/components/admin/shell.tsx").includes("<AdminCommandBar"), "the find box lives in the shell and opens with the sidebar's words");
assert.ok(!/Payment|dues|outstanding|monthlyFee/.test(search), "quick search never runs fee or ledger math");

const pulse = read("src/lib/admin/workspace-pulse.ts");
assert.ok(pulse.includes('import "server-only"'), "pulse loader is server-only");
assert.ok(pulse.includes("error: true"), "pulse read failure is carried as an inline error state");
assert.ok(pulse.includes('$group: { _id: "$exam", count: { $sum: 1 } }'), "result counts match examListView's aggregation");

// ── 4. Command bar states & stale-response guard ───────────────────────────────────────────────
const bar = read("src/components/admin/admin-command-bar.tsx");
for (const hook of [
  "e.key.toLowerCase() === \"k\"",
  "ticket === seq.current",
  't("searching")',
  't("searchError")',
  "setRetryTick((n) => n + 1)",
  't("noResults"',
  "/admin/students?new=1&name=",
  "/admin/students/collect?student=${s.id}",
  'role="combobox"',
]) {
  assert.ok(bar.includes(hook), `command bar includes ${hook}`);
}

// ── 5. Single morning toolbar retains the four owner-named verbs plus creation links ────────────────────────────────────
const dops = read("src/components/admin/home/daily-operations.tsx");
const verbsBlock = dops.slice(dops.indexOf("const verbs = ["), dops.indexOf("].filter((verb) => permitted"));
const verbKeys = [...verbsBlock.matchAll(/key:\s*"([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(
  verbKeys,
  ["centerDailyCash", "leads", "routineMaster", "sms", "centerStudents", "centerExams"],
  "single quick-action bar includes creation and the four original verbs",
);

// ── 6. Forms keep every field visible and offer one-tap next steps ────────────────────────────
const studentForm = read("src/components/admin/center-forms.tsx");
const studentBody = studentForm.slice(studentForm.indexOf("function CenterStudentFormBody("));
// A new student shows only what must be filled (the owner's rule for every add box). The OPTIONAL boxes are
// folded, and the fold opens by itself when one of them is refused. Editing shows every field.
assert.equal(studentBody.split("<details").length - 1, 1, "one fold only");
const fold = /\{!item \? \(\s*<details className="csf-full csf-more" open=\{moreBad \|\| undefined\}[^>]*>([\s\S]*?)<\/details>\s*\) : \(/.exec(studentBody)?.[1] || "";
assert.deepEqual([...fold.matchAll(/\{(\w+)\}/g)].map((m) => m[1]), ["loginFields", "otherPhones", "admissionDay", "aboutFields"], "the fold belongs to a new student and holds only these");
const foldedFields = ["loginFields", "otherPhones", "admissionDay", "aboutFields"].map((name) => studentBody.split(`const ${name} = (`)[1].split("\n  );")[0]).join("");
for (const required of ["nameBn", "classGroup", "examShift", "guardianName", "guardianPhone", "startYear", "startMonth", "monthlyFee"])
  assert.ok(!foldedFields.includes(`'${required}'`) && !foldedFields.includes(`"${required}"`), `${required} is never folded away`);
for (const name of ["loginFields", "otherPhones", "admissionDay"])
  assert.ok(studentBody.includes(`{item&&${name}}`), `${name} stays in the open when a student is edited`);
assert.ok(studentForm.includes("classes.length === 1"), "a single running class is preselected");
assert.ok(studentForm.includes("/admin/students/collect?student=${state.studentId}&fee=admission"), "one tap from saved student to first payment");
assert.ok(studentForm.includes("onAddAnother"), "consecutive enrolments keep class, fee and date");

const examForm = read("src/components/admin/exams/center-exam-forms.tsx");
assert.ok(examForm.includes('href={`/admin/center-exams/${state.id}`}'), "one tap from created exam to its marks grid");
assert.ok(examForm.includes("onReset"), "create-another remounts a fresh exam form");
assert.ok(examForm.includes('data-exam-saved') && examForm.includes('data-exam-submit') && examForm.includes('data-scale-preview'), "existing exam-form hooks stay intact");

const home = read("src/app/[locale]/admin/page.tsx");
const staffBranch = home.slice(home.indexOf("if (scope.followUps && !scope.intake)"), home.indexOf("const admin = await requireAdmin();"));
assert.ok(!/AdminCommandBar|OverviewExams|DailyOperations/.test(staffBranch), "a front-desk staff session still sees only the visitor queue");

// The standalone dashboard cards must share the original panel tokens, not copy or omit them.
const dashboardCss = read("src/styles/admin/overview.css");
const panelTokens = dashboardCss.match(/\.ov-heading,\s*\.db-page\s*\{([^}]+)\}/)?.[1] || "";
for (const token of ["--ov-ink", "--ov-muted", "--ov-line", "--ov-surface", "--ov-brand", "--ov-radius", "--ov-shadow"])
  assert.ok(panelTokens.includes(token + ":"), `dashboard shares ${token} with the old cards`);
assert.ok(/\.db-focus \.ov-panel-head,\s*\.mec \.ov-panel-head\s*\{\s*margin:\s*0/.test(dashboardCss), "new cards reuse the prior panel header without double padding");
assert.ok(/grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/.test(dashboardCss), "actions have readable desktop widths");
assert.ok(/\.db-exams > \.oxp,\s*\.db-exams > \.mec\s*\{\s*align-self:\s*start;\s*height:\s*auto/.test(dashboardCss), "exam and monthly cards never stretch each other");
for (const catalog of [bn, en])
  assert.ok(catalog.adminRedesign.workspace.viewAll && !catalog.adminRedesign.workspace.viewAll.includes("adminRedesign"), "exam link has a translated View all label");

console.log(
  "Admin workspace UX: ⅓ pass defaults (10 full-mark cases), active scale & localized title suggestions, " +
    "role-gated ReDoS-safe quick search, non-throwing exam pulse, stale-safe command bar states, " +
    "single 6-action morning toolbar, and one-tap post-save next steps verified.",
);
