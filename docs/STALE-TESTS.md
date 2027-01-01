# Browser tests written for older screens

## Left out of the full run since 2027-01-01

`npm run test:all -- browser` names these files and does not run them; `--old` adds them. Each one signs in and
then looks for a form or a button that was redesigned after it was written. The first eight failed the same way
on the code of 2026-12-30. The last three could not start before (they wrote to a folder of another computer).
None is counted as proof of anything.

| Test | What covers the same work now |
| --- | --- |
| `batch-teachers` | `tests/teachers-page-browser.integration.ts`, `tests/class-workflow-browser.integration.ts` |
| `center-demo-e2e`, `center-m2-browser`, `workbook-import-browser` | `tests/workbook-preview-browser.integration.ts` and the import database tests |
| `center-dues-legacy-browser` | `tests/due-follow-ups-browser.integration.ts`, `tests/classroom-hub-browser.integration.ts` |
| `content-sheets`, `roles-editorial` | `tests/form-box-browser.integration.ts`, `tests/backup-roles-browser.integration.ts`; **saving a blog article with a PDF in the browser has no replacement** |
| `dashboard-modules` | `tests/dashboard-ops-browser.integration.ts` |
| `center-fee-grid` | `tests/student-money-browser.integration.ts`; **the fee grid itself has no browser test** |
| `center-import-e2e` | `tests/workbook-preview-browser.integration.ts`; **the last step, writing the import, is tested without a browser only** |
| `center-students` | `tests/students-reference-browser.integration.ts`, `tests/form-box-browser.integration.ts` |

`dashboard-pages-polish` (compares two versions, needs `BEFORE_ROOT`) and `exam-only-admission-dev` (needs a
development server on port 3001) are tools run by hand, not part of a full run.

---

# 2026-11-12: the three stale browser tests — disposition, reasons and verification

Status after R0 (2026-11-12): **two repaired and kept, one retired with a written reason.**
This file supersedes the former root `STALE-TESTS-REPORT.md`.

| Test | Disposition | Can it run here? |
| --- | --- | --- |
| `tests/center-exams-browser.integration.ts` | **Repaired, kept** — `npm run test:browser:exams` | No — blocked by environment (§4) |
| `tests/workbook-preview-browser.integration.ts` | **Repaired, kept** — `npm run test:browser:workbook-preview` | No — blocked by environment (§4) |
| `tests/retired/center-import-browser.integration.ts.retired` | **Retired** — tests a UI that no longer exists | n/a |
| `tests/retired/center-cash-browser.integration.ts.retired` | **Retired during the R1 audit (2026-11-12)** — a fourth stale test the brief did not list; see §6 | n/a |

All three originally failed for the same environmental reason: `next start` needs a production build
and the earlier sandbox could not complete one. Once they could run, their *real* staleness showed.

---

## 1. `center-exams-browser.integration.ts` — repaired

What was stale:

1. **Date field.** The test did `form.locator('[name=date]').fill('2026-01-02')`. The exam form
   renders the shared `BanglaDate` widget: a *hidden* `date` input fed by three visible selects
   (day / month / year). Filling a hidden input is impossible.
   → Replaced with the three selects (`দিন`, `মাস`, `বছর`).
2. **Bengali spelling variant.** `বিষয় যোগ করুন` was written with the decomposed য় (U+09DF) while
   the component uses U+09AF + U+09BC. Same letter, different code points, so `getByText` never
   matched. → Normalised the test's Bangla to the source's form.
3. **Heading locator.** `getByText('কেন্দ্রের পরীক্ষা ও ফল')` did not resolve because the text sits in
   an `<h1>` inside a flex container. → `locator('h1').filter({hasText})`.
4. **Harness.** Spawned `next start` on an ephemeral Mongo different from the one the page reads.
   → Runs against an external app (`TEST_ORIGIN` / `TEST_MONGO_URI`) and clears the persistent
   login rate-limit row before authenticating.

Substance unchanged at that point: role scoping (`exam_manager` in, `content_editor` out), the write
gate staying closed when `CENTER_EXAM_WRITE_ENABLED` was not `true`, two subjects, mark entry, A+
ranking and publication. **R5 retired the gate**, so the suite no longer asserts a disabled button —
it asserts the flow the owner actually gets (see §R5 below).

**Verified statically on 2026-11-12** (every literal the test touches was located in the source):

