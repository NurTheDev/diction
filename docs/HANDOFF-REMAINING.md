# Handoff: remaining roadmap work (12 items + 1 blocked)

Written 2026-12-16 for the next coding agent. **Baseline:** git tag `roadmap-handoff-2026-12-16`
(commit `87cd189f`, branch `claude-improvement`). Everything after that tag is the new agent's work and
will be reviewed against this file.

---

## Paste this to the agent

> You are continuing the 52-item improvement roadmap of the Diction Coaching Center app (Next.js 16,
> React 19, Mongoose 8, next-intl 4 bn+en, Auth.js v5, Tailwind 4, Zod 4). Branch `claude-improvement`.
> 37 of 52 items are done. Your job: the items in `docs/HANDOFF-REMAINING.md`, one at a time, in the
> order given there.
>
> Before writing any code, read these in order: `AGENTS.md`, `docs/IMPROVEMENTS.md` (especially the
> "Owner's decisions" section), this file, `docs/LIST-PATTERN.md`, `docs/VERIFY.md`. Next 16 differs from
> older versions: read `node_modules/next/dist/docs/` before using an API you are unsure of.
> `src/proxy.ts` replaces `middleware.ts`.
>
> For **each** item:
> 1. Build the smallest complete version that meets the acceptance list in this file.
> 2. Add or extend tests. Unit tests are plain `tsx` scripts chained in `test:unit:core` in
>    `package.json`. DB tests are `*.integration.ts` using MongoMemoryReplSet (copy
>    `tests/receipt-verify.integration.ts`).
> 3. Run `npm run typecheck`, `npm test`, `npm run test:i18n`, `npm run test:css`, the area scripts
>    listed in `AGENTS.md`, and `npm run build`. All must pass. Never loosen or delete a test to pass.
> 4. Update `docs/IMPROVEMENTS.md`: set the row to `done` with a one-line note, and add a log line at the
>    top of "Log". Add a section to `docs/FEATURES.md` describing the behaviour.
> 5. Make one commit per item: `feat: <short message> (#N)`.
> 6. Report to the owner in plain words: what was built, how to use it, what was not checked.
>
> If an item needs a decision only the owner can make (marked **ASK** below), stop and ask before coding it.

---

## Rules that bind every item (from the owner and `AGENTS.md`)

- **No spending.** No paid APIs or tiers.
  - The only approved new package is `web-push` (already installed). Ask before adding any other dependency.
  - `qrcode`, `otplib` and `@vercel/analytics` were refused.
- **SMS costs real money.**
  - Never send SMS from dev or tests.
  - Every new automatic message must be opt-in, off by default, and go through
    `src/lib/center/sms-provider.ts`.
  - Prefer free web push (`src/lib/push/`).
- **Both languages, always.** Every visible string goes in `src/messages/bn.json` and `en.json`.
  - Add keys by editing the text in place. Don't `json.dump` the files: it reformats them.
  - No Bangla characters in `src/` code (the i18n test fails). Write digit ranges as `০-৯`.
  - English messages must use "Tk", not "৳".
- **No hard deletes.** Deletable records use the recycle bin (`src/lib/admin/recycle*.ts`, `addRecycleFields`). Register every new model:
  - deletable models in the recycle registry;
  - append-only or financial models in section 2 of `tests/recycle-coverage` ("never hidden").
  - Money is voided, never binned.
- **Money is sacred.** Any change to fees, payments, dues or reports needs tests. Never change a calculation silently.
- **Guards.**
  - Every admin page or action uses `src/lib/admin/guard.ts`: `requireAdmin`, `requireArchiver`, `requireFeaturePage`, and so on.
  - Every portal page uses `src/lib/portal-guard.ts` (`getPortalUser(role)`).
  - Admin nav: `src/components/admin/nav-items.ts`. Never change a key's `permitted()` answer.
  - A `SECTION_TABS` tab's roles must match its page guard.
- **Where code goes.**
  - Pages stay thin.
  - Writes go in `src/actions/`, validation in `src/schemas/` (Zod), logic and reads in `src/lib/<domain>/`, models in `src/models/`, UI in `src/components/<domain>/`.
- **CSS.** Rules go in their domain partial under `src/styles/`, never into `globals.css`. A new partial must be imported in `globals.css` (`npm run test:css` checks).
- **Other hard rules.**
  - Sanitize user HTML with `src/lib/sanitize.ts`.
  - Respect the server/client boundary (`tests/rsc-boundary.test.ts`).
  - Fonts are self-hosted.
  - Don't touch `.env*`, `public/pdfjs/` or `tests/retired/`.
- **Never run seed or any script against production data.** `atlas:check` reads `.env.local`. For browser checks:
  - Use test mode: `TEST_MODE_PORT=3130 npm run test-mode`.
  - Demo logins: `demo-admin@example.test`, `demo-super@example.test`, `demo-staff@example.test`; password `DemoOnly-2026!`.
  - Stop test mode by PID (`ps -eo pid,args | grep -E "[s]cripts/test-mode.ts|[n]ext start"`), never with `pkill -f`.
  - The owner's dev server on port 3000 must not be touched.
