# Improvements roadmap (52 items)

Owner's list from 2026-12-16. Work goes in phases on branch `claude-improvement`, one commit per item or
small group, each tested. **Any agent picking this up: read this file first, then `AGENTS.md`.**

**Handoff (2026-12-16):** baseline tag `roadmap-handoff-2026-12-16`; the remaining work was finished on this branch (the handoff note is in git history).

## Owner's decisions (2026-12-16) — do not re-ask

- **No spending.** Nothing may add a running cost. No paid APIs, no paid tiers.
- **New packages:** only `web-push` is approved. `otplib`, `qrcode`, `@vercel/analytics` were NOT approved.
  - Two-step login: build TOTP with Node `crypto` (HMAC-SHA1 + base32), no package.
  - QR codes: not available. Use a short verification code + URL instead (receipts, ID cards).
  - Analytics: a tiny self-hosted page-view counter in MongoDB, no third party.
- **Online payment (bKash/Nagad/SSLCommerz):** skipped until the owner has a merchant account.
- **WhatsApp Business:** skipped (costs per message).
- **AI helpers:** allowed only on the existing Gemini key's free tier, OFF by default, with a daily cap.
- **SMS costs money:** every new automatic message must be opt-in, off by default, and prefer free push.

## Status legend

`done` (committed + tested) · `doing` · `todo` · `skipped` (owner decision) · `blocked` (needs owner)

## Phase list