| Test expects | Source | Result |
| --- | --- | --- |
| `h1` "কেন্দ্রের পরীক্ষা ও ফল", `form.admin-edit`, `[name=name]`, `[name=classId]` | `center-exams/page.tsx`, `center-exam-forms.tsx:NewCenterExam` | match |
| `getByLabel('দিন'/'মাস'/'বছর')` + hidden `date` | `components/admin/bangla-date.tsx` (`aria-label={bn?'দিন':'Day'}` …, `<input type="hidden" name={name}>`) | match |
| `[name=subject-0]`, `[name=full-0]`, `[name=pass-0]` | template literals `name={`subject-${i}`}` etc. | match |
| "বিষয় যোগ করুন" | same code points as source (U+09AF U+09BC), audited byte-by-byte | match |
| `[name=confirm]`, button "পরীক্ষা তৈরি", disabled unless enabled | `disabled={!enabled||pending||!rid||state.status==='ok'}` | match |
| `.center-exam-markrow`, `getByLabel('নমুনা ছাত্র · SYNTH-EXAM বাংলা')`, "সংরক্ষণ" | `ExamMarkRow` + page passes `name={`${s.name.bn} · ${s.studentId}`}` and `aria-label={`${name} ${s.name}`}` | match |
| "ফল প্রকাশ" form + button, `.admin-heading p` "প্রকাশিত" | `PublishCenterExam`, `center-exams/[id]/page.tsx` | match |
| `content_editor` denied | `requireStaffPermission('exams')`; `getStaffPermission` grants `exams` only to admin/superadmin/`exam_manager` | match |

## 2. `workbook-preview-browser.integration.ts` — repaired

What was stale:

1. **Row count.** Asserted exactly 17 `details.center-preview-row`. The page now renders the preview
   **and** the commit panel, each listing the same 17 students → 34 rows. The 17/17 split is
   intentional, so the assertion now states 34 and says why.
2. **Duplicate names.** `filter({hasText:'Nabila Rahman'})` matched two rows (preview + commit) and
   Playwright strict mode refused to act. → targeted by position (row index 3) after confirming tab
   order.
3. **Test-mode banner.** `getByText(/টেস্ট মোড/)` only renders when `CENTER_DATA_MODE==='test'`, which
   a dev server does not set. → skipped when running externally; still asserted under the real
   test-mode build.
4. **Class 9 suggestion.** Expected `প্রস্তাবিত ক্লাস: ক্লাস ৯ BS`, but the database had only one class
   group. → the test seeds both class groups (ক্লাস ৭, ক্লাস ৯ BS) before the run.
5. **Tab summary.** `getByText('2 ট্যাব · 17 শিক্ষার্থী')` is one `<span>` whose text is split by React
   comment nodes. → `locator('span').filter({hasText:/2 ট্যাব · 17 শিক্ষার্থী/})`.
6. **Harness.** Same `next start` / separate-Mongo problem, plus `process.kill(-app.pid)` with a
   placeholder pid, which killed the test process itself. → both fixed under `TEST_ORIGIN`.

Still asserted: real XLSX auto-preview, 2 tabs / 17 students, raw total ৳226400, class suggestions,
bulk and per-row decisions, `hold` revealing its month + reason fields, draft save→load round-trip,
mismatched-draft rejection, CSV report contents, no page errors, and no horizontal overflow at 360
and 1440 px (screenshots to `screenshots/workbook-preview-wip/`).

**Verified statically on 2026-11-12:** all 16 UI literals it depends on are present in `src/`
(`সব ট্যাব দেখুন`, `কাঁচা মোট`, `প্রস্তাবিত ক্লাস`, `center-preview-row`, `center-bulk`, `লাল সারি`,
`স্থগিত শুরুর মাস (YYYY-MM)`, `সিদ্ধান্তের খসড়া সংরক্ষণ`, `একই ফাইলের খসড়া লোড করুন`,
`একই ওয়ার্কবুকের খসড়া লোড হয়েছে। এটি ইমপোর্ট নয়।`, `প্রস্তাবিত রিপোর্ট CSV ডাউনলোড`, `রসিদ`,
`এই মাসটি বকেয়া দেখাবে`, `টেস্ট মোড`, `input[name=file]`, and the absence of `input[name=sheet]`).
Its data claims also match the fixture-level unit suite that ran green today
(`center-workbook-review.test.ts`: 2 tabs, 17 students, raw ৳226400).

## 3. `center-import-browser.integration.ts` — retired

**Reason: it tests a UI that no longer exists on that route.**

Every assertion drove `CenterImportPreview` (`src/components/admin/center-import-preview.tsx`): its
file input, the manual `sheet` tab field, `select[name=classId]`, the `প্রিভিউ দেখুন` button,
`শিক্ষার্থী জোড়া: 8`, `.center-import-decisions`, the review-draft download/upload and the
`.center-commit` write gate.