- **Don't commit** the untracked `screenshots/g1/*.png`.

---

## The items, in recommended order

### 1. #44 · Merge legacy `Student`/`Batch` into `CenterStudent` (do this before #49)

**Why.** The student/parent portal still reads the old system, `src/models/Academic.ts` (`Student`, `Batch`, `Attendance`), via `src/lib/academic-read.ts` (`learnerView`). The office works in `CenterStudent`, `CenterClassGroup` and `CenterAttendance` (`src/models/CenterRecords.ts`, `src/models/CenterAttendance.ts`). Exam results already use the centre system (`src/lib/exams/student-results.ts`, which resolves the portal user → `CenterStudent`).

**Goal.** The portal shows centre data (class, schedule and attendance from `CenterAttendance`) for portal users linked to a `CenterStudent`. The legacy path stays as a fallback for accounts that are not linked yet.

**Acceptance:**
- Reuse the portal-user → `CenterStudent` resolution that `student-results.ts` uses. Don't write a second identity rule.
- Portal attendance comes from `CenterAttendance` (marks are `present`/`absent`/`late`).
- Nothing legacy is deleted. Any data copy is a reviewed, idempotent script with a dry run.
- **ASK** the owner before any script touches real data. `/admin/students/legacy-review` already exists: read it first.
- Tests: an integration test showing that a linked student sees centre attendance and an unlinked student sees the legacy data.

### 2. #49 · Attendance streaks and badges (after #44)

**Goal.** On the student portal, show the current present-streak and simple badges (for example 5, 10 and 20 classes in a row; full month present).

**Acceptance:**
- A pure function in `src/lib/attendance/`, next to `dropout.ts`, which already counts absence runs. Late counts as present.
- Badges are computed, not stored.
- No SMS. An optional push to the student is allowed only if it is opt-in.
- Unit test for the streak rules.

### 3. #13 · Homework

**Goal.**
- Teachers post homework for their class: title, details, due date, optional attachment link.
- Students and parents see it in the portal.
- Teachers can mark who submitted.