| # | Item | Status | Notes |
|---|------|--------|-------|
| 6 | Commit current work | done | Owner committed `663d1371`. |
| 5 | Student-removed toast vanishes after ~50ms | done | Root cause: profile 404'd for a removed student. | `tests/students-reference-browser.integration.ts:680`; fails on clean HEAD too. Host: `recycle-toast-host.tsx`. |
| 45 | Refresh the feature table in `docs/STATUS.md` | done | Dated current-state note above the R0 table (history kept). |
| 46 | Flaky `npm run test:lead:db` unique-index check | done | Failed once, passed on rerun (`tests/lead-model.integration.ts:114`). Likely index not built yet: await `Lead.init()`. |
| 30 | Public speed: cache blog/achievements/lecture-sheets/practice-tests; next/image | done | Achievements stay live (consent). Remaining raw `<img>` are admin-only or must stay (achievement image render). | These pages are `force-dynamic`; home already uses `revalidate=3600`. 8 files use raw `<img>`. |
| 28 | JSON-LD structured data | done | Home: EducationalOrganization + FAQPage; blog: Article. Course pages not yet. | EducationalOrganization on home, Course, FAQPage, BreadcrumbList. |
| 29 | hreflang alternates on all public pages | done | Already sent: next-intl `alternateLinks` (default on) adds a `Link` hreflang header to every page. No change needed. | Only blog/achievements set `alternates`. |
| 3 | Admission → student in one click | done | Same transaction as the student; double-claim refused. | No link today; add "Enroll as student" on `/admin/admissions/[id]` prefilling `/admin/students?enroll=1`. |
| 2 | Daily attendance for CenterStudent classes | done | `/admin/students/attendance`, `/teacher/attendance`; feeds Student Progress. Parent absence alerts by push (#1). |
| 1 | Free web push (installed app) | done | Free web push (`web-push`); parent absence alert is the first sender. Needs VAPID keys (DEPLOYMENT §8c). |
| 18 | Parent/student portals installable | done | `public/{parent,student,teacher}.webmanifest` + install banner on each portal. |
| 19 | Weekly per-child summary by push | done | Fridays 07:05 in the `sms-flush` job; once per ISO week (`PushLedger`). |
| 9 | Dues reminder ladder: push → SMS (opt-in) → staff call task | done | free push the day after the due day; SMS and call list were already there |
| 51 | Birthday wishes by push | done | Optional `dob` on students (from admissions too); 07:05 push, once a year. |
| 20 | Notice read receipts | done | Opening the notices page marks them seen; admin list shows "Seen by N of M". |
| 39 | Two-step login (TOTP) for admins | done | Office roles; `/account/security`; RFC 6238 on Node crypto; backup codes. Follow-up: super-admin reset screen. |
| 40 | Login alerts + sign out other devices | done | `/account/security`: last 10 sign-ins, sign out everywhere; push on a new device. |
| 41 | Unusual-activity alerts (big void, after-hours delete, big SMS) | done | push to other super admins; thresholds in `src/lib/admin/watch-rules.ts` |
| 42 | Backups go off-site + restore drill doc | done (owner: add 2 GitHub secrets) | weekly encrypted GitHub Actions copy, restore-tested each run; `docs/RESTORE-DRILL.md` |
| 43 | Sentry DSN + UptimeRobot | owner | The code is ready. The owner adds a free monitor on `/api/health`, and if wanted the Sentry DSN; `@sentry/nextjs` is installed and stays off without it (both in `docs/DEPLOYMENT.md`). |
| 7 | Expenses + teacher salaries → profit report | done | `/admin/reports/profit`; expenses voided never deleted; income = monthly report total |
| 8 | Receipt verification (code + URL, no QR) | done | code printed on the receipt; public `/verify` page |
| 10 | Rules-based discounts (sibling/merit/staff) | done | Sibling discount SUGGESTION on the collect screen; admin sets % (default 0 = off, max 50); never auto-applied; `test:discount:db`. Merit/staff rules need owner decisions. |
| 11 | End-of-day cash check | done | on the daily report; mismatch pushes the super admins |
| 12 | Printable student ID cards (code, no QR) | done | "ID card" button on the student profile → `/admin/students/[id]/id-card`, card size 85.6×54 mm, student ID printed large for the record search |
| 13 | Homework | done | Teacher posts homework to own classes (`/teacher/homework`), ticks who handed in; students `/dashboard/homework` and parents `/parent/homework` see their class's work; removal → recycle bin |
| 14 | Course completion certificates (print view) | done | "Certificate" button on the student profile → `/admin/students/[id]/certificate`, A4 landscape, current class + session, today's date, signature line; nothing stored |
| 15 | Daily revision from practice mistakes | done | Mistakes notebook (`/dashboard/model-tests/mistakes`) opens with "Today's revision": 5 of the student's past mistakes, same set all Dhaka day, new set tomorrow, answer hidden until tapped |
| 16 | Teacher results view | done | `/teacher/results`: latest 10 published exams of the teacher's classes, average %, pass rate, change vs previous |
| 17 | Dropout early warning | done | Students → More → "Absent students" (`/admin/students/at-risk`): active students absent at their last 3+ roll calls in 30 days, with a tap-to-call guardian number |
| 21 | Parent–teacher meeting booking | done | `/teacher/meetings` + `/parent/meetings`; atomic booking; `test:meetings:db` |
| 22 | WhatsApp Business | skipped | Costs money. |
| 4 | Online fee payment | skipped | Until merchant account. |
| 23 | Front-desk self check-in page for visitors | removed 2027-01-01 (duplicate of New visitor) | `/admin/leads/check-in` desk tablet form → walk-in visitor; repeat number adds a note (commit 24ce4921) |
| 24 | Referral rewards | done | `referredBy` on visitors (phone or student ID), `/admin/leads/referrals` counts; no money (reward waits for #10) |
| 25 | Free online admission test → lead | done | Public practice test result offers "have a teacher call me" → visitor (source other, score note); `test:practice-lead:db` |
| 26 | Live seats left per batch on the site | done | course form: seats + linked class; card shows seats left / full |
| 27 | Class/season landing pages | done | `/courses/class-N` from published courses; JSON-LD, canonical, sitemap; on/off = publish |
| 31 | Self-hosted page-view counter | done | `/api/pv` beacon (no cookies, bots skipped, 90-day TTL) → `/admin/reports/visits` (commit 93c65aff) |
| 32 | Google Business Profile link + reviews | done | Site settings → Social → Google reviews link; footer "Review us on Google" |
| 33 | Shareable result cards | done | Share button on the report card: Web Share or copy link, no image upload (commit 87cd189f) |
| 34 | Alumni wall | done | `/alumni` public wall + `/admin/alumni` (admin only); consent required to publish; recycle bin; `test:alumni:db` |
| 35 | Search records from the sidebar (students, visitors, receipts) | done | Overview quick search now also finds visitors (name, lead ID, phone) and receipts (exact number, admins only). Typing 2+ letters in the sidebar menu search shows a "Find in records" link (admin roles) that opens it |
| 36 | Dark mode | done | Moon/sun switch in the public top bar (covers portals) and admin header; saved per device; root invert filter with photos re-inverted; prints on white |
| 37 | Owner's money-today card | done | overview card: today, month income/expenses/profit, drawer counts |
| 38 | Front-desk keyboard shortcuts | done | `g` + letter jumps (o overview, c collect fee, s students, v visitors, a admissions, d dues, r daily report, t tasks), only to screens the role's sidebar shows; `?` lists them |
| 44 | Merge legacy `Student/Batch` into `CenterStudent` | done | Portal reads centre class, localized schedule and `CenterAttendance` marks for linked accounts through `portalResultStudents`; legacy `Student/Batch/Attendance` stays as fallback when no linked centre student resolves. No data-copy script; nothing legacy deleted. |
| 47 | AI helpers (Gemini free tier, off by default) | done | "Draft with AI" on Portal notices (notice/SMS draft only); `AI_HELPERS_ENABLED` off by default; daily cap in MongoDB; `test:ai-helpers:db` |
| 48 | Teacher voice notes to parents | done | `/teacher/voice-notes` record ≤60 s → Cloudinary; `/parent/voice-notes`; push opt-in; `microphone=(self)`; `test:voice-notes:db` |
| 49 | Attendance streaks and badges | done | Student portal learner card shows current present-streak and computed 5/10/20 in-a-row + full-month badges from centre/legacy attendance; late counts as present; nothing stored, no SMS/push. Pure `attendanceStreak` in `src/lib/attendance/streaks.ts`. |
| 50 | Timetable clash checker | done | class routine already warned (R9); exam routine now warns: same day, holiday, weekly day off |
| 52 | Parent's corner video library | done | `/admin/parent-videos` (YouTube links, order, hide) → `/parent/videos` (youtube-nocookie); recycle bin |

## Log

Newest first. One line per commit: date, item numbers, commit, tests run.

- 2026-12-16 · #10 · discounts: an admin sets a sibling discount % (0 = off, the default); at fee collection the screen suggests it when another current student shares the guardian number, and the operator clicks to use it. No payment, total or report formula changed.
- 2026-12-16 · #47 · AI helpers: admins can draft a notice or SMS with the existing Gemini settings; off unless AI_HELPERS_ENABLED=true; daily cap (default 30) counted in MongoDB; phones and e-mails stripped; draft only, never saved or sent.
- 2026-12-16 · #48 · teacher voice notes: a teacher records up to 60 s about one of their own students; the server checks type, size and Cloudinary's measured length; only that student's parents hear it; free opt-in push; removal → recycle bin, purge destroys the audio.
- 2026-12-16 · #52 · parent's corner: office pastes YouTube links (id only kept), orders and hides them; parents watch at `/parent/videos` in YouTube's privacy mode; delete → recycle bin. Menu: Communication ▸ Parent videos.
- 2026-12-16 · #34 · alumni wall: admins add former students (photo via the media uploader, batch year, now at, quote); publishing needs recorded consent; public `/alumni`; delete → recycle bin; menu Website ▸ Alumni wall (admin only).
- 2026-12-16 · #27 · class landing pages: `/courses/class-4` … `/courses/class-12` list that class's published courses with seats left, a trial-class button, Course JSON-LD and canonical metadata; in the sitemap while a published course exists.
- 2026-12-16 · #25 · admission test → visitor: after a public practice test the taker can leave name + phone; the server re-scores from its key and creates one visitor (or adds a note to the existing one). Rate-limited, origin-checked.
- 2026-12-16 · #24 · referrals: visitors carry an optional referrer (phone or student ID, normalised); quick-add and desk check-in ask for it; `/admin/leads/referrals` counts referrals and admissions per referrer. No fee change.
- 2026-12-16 · #21 · parent–teacher meetings: teachers open times, parents of that class book one per slot (atomic), cancel reopens, removal via recycle bin.
- 2026-12-16 · #13 · homework for teachers, students and parents · `npm test`, test:homework:db (new), recycle coverage, css, i18n.
- 2026-12-16 · #49 · attendance streaks and 5/10/20 + full-month badges on the learner card, pure rules in `src/lib/attendance/streaks.ts` · `npm test` (new attendance-streak test), test:attendance (+db), test:portal:merge (+db), test:portal:home, i18n, css, typecheck, build. Not browser-checked.
- 2026-12-16 · #44 · portal learner view reads centre class/schedule/attendance via `portalResultStudents` with legacy fallback · `npm test` (new portal-merge test), test:portal:merge:db (new DB integration), attendance (+db), student:account (+db), s2:core, o1:classes, i18n, css, typecheck, build. Not browser-checked.
- 2026-12-16 · #33 · share button on the report card · `npm test` (new share-result test), test:exams, css, i18n, build. Not browser-checked.
- 2026-12-16 · #15 · daily revision set in the mistakes notebook · `npm test` (new daily-revision test), css, i18n, build. Not browser-checked.
- 2026-12-16 · #17 · dropout early warning from the daily roll · `npm test` (new dropout test), s2 core, css, i18n, build. Not browser-checked.
- 2026-12-16 · #23 · front-desk self check-in · `npm test` (new lead-check-in test), test:leads, css, i18n, build. Not browser-checked.
- 2026-12-16 · #31 · self-hosted page-view counter + admin visits report · `npm test` (new page-views test), ux-g:ia, recycle coverage, report math, css, i18n, build. Not browser-checked.
- 2026-12-16 · #14 · printable completion certificate · `npm test` (student-id-card test extended), css, i18n, build. Not browser-checked (test DB has no students).
- 2026-12-16 · #12 · printable student ID card · `npm test` (new student-id-card test), s1 money, css, i18n, build; test-mode check of the not-found path only (test DB has no students).
- 2026-12-16 · #38 · front-desk keyboard shortcuts · `npm test` (new admin-shortcuts test), ux-g:ia, workspace, css, i18n, build.
- 2026-12-16 · #36 · dark mode switch · `npm test` (new theme-dark test), css, i18n, rsc-boundary, build, test-mode browser check (admin + public, reload keeps it, print resets).
- 2026-12-16 · #35 · record search: visitors + receipts in the quick search, sidebar link · `npm test`, test:workspace (extended), test:receipt:db (extended), ux-g:ia, i18n, css.
- 2026-12-16 · #16 · teacher results overview · `npm test` (new teacher-results test), typecheck, i18n.
- 2026-12-16 · #50 · exam routine clash warnings (class routine clashes already existed) · `npm test` (new exam-clashes test), exam routine, r9 fields, i18n.
- 2026-12-16 · #32 · Google reviews link in site settings + footer · `npm test` (site-settings test extended), i18n.
- 2026-12-16 · #26 · live seats left on public course cards · `npm test` (new course-seats test), i18n, css.
- 2026-12-16 · #37 · money card on the admin overview · `npm test` (new money-today test), i18n, ux-g:ia.
- 2026-12-16 · #11 · end-of-day cash count on the daily report · `npm test` (new cash-count test), report math, push db, recycle coverage, i18n, css.
- 2026-12-16 · #8 · receipt check code + public `/verify` page · `npm test` (new receipt-check test), receipt db, s1 db, i18n, css, build.
- 2026-12-16 · #7 · expenses + salaries → monthly profit report · `npm test` (new profit test), report math, recycle coverage, ux-g:ia, i18n, css, build, browser run in test mode (add, Bangla digits, void, staff refused).
- 2026-12-16 · #9 · dues ladder: free push the morning after the due day, ahead of the opt-in SMS and the call list · `npm test`, push (+db), sms page/dialog, s1 money, i18n, css, build.
- 2026-12-16 · #42 · weekly encrypted off-site backup (GitHub Actions) + restore drill doc · `npm test` (new offsite-backup contract), deployment-doc, local encrypt/decrypt round-trip; the workflow itself is unrun until the owner adds the secrets.
- 2026-12-16 · #41 · unusual-activity alerts for super admins · `npm test`, push (+db, new watch-rules test), s1 money/db, recycle db/coverage, sms dialog/staff/db, i18n, css, build.
- 2026-12-16 · #40 · recent sign-ins, new-device alert, sign out everywhere · `npm test`, signins (+db), css (now also catches unimported stylesheets), i18n, build, two-browser run in test mode.
- 2026-12-16 · #39 · two-step sign-in for office accounts · `npm test`, 2fa (+db), i18n, css, build, browser end-to-end in test mode.
- 2026-12-16 · #20 · notice read receipts · `npm test`, notices (+db), recycle coverage, i18n, build.
- 2026-12-16 · #51 · birthday wishes + optional student date of birth · `npm test`, push (+db), student-account (+db), s1 db, s2 core/db, attendance db, i18n, build.
- 2026-12-16 · #19 · weekly family summary by push · `npm test`, push (+db), i18n, build.
- 2026-12-16 · #18 · installable portals · `npm test`, push, i18n, css, build, browser check (iPhone) in test mode.
- 2026-12-16 · #1 · free web push + parent absence alerts · `npm test`, push (+db), attendance (+db), i18n, css, build, browser check of the card in test mode.
- 2026-12-16 · #2 · daily class roll call · `npm test`, attendance (+db), i18n, css, ux-g:ia, build, browser end-to-end in test mode.
- 2026-12-16 · #3 · admission → student · `npm test`, student-account (+db), lead-trial db, build, browser end-to-end in test mode.

- 2026-12-16 · #28 #29 · structured data (home, blog) · `npm test`, build, `tests/json-ld.test.ts`.
- 2026-12-16 · #30 · `d6b80b00` hourly cache for blog posts, lecture sheets, practice tests · `npm test`, build.
- 2026-12-16 · #5 #46 · `add87127` removed-student profile no longer 404s; lead index race · verify G1 2/2, lead:db ×3.
