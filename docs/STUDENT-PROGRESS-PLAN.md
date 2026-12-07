# Student Progress — implementation and operator review

**Status:** first release built and browser/DB verified (see implementation notes below). The owner authorized the build and clarified that the 29th was only an example, not a fixed review day. This document records the design and remaining follow-ups; `docs/SPEC.md` remains the project brief.

## Confirmed decisions

1. **Attendance:** monthly per-student **days attended / class days held**, entered in a class roster. No daily attendance register in v1.
2. **Scores:** 1–5 rubrics for the subjective areas, each area visible separately, plus a **transparent overall index** when enough data exists. Do not collapse a child's performance into a single unexplained label.
3. **Workflow:** assigned teachers draft; staff can assist with entry; **admin or exam manager reviews/publishes**. Published reports, not drafts, reach students and guardians. Corrections after publication are attributable and audited.
4. **Baseline & delivery:** the **first published month** is the baseline. Deliver a bilingual A4 guardian-meeting print view and private student/parent portal views. **No admission diagnostic exam or automatic guardian SMS** in v1.

## Why this fits the current system

- `CenterStudent`, `CenterClassGroup`, `CenterExam`, and `CenterExamResult` in `src/models/CenterRecords.ts` are the live centre records. Legacy `Attendance`/`Student` in `src/models/Academic.ts` belong to a different student/batch system; do not join them to progress or create a second marks-entry flow.
- `src/lib/exams/student-results.ts` supplies published-only exam history and the identity rule in `portalResultStudents()` (`self` vs `child`, including a guardian's multiple children). `src/lib/exams/result-trend.ts` excludes exam absences from the plotted marks trend. Reuse these semantics; never convert absence into a zero mark.
- The student profile at `src/app/[locale]/admin/students/[id]/page.tsx` has Profile, Payment history and Results tabs. The student and guardian results routes live at `/dashboard/results` and `/parent/results`, respectively; `/portal` is a landing page, **not** the results screen.
- `getExamScope()` in `src/lib/exams/exam-actor.ts` rechecks the live role and `CenterSettings.disabledRoles`; teacher reach is defined by `CenterClassGroup.teachers`. Extend that security pattern with a progress-specific policy. `requireAdminPage()` only permits admin/superadmin, so it must **not** gate the staff entry screen or exam-manager publish route.
- Existing daily job `/api/admin/jobs/daily` runs at 01:00 Asia/Dhaka; `vercel.json` schedules it at 19:00 UTC. A separate 07:05 local SMS-flush job exists, but **no progress SMS is planned**.

## Report data and entry flow (proposed)

### Monthly record

One `CenterProgressReport` per `{student, year, month}` with a unique index, linked to `CenterStudent` and the **class at review time** (store class name/shift as a snapshot so transfers do not rename history). The period is the **calendar month in Asia/Dhaka**. Record:

- Attendance: `daysHeld`, `daysAttended` and optional `daysLate`; validation `0 ≤ attended ≤ held ≤ calendar days in month`, `late ≤ attended`. `held=0` means *not available*, never 0% attendance. Counts cover the days the student was enrolled in that class, not days before admission/transfer. For a mid-month transfer, show the class(es) and count the eligible days once; choose the primary report class at month-end. No daily attendance rows in v1.
- Exams: references and frozen summary of the month's **published** centre-exam results only (exam date falls in this month); exam count, percentage, grade/position where applicable, and absence status. Use the existing results reader for breakdowns rather than storing another set of marks. If a published exam/result is corrected after this report is published, flag the report for an explicit re-review/revision rather than silently changing an older printed report. No exam this month and missed exam are different states.
- Four teacher observations: **answer writing** (clarity/presentation/time management), **class focus** (attention), **behavior** (participation/respect; a separate `disturbsOthers` concern), and **homework regularity**. Each has an optional 1–5 rubric and a concise evidence/remark field. Optional homework assigned/completed counts, if known, are evidence, not mandatory double-entry. Do not equate a quiet or struggling student with disruptive behavior.
- Short structured summary: strengths, improvement areas, 1–3 next-month targets, support provided by the centre, and optional family-visible teacher note. Internal notes/incident details are stored **separately from family-visible fields**, not merely hidden with CSS.
- Operational fields: a separate editable `draft`, optional `published` payload, `draftDirty`, revision and actor/timestamps; store previous published revision(s) for an audit trail. Drafts can be edited. A correction requires reason + authorized publisher and retains the former published version; an activity-log entry is additional evidence, not the only copy of old values (activity logs are retention-limited). Use conditional revision updates to prevent two staff members overwriting each other.

**Monthly cadence:** **no fixed review date**. An operator chooses the review month and can save drafts any time. A report published during its month is labelled partial with its actual as-of date; a report published after month-end is labelled a full month. Comparisons require both months to be complete and have the same recorded components. There is no new cron, automatic publication, or SMS in this release.

**Class grid:** filter by month and assigned class; show each student's attendance counts, four 1–5 rubric chips, exam status, missing fields, draft/published state, and completion tally. Save per row or in small batches with validation, avoiding a single giant MongoDB update. Offer optional remarks and preserve existing values; no automatic copying of last month's ratings as if newly observed. Teacher can add a dated short observation during the month in a later slice; v1 can start with a monthly note field instead of requiring a full event-log UI.

### Index and comparisons

**Proposed weights, to approve before coding:** attendance **25%**, exam percentage **30%**, homework **15%**, class focus **10%**, behavior **10%**, answer writing **10%**. Normalize each 1–5 rubric as `(rating − 1) / 4 × 100`; attendance is attended/held × 100; exams use the mean percentage of eligible, published, non-absent results (show which exams contributed). Display component values, weights, count/coverage and formula next to the index. These weights are product policy, not yet a confirmed owner choice; no settings UI for weights is in v1.

The index is a **partial index with named missing components** when a month had no exam or an absent exam; calculate from the available weights and display coverage prominently (e.g., "70% of weight observed"). Do **not** treat missing/absent as zero, and do **not** compare two partial indexes unless their included component set and period completeness match. Publication requires nonzero class days, attended days and all four ratings; a draft can remain incomplete. A month without an exam is published with a partial-coverage index instead of invented marks. For exams of different types across months, show an exam-mix caveat beside the percentage trend. No class rank inferred from a single monthly index.

- **Previous month:** compare with the immediately preceding *published* calendar month; if that month is absent, say "No prior month" rather than silently jumping across a gap. Attendance/exam deltas in **percentage points**; rubrics in **levels**; index delta only if both comparable.
- **Since admission:** the **first published report** is the baseline; label its actual month (e.g., "Since first review: March 2027"), never imply scores were recorded on admission day. Show admission date/months enrolled separately. Compare each comparable domain to that baseline and display the last six monthly reports. Transfers preserve their class context; an unrecorded month is a gap, not a decline.
- **First report:** label "Baseline — no previous comparison". Explicitly distinguish *no exam*, *missed exam*, *not recorded*, *not yet published*, and *0 scored on a taken exam*.

## Screens and permissions (proposed)

| Surface | Purpose | Reader / writer |
| --- | --- | --- |
| `/admin/students/progress` | Month/class entry and completion queue, link from Students section | admin/superadmin; staff **draft only** via a new progress-specific guard; exam manager may review/publish. The existing admin layout accepts managed staff, but page-level `requireAdminPage()` would incorrectly deny them. |
| `/teacher/progress` | Same scoped entry UI for assigned classes and own drafts | teacher only for currently assigned `CenterClassGroup.teachers`; every read/write checks live role, disabledRoles, class assignment, and student's membership for the report period. No arbitrary student ID access. |
| `/admin/students/[id]?tab=progress` | Full progress history, evidence, drafts, review/publish and correction | admin/superadmin only; consistent fourth profile tab on all tab variants. An exam manager publishes from the role-safe progress review screen instead, not by widening the whole admin student profile. |
| Guardian meeting print view | Bilingual A4 and mobile-friendly student report, six-month table, index explanation, evidence of classes/exams/support, specific next steps and blank signatures | authorized staff/admin/teacher within their scope; **printed family copy only contains published/family-visible data**. Internal remarks are never included. Meeting log/acknowledgement can be a follow-on feature. |
| `/dashboard/progress`, `/parent/progress` | Student's own report, or guardian's linked children with sibling switcher | read-only, published/family-visible fields only, resolved server-side by `portalResultStudents()`; selected `student` query parameter must be checked against that resolved set on **every** request. |

All actions/reads recheck the live DB user role and `CenterSettings.disabledRoles`; never rely on a hidden button, client-supplied class ID, or a stale session. Teachers can never publish; staff can assist with drafts but not publish; admin/superadmin and exam manager publish. Report preview is unpublished and staff-only. Do not widen existing exam or payment permissions as a shortcut.

**Privacy contract:** portal reads use explicit positive `select()` lists on the student, results and published progress documents. They never select or serialize fees, payment/dues, guardian/student phone numbers, staff-only notes, unpublished remarks, or another student's rows. The parent child-switcher shows only authorized names. Review guardian-facing text for constructive wording, not stigmatizing labels. Redact private notes from the print renderer as well as from portal API responses.

**Navigation/test impact:** the admin Students menu currently has **52 items** enforced in `tests/nav-groups.test.ts` and role-visibility tables. Either link the class progress screen from the existing Students page (no new nav entry) or deliberately add the one menu item with updated nav/fold, translations and test expectations. Do not accidentally change frozen counts. Student/parent progress links belong beside their existing Results links; teacher progress beside Exams.

## Guardian-meeting layout (proposed)

1. Student name/ID, class and roll, admission date, report period and teacher; no financial or contact fields.
2. This month at a glance: attendance numerator/denominator, exam count/results, homework/focus/behavior/writing rubrics with evidence and visible index formula/coverage.
3. **Compared with last month / first review:** simple arrows plus numeric deltas, explanations for missing/partial data, and a six-month trend that doesn't plot absences as zero.
4. "What the centre did": classes held, exams assessed, areas supported and next actions; only claim support that someone recorded.
5. Strengths, improvement areas, student/teacher/guardian action points and next review date, then blank signature/date lines. No invented guardian acknowledgement or automatic sign-off.

All UI messages in EN/BN catalogues (no raw Bangla in TSX), operator digit preferences applied to numbers/dates, print styles compatible with the existing private-route motion/print contract, keyboard/screen-reader-friendly tables and labels.

## Delivery sequence and acceptance checks

1. **Policy/schema/pure functions:** document approved weights and report/visibility fields; build month/attendance/index/baseline/comparison calculations. Test leap February clamping, transfers, partial month, missing/no exam/absent, first month and nonconsecutive months.
2. **Authorized entry/review:** class roster drafts, server-side teacher class scope, staff assist, admin/exam-manager publish, optimistic revision conflict handling and retained correction history. Tests for disabled roles, reassigned teachers, removed student, class transfer and concurrent edits.
3. **Owner/guardian report:** full admin profile tab, role-safe review screen and family-safe print document; snapshot matching published exam/results, partial coverage and next actions. Test no draft/internal note on print.
4. **Private portal:** student/parent progress and landing links, published-only read, sibling switcher; integration tests serialize every portal payload and reject fees, dues, payments, phones, internal remarks, draft records and other students' identities.
5. **Operational polish:** class completion counts; later, consider configurable reminders and an overdue queue (not auto-publish), plus optional early-warning rules after a month of real use. Run core unit/i18n/type/build, private-motion and nav tests, plus DB/browser integration in an environment where MongoDB and Chromium are available.

## Possible next additions — not in v1

- Daily attendance register feeding the same monthly totals (avoid duplicate manual + automatic attendance).
- Weak-topic tags linked to existing lecture sheets/practice tests and explicit follow-up outcomes.
- Goal follow-through across months; guardian meeting log/acknowledgement and opted-in, quiet-hours-aware monthly SMS summary.
- Proactive concern queue for repeated absence, dropping exam scores and homework misses, with evidence/ownership and safeguards against false alerts.
- Optional admission diagnostic baseline; if introduced, keep it visibly distinct from the first published monthly baseline and change the comparison rule only after owner approval.

## Remaining review points

- Approve or adjust the **proposed index weights** and whether the rubric's 1–5 labels should be named in Bangla and English (recommended: yes, with behavior described constructively).
- Review whether to add an optional configurable reminder day after the manual workflow has been used in practice. The 29th is not a requirement.
- Confirm whether exam manager may publish progress (selected option included them) and whether a teacher may print a published report for their currently assigned class.
- Confirm whether dated anytime observations are essential to the first release; otherwise start with monthly notes and add the event log after the core report is usable.

## Implementation notes (first release)

- `src/lib/progress/rules.ts` holds the 25/30/15/10/10/10 weights and scoring/comparison rules; change this one policy module and its EN/BN explanatory copy if the centre chooses other weights. Missing/absent exams never count as zero, and partial months do not claim a full-month delta.
- `src/models/CenterProgress.ts` keeps one unique student/month document: an editable `draft`, a separate `published` snapshot, and retained previous published snapshots in `history`. `draftDirty` signals unpublished changes. The portal read projects only month and published snapshot, then strips actor IDs; it never selects a draft or revision history.
- `src/actions/center-progress.ts` validates class membership, active class, review month, optimistic revision and role on every form submission. Teachers are limited to classes currently assigned to them; staff can draft; admin/superadmin and exam manager can publish. Corrections require a reason. Current-class membership means a transferred student's earlier month is readable but cannot be edited through the current-class grid; historical correction support is a follow-up.
- `/admin/students/progress` is linked from Students, the staff overview and the exam-manager landing page without changing the frozen 52-item admin menu. `/teacher/progress` is linked from the teacher portal. Admin student profile adds a Progress tab and a separate family-safe printable view; student and guardian portals add `/dashboard/progress` and `/parent/progress`.
- Published exam evidence is copied from existing published centre exam results at publish time. The initial version does not automatically alert an admin if the underlying exam is later changed; use an explicit report correction with a reason to refresh the published evidence. Full backups include the new progress collection; removal-window purge erases non-financial progress observations alongside the student while retaining financial records. No daily attendance, dated incident log, goal follow-through, guardian acknowledgement, SMS or scheduled reminder was added.
- Checklists: `tests/student-progress.test.ts` covers pure scoring and static privacy/role guards; `test:i18n`, `test:unit:core`, `typecheck` and `build` pass. `npm run test:progress:browser` runs on the branch’s GitHub Actions runner with a disposable MongoDB replica set and Chromium; [run 47819922516](https://github.com/NurTheDev/diction/actions/runs/47819922516) passed role scope, real draft/publish/correction, portal privacy, print and revocation checks. For local use, build first and install the test binaries; never point the suite at a production URI.

## Operator walkthrough

1. **Admin:** Students → **Monthly reviews** (`/admin/students/progress`). **Staff:** open Monthly reviews from the staff Overview. **Exam manager:** open it from the exam-manager landing page. **Teacher:** Teacher portal → Monthly reviews (`/teacher/progress`). Choose a class and a month; no review day is configured.
2. Enter class days held and attended, then the four 1–5 ratings. Add concise evidence for answer-writing and class focus, strengths, improvement areas, targets, centre support and a family note. **Every note entered on this form is family-visible after publication.** Save each student's draft; the form shows when a published report has newer draft changes.
3. Admin or exam manager checks the draft and publishes it. The screen takes the **saved** draft, not unsaved form edits. A later correction needs a reason; the earlier published copy remains in the report's revision history. Publishing during the selected month marks it partial through the local Dhaka date.
4. Admin opens the student's **Progress** tab for the longitudinal view, or **Guardian meeting copy** for the family-safe A4 print view. Students see their own published reports at `/dashboard/progress`; guardians see authorized children at `/parent/progress`. Nothing draft or payment-related appears in either family route.
5. **Edit the scoring policy** in `src/lib/progress/rules.ts` (`WEIGHTS`) and its explanatory sentence in both `src/messages/en.json` and `src/messages/bn.json`, then rerun `npx tsx tests/student-progress.test.ts` plus the i18n, core and build checks. Already-published snapshots retain their original calculated index **and weights**, so historical explanations stay accurate; new publications use the new policy and indexes with different weights are not compared. Confirm any policy change with the centre before applying it.