Re-verified on 2026-11-12 (not just taken on trust):

- `src/app/[locale]/admin/students/import/page.tsx` renders only `CenterWorkbookReview`,
  `WorkbookHistory` and `CenterImportHistory`.
- `grep -rn "CenterImportPreview" src/ tests/` → **no import anywhere**; the component is orphaned
  code left behind when the single-sheet importer was replaced by the whole-workbook review flow.
- Therefore `input[name=sheet]` and `select[name=classId]` have count 0 on that route, and the test
  cannot pass without being rewritten into a duplicate of §2.

Not a silent retirement — the capabilities it protected are still covered:

| Retired test's claim | Covered by |
| --- | --- |
| Preview a real XLSX, count rows | `workbook-preview-browser` (2 tabs / 17 rows / ৳226400) |
| Per-row decisions incl. reject | `workbook-preview-browser` (bulk + per-row `hold`/`normal`) |
| Draft save → load → mismatch rejection | `workbook-preview-browser` |
| Write gate stays closed until enabled | `workbook-preview-browser` (commit `details` present, import blocked) |
| Role restriction (editor denied) | `center-exams-browser` (+ admin guard in `center-m2-browser`) |
| No DB writes during preview | `center-import-e2e` (counts before/after) |
| Responsive 360/768/1440 | `workbook-preview-browser` (360/1440) |

Kept under `.retired` so `tsc` and the runner ignore it; restore by removing the suffix if the
single-sheet importer ever comes back. **Open decision for the owner:** delete or keep the orphaned
`center-import-preview.tsx` (tracked in `docs/STATUS.md` §6).

## 4. Environment: what blocks these tests in the agent sandbox, and the new fail-fast

Both kept tests need (a) a MongoDB server and (b) a Playwright Chromium. In this sandbox:

- `fastdl.mongodb.org` is refused (`ECONNRESET`) → `mongodb-memory-server` cannot fetch `mongod`.
  No npm package or GitHub repo archive on the allowlist ships a usable modern `mongod`
  (checked: `@mongodb-js/atlas-local-*` is a Docker wrapper, GitHub release assets resolve to the
  blocked `release-assets.githubusercontent.com`).
- `cdn.playwright.dev` is refused → no Chromium. A Chromium obtained from npm additionally needs
  system NSS/NSPR libraries that are not installed and not downloadable here.

So the two tests are **blocked, not broken**. They now call
`tests/helpers/env-preflight.ts` first, which reports exactly what is missing and how to fix it, in
about one second:

```
Error: BLOCKED (environment, not a product bug) — tests/workbook-preview-browser.integration.ts could not start:

   - Playwright Chromium is missing at /home/user/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome.
     Fix: npx playwright install chromium

   - No local mongod binary, and the download host is not reachable from this machine
     (https://fastdl.mongodb.org/ → not reachable (ECONNRESET)). It would need mongod 8.2.6 for linux/x64 …
     Fix with ONE of:
       1. Run on a machine with normal internet access to fastdl.mongodb.org (the usual case).
       2. Reuse an existing mongod: MONGOMS_SYSTEM_BINARY=/path/to/mongod
       3. Attach to an already-running app + database:
          TEST_ORIGIN=http://127.0.0.1:3100 TEST_MONGO_URI='mongodb://127.0.0.1:27017/dictioncoaching?replicaSet=testset'

   No application code ran and no assertion was made.
```

The preflight asserts nothing and changes no behaviour: when the prerequisites exist it returns
immediately and the test runs exactly as before. Mongo URIs are redacted before they reach a log.

## 5. How to run them (owner's machine, normal internet)

```bash
npm ci
npx playwright install chromium          # once
npm test                                 # 31 unit suites, no database needed

# one-command disposable app + database
npm run test-mode                        # then http://localhost:3000/bn/admin

# browser tests, terminal 1: shared database, terminal 2: the app, terminal 3: the test
npm run test:mongo
TEST_ORIGIN=http://127.0.0.1:3100 TEST_MONGO_URI='mongodb://127.0.0.1:27017/dictioncoaching?replicaSet=testset' npm run dev -- -p 3100
TEST_ORIGIN=http://127.0.0.1:3100 TEST_MONGO_URI='mongodb://127.0.0.1:27017/dictioncoaching?replicaSet=testset' npm run test:browser:exams
npm run test:browser:workbook-preview    # starts test-mode itself when TEST_ORIGIN is unset
```