**Acceptance:**
- New model with `addRecycleFields`, registered in the recycle bin.
- Teacher scope is the same as exams: `getExamScope()`. Teachers see only their own classes.
- Teacher UI under `/teacher/homework`, with a shortcut in `src/components/portal/home-shortcuts.tsx`. Student view under `/dashboard`.
- Details text is plain or sanitized. Never render raw HTML.
- Optional free push to students of that class when homework is posted, opt-in. No SMS.
- The list screen follows `docs/LIST-PATTERN.md`.
- Tests: scope (a teacher can't post to another class), plus a DB test.

### 4. #21 · Parent–teacher meeting booking

**Goal.** Parents pick a free slot offered by the office or a teacher. The office sees the bookings.

**Reuse first.** Trial-class slots already exist: `src/app/[locale]/admin/slots`, `/admin/bookings` and the `Lead*` models. Check whether the slot/booking code can be reused with a `kind` field before writing a new model.

**Acceptance:**
- Parent portal page with the slot list and a "book" action (one booking per slot, safe under double-click).
- Admin list of bookings with cancel. Cancel uses the recycle bin, not a delete.
- No automatic SMS. Push is allowed if opt-in.
- Tests: an integration test showing two parents racing for one slot gives exactly one booking.

### 5. #24 · Referral rewards

**Goal.** Record who referred a new visitor or student, and show the office a list of referrers with how many referrals became admissions.

**Starting points.** `Lead.source` already has `referral` (`src/lib/leads/vocab.ts`). The lead writer is `createQuickLead` in `src/lib/leads/leads.ts`.

**Acceptance:**
- An optional `referredBy` field on the lead: the student ID or the referrer's phone, validated.
- A report page for admins: referrer, referrals, converted.
- **ASK** the owner what the reward is (a fee discount touches money: see #10). Until then, show the counts only and change no money.

### 6. #25 · Free online admission test → visitor record

**Goal.** A public page where a prospective student takes a short test. The result plus name and phone become a visitor record (lead) with source `other` or a new `admission_test` source.

**Reuse.** Practice tests (`src/app/api/admin/practice-tests`, `public-sheets`, the practice runner styles in `src/styles/public/login-practice-runner.css`), and `createQuickLead` for the lead. Name **and** phone are required: that is the owner's rule.

**Acceptance:**
- The public route is rate-limited (`checkRateLimit` in `src/lib/rate-limit.ts`) and validated with Zod.
- The answer key is never sent to the browser before submit.
- The lead note records the score.
- Tests: validation and rate-limit unit tests, plus a DB test that a submission creates exactly one lead (a duplicate phone adds a note instead, like `src/actions/lead-check-in.ts`).

### 7. #27 · Class/season landing pages

**Goal.** SEO landing pages such as "SSC 2027 batch" or "Class 8 admission", built from existing course and class data. The owner can turn them on and off.

**Reuse.** `Course` (now has `seats` and `classGroup`), `src/lib/content/seats.ts`, `src/components/public/json-ld.tsx` and the public page styles.

**Acceptance:**
- Server-rendered pages with metadata and JSON-LD, a link to the trial booking, and seats left.
- Pages appear in the sitemap.
- Content editing goes through existing content tools or a small admin form, with sanitized HTML.
- Tests: metadata and sitemap entries.

### 8. #34 · Alumni wall

**Goal.** A public page of past students: photo, name, batch year, and "now at" (university or job). The office adds and edits entries.

**Reuse.** The achievements feature (`src/styles/achievements/`, `src/app/[locale]/admin/achievements`) is very close. Consider adding an alumni kind to it rather than a new system.

**Acceptance:**
- Images via Cloudinary as achievements already do.
- Recycle bin for deletes.
- A publish toggle.
- Only students who consent: add a "consent recorded" checkbox that is required to publish.

### 9. #52 · Parent's corner video library

**Goal.** A parent-portal page of short videos for parents (study habits, exam tips), curated by the office.

**Reuse.** `src/app/api/channel-videos` already exists, and so does the public video content. Store YouTube links or IDs only; no video upload (it would cost money).

**Acceptance:**
- An admin list to add, order and hide videos, following `docs/LIST-PATTERN.md`.
- The parent page embeds YouTube with `youtube-nocookie.com`.
- CSP: check `frame-src` in `next.config.ts` and extend it minimally if needed.
- Recycle bin for deletes.

### 10. #48 · Teacher voice notes to parents

**Goal.** A teacher records a short voice note (at most 60 seconds) about a student. The parent hears it in the portal.

**Constraints.** It must stay free. Use Cloudinary (already used; check that the free quota is acceptable and **ASK** the owner). Record in the browser with `MediaRecorder`. The `Permissions-Policy` in `next.config.ts` currently sets `microphone=()`: it must become `microphone=(self)`.

**Acceptance:**
- Teacher scope as in exams: their own students only.
- Size and length limits are enforced on the server.
- The parent sees only notes for their own child.
- Free push to the parent when a note is posted (opt-in).
- Recycle bin for deletes.

### 11. #47 · AI helpers (Gemini free tier, off by default)

**Owner's rule.** Only the existing Gemini key's free tier, **off by default**, with a daily cap. See `src/lib/ai.ts` and `src/app/api/admin/ai-test`, and the AI settings under `/admin/ai` (superadmin only).

**Ideas, smallest first:**
1. Draft an SMS or notice text for staff to edit, never sent automatically.
2. Summarise a visitor's notes.
3. Suggest an exam question explanation.

**Acceptance:**
- A global on/off switch, default off.
- A daily request cap stored in MongoDB.
- Every output is a draft a human must edit or approve.
- No student personal data is sent beyond what the task needs: no phone numbers.
- Tests: cap and off-switch unit tests, with no real API calls in tests.

### 12. #10 · Rules-based discounts (sibling, merit, staff): **ASK first**

This changes fee calculations. Don't start until the owner answers:
- Which discounts exist?
- Percent or fixed amount?
- Do they stack?
- From which month do they apply?
- Who may grant them?

Then:
- Implement in the fee engine with full tests (`npm run test:s1:money`, `test:s1:db`, `test:report:math`).
- Show the discount on receipts and in reports.
- Never change past payments.

### Blocked · #43 · Sentry DSN + UptimeRobot

Waiting for the owner to decide (both have free tiers). `/api/health` already exists for an uptime monitor. Don't add the Sentry package without approval.

---

## Follow-ups noticed during earlier work (not roadmap rows)

- A super-admin screen to reset another user's two-step login.
- Course JSON-LD on course pages.
- A month-end due snapshot.
- The in-app backup export (`/admin/backup`) misses newer collections: leads, attendance, admissions, expenses, cash counts, page views.
- Owner action: add GitHub secrets `BACKUP_MONGODB_URI` and `BACKUP_PASSPHRASE` for the weekly off-site backup.
- Items built without a browser check, which need one in test mode:
  - #12 ID card and #14 certificate (the test DB had no students);
  - #15 daily revision, #16 teacher results, #17 dropout warning;
  - #23 self check-in, #31 visits report, #33 share button;
  - #38 keyboard shortcuts, #50 exam clash banner.

---

## How the work will be reviewed

The reviewer will run `git log roadmap-handoff-2026-12-16..HEAD` and `git diff roadmap-handoff-2026-12-16..HEAD`, then check each commit against this file:

- **Acceptance:** each item's acceptance list is met.
- **Owner's rules:** both languages, no hard deletes, no SMS, no new packages, guards present.
- **Tests:** tests were added and not loosened. The full suite, area tests and build pass.
- **Docs:** `IMPROVEMENTS.md` and `FEATURES.md` are updated.
- **Browser:** pages are checked in test mode at desktop and phone widths.