## 6. A fourth stale test found during the R1 audit: `center-cash-browser.integration.ts` — retired

The brief named three stale tests. The R1 delete/archive audit (`docs/R1-AUDIT.md`) surfaced a fourth,
on static evidence — it cannot be run in this sandbox, so the evidence is code inspection, and the
conclusion should be confirmed by a run on the owner's machine.

Why it cannot pass:

1. **Route is now a redirect.** The test opens `/bn/admin/students/<id>/collect`. That page is four
   lines long and only does `redirect('/${locale}/admin/students/collect?student=<id>')`.
2. **Component is orphaned.** It waits for `.center-cash-form` and for the `<details>` labelled
   "লেনদেন বাতিল করুন". Both exist only in `src/components/admin/center-cash-form.tsx`, which no file
   in `src/` imports (verified by a whole-tree orphan sweep — it was the only admin component with no
   importer).
3. **Hidden date input.** It does `form.locator('[name=paidOn]').fill('2026-01-02')`. In the live UI
   `paidOn` is the hidden input of the `BanglaDate` widget — the exact failure mode fixed in §1.

What is still covered: the cash-collection feature is live in
`src/components/admin/money/center-daily-collection.tsx` (rendered by `/admin/students/collect`), and its
server logic is covered by `tests/center-cash-batch.integration.ts` and
`tests/center-daily-cash.integration.ts` (atomic multi-month entry, receipt checks, replay
protection, reasoned void).

**Coverage lost and owed:** no browser test drives the live daily-collection screen. Rewriting it is
small and belongs with the payment screens — scheduled for R1/R2, tracked in `docs/STATUS.md` §3.

## 7. Found by continuous verification on 2026-11-12: the tests used the wrong database

The first GitHub Actions run that could actually start MongoDB and Chromium
(run `43223729105`, 10 PASS / 1 FAIL) failed exactly one requirement, R0.9:

```
locator.waitFor: Timeout 30000ms exceeded.
  - waiting for locator('h1').filter({ hasText: 'কেন্দ্রের পরীক্ষা ও ফল' }) to be visible
```

**Cause — not a UI literal this time.** `src/lib/db.ts` resolves the database name from
`CENTER_DATA_MODE`, so the test-mode app serves `dictioncoaching_test`. The two browser tests and
the screenshot pass all connected with a hard-coded `{dbName:'dictioncoaching'}`. The exams test
therefore created `ce-exam_manager@example.test` in a database the app never reads; NextAuth found
no such user, the app redirected to `/bn/login`, and the heading locator timed out. The workbook
test survived the same bug only because it signs in as the demo admin that test mode seeds into the
*right* database, and its assertions come from an uploaded XLSX rather than from seeded rows.

This is the second half of the harness defect described in §1 item 4 ("spawned `next start` on an
ephemeral Mongo different from the one the page reads"). Pointing the tests at an external
`TEST_ORIGIN` / `TEST_MONGO_URI` fixed *which server*; the *which database* half stayed broken and
was invisible in the agent sandbox, where neither MongoDB nor Chromium can be downloaded at all.

**Fix.**

1. `scripts/test-mode.ts` now publishes the name it is serving: `TEST_MONGO_DB=dictioncoaching_test`
   next to `TEST_ORIGIN` and `TEST_MONGO_URI`.
2. `tests/helpers/env-preflight.ts` gained `testDbName()`: the published name, else the database in
   `TEST_MONGO_URI`'s path, else `CENTER_DATA_MODE`, else `dictioncoaching`. Both browser tests and
   `scripts/verify-screens.ts` use it instead of a literal.
3. `tests/center-data-mode.test.ts` asserts the invariant that broke — including that
   `testDbName()` in test mode equals `databaseName('test')`, and that credentials or a query string
   in the URI do not confuse the parser.
4. The exams test now fails immediately with a reason instead of timing out: if the URL after
   `goto` does not contain `center-exams`, it throws "exam_manager was not let in; landed on … —
   usually means this test and the app are using different databases".

**Also corrected while re-reading the flow.** §1's table says `content_editor` is denied by
`requireStaffPermission('exams')`. It never gets that far: `src/proxy.ts` redirects a
`content_editor` away from any admin path outside `/content` and `/public-sheets` before the page
runs (`exam_manager` is explicitly allowed `/center-exams`). The test's assertion
`!op.url().includes('center-exams')` is correct, but the reason is the middleware, not the guard.

**Lesson recorded for later milestones:** a browser test that seeds its own users must prove it is
seeding the database the app serves. A wrong database name does not look like a configuration
problem — it looks like a broken selector.
