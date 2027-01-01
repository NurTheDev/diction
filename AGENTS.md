# AGENTS.md

## Project

Diction Coaching Center: public website, admin dashboard, and student, parent and teacher portals.
Bilingual (Bangla + English). Used daily for fees, students, exams, leads and SMS.

## Read first

- `docs/STATUS.md`: current state
- `docs/SPEC.md`, `docs/FEATURES.md`: what the product should do
- `docs/LIST-PATTERN.md`: required pattern for every list screen
- `docs/VERIFY.md`: how to verify work (`npm run verify`)

## Stack

- Node >= 22.13, Next.js 16 (App Router), React 19, TypeScript
- Tailwind CSS 4 (`@tailwindcss/postcss`), lucide-react, motion
- MongoDB + Mongoose 8 (`src/models`), Cloudinary for media
- Auth.js v5 beta (`src/lib/auth.ts`, `auth.config.ts`)
- next-intl 4 (`src/messages/bn.json` + `en.json`)
- react-hook-form + Zod 4 (`src/schemas`)
- exceljs (Excel import/export), sharp, sanitize-html, Tiptap (rich editor), pdfjs-dist
- Tests: plain `tsx` scripts (no Jest/Vitest), mongodb-memory-server, Playwright
- Deployed on Vercel

Next 16 and Zod 4 differ from older versions. `src/proxy.ts` replaces `middleware.ts`. Check the docs before using old patterns.

## Commands

- `npm run dev`: dev server (binds 0.0.0.0)
- `npm run typecheck`: must pass with zero errors (there is NO lint script)
- `npm run build`: must pass before work is "done"
- `npm run test:i18n`: run after ANY text or translation change
- `npm test`: unit + center + sms tests only. **It is not the full suite.**
- `npm run test:all -- unit|db|browser|attached`: every test of one kind, side by side (`docs/VERIFY.md`)
- `npm run verify`: see `docs/VERIFY.md`
- `npm run seed:check`: validate seed data without writing

## Testing rules

- `npm test` passing does NOT mean you're done. Also run the scripts for the area you changed:
  - leads: `npm run test:leads` (+ `test:lead:db`, `test:lead:import`, etc.)
  - exams: `npm run test:exams`, `test:exam:db`; exam routine: `test:exam:routine` (from a Google Sheet: `test:exam:sheet`)
  - front page: `npm run test:home`, `test:public:start`
  - teacher CVs: `npm run test:teacher`, `test:teacher:db`
  - reports: `npm run test:report:math`
  - ready-made website content (`src/data/starter`), old notices: `npm run test:starter:db`
  - student money: `npm run test:s1:money`, `test:s1:db`
  - classes: `npm run test:s2:core`, `test:s2:db`, and for the automatic new year `test:new-year:db`
  - routine: `npm run test:r9:fields`, `test:r9:daytype`, `test:r9:maker`, `test:r9:sheet`
  - teachers paid by the class: `npm run test:teacher-pay`, `test:teacher-pay:db`
  - recycle bin: `npm run test:recycle:coverage`, `test:recycle:db`
  - cloud backup, stored PDFs, old students: `npm run test:cloud:db`
  - admin nav / IA / section tabs: `npm run test:ux-g:ia` (also in `test:o1:rules` and `npm test`)
- `*.test.ts` = unit (no DB). `*.integration.ts` = needs MongoDB (`npm run test:mongo`). `*-browser.integration.ts` = Playwright.
- Tests that import server-only code need `tsx --conditions=react-server`. Copy the exact command from `package.json`.
- Add or update a test for any behavior change. Don't delete or loosen a test to make it pass.

## Where code goes

- `src/app/[locale]/...`: pages only, keep them thin
- `src/actions/`: server actions (all writes)
- `src/schemas/`: input validation (Zod)
- `src/lib/<domain>/`: business logic and DB reads (`center`, `leads`, `exams`, `reports`, `routine`, `teachers`, `classes`)
- `src/models/`: Mongoose models
- `src/components/<domain>/`: UI, grouped by domain
- `src/components/admin/`: the admin shell and the parts every screen shares sit at the top; a screen's own parts sit in `leads`, `students`, `money`, `classes`, `routine`, `exams`, `sms`, `site`, `home`, `data` (import, backup) or `settings`
- Styles: `src/app/globals.css` is an ordered `@import` manifest over `src/styles/{base,tokens,public,admin,portals,achievements}`. Edit rules in their domain partial; never reorder imports or paste rules back into `globals.css` (`npm run test:css`). Admin and the portals load `globals.css`; public pages load the shorter `src/app/public.css`, so a new partial a public page needs goes in both (the same test says when one is missing).
- Access control: `src/lib/admin/guard.ts` and `src/lib/portal-guard.ts`. Every new admin or portal route and action must use them.
- Admin navigation: `src/components/admin/nav-items.ts` holds the eight sections in the order of a desk day (`today`, `visitors`, `students`, `classes`, `exams`, `finance`, `communication`, `settings`); the first item of a section is its main screen, `NAV_FOLDS` (the single sub-fold list shared by expanded groups and rail flyouts) and `permitted()`. Regrouping is presentation only: never change a key's `permitted()` answer while moving it. Persistent local tab bars come from `SECTION_TABS` (`src/lib/admin/section-nav.ts`) + `<AdminSectionTabs>` (`src/components/admin/section-tabs.tsx`); sections are `visitors`, `students`, `classes`, `exams`, `finance`, `reports`, `learning` — a page belongs to one; a tab's `roles` must match its page guard so a role is never offered a door that bounces it. "+ New" on every page reads `src/lib/admin/quick-actions.ts`.
- Portal navigation: `src/lib/portal/doors.ts` lists every page of the student, parent and teacher portals once (four per role have `bar: true`). A new portal page is added there; `<PortalShell>` (`src/components/portal/portal-shell.tsx`) draws the bar and the home draws the tiles (`npm run test:portal:home`).
- The two main pages are the class (`/admin/classes/[id]`, tabs by `?tab=`) and the student (`/admin/students/[id]`, `?edit=1` opens the edit box). Link to these; `/admin/students/classes/[id]` only redirects. Both use the `.ch-*` header frame in `src/styles/refresh/admin.css`.

## Hard rules

- **Both languages, always.** Every user-facing string goes in `bn.json` AND `en.json`.
- **No hard deletes.** Use the recycle-bin system (`src/lib/admin/recycle*.ts`). New deletable record types must be registered there.
- **Money is sacred.** Changes to fees, payments, dues or reports need tests. Never change calculations silently.
- **Never send real SMS** from dev or tests. Go through `src/lib/center/sms-provider.ts`.
- **Never run `seed` or any script against production data.** `atlas:check` reads `.env.local`, so be careful.
- **Sanitize user HTML** with `src/lib/sanitize.ts` (`sanitize-html`). Never render raw HTML.
- **Respect the server/client boundary** (`tests/rsc-boundary.test.ts`). Add `"use client"` only when needed.
- **New list screens follow `docs/LIST-PATTERN.md`.**
- **Create where you list.** `?new=1` on a list page opens the add form in `<FormBox>` (`src/components/admin/form-box.tsx`, rules in `docs/LIST-PATTERN.md`); only what must be filled shows, the rest is folded. A teacher (website profile and login) is made on `/admin/faculty?new=1`, a parent's login on `/admin/accounts?new=1`, a student's with the admission. Nothing makes a new `Batch`: a class with its shifts does that job, and `/admin/batches` only edits or closes old ones. `/admin/academics` is retired (redirects to `/admin/classes`); `/admin/students/classes` is an unlinked legacy URL kept live for staff class-archive and the frozen inline `CenterClassEdit` (R5/F-08) panel — never link to it from menus or breadcrumbs.
- Fonts are self-hosted (`public/fonts`, `src/fonts`). No CDN font links.
- Don't edit `public/pdfjs/` (vendored) or `tests/retired/`.
- Don't touch `.env*` or commit secrets.

## Working style

- Smallest change that solves the problem. No unrelated refactors.
- No new dependencies without asking.
- Before finishing: typecheck, build, and the tests for what you changed. Report failures honestly.
- If behavior changes, update the matching file in `docs/` in the same change.

## Git

- Small, focused commits: `type: short message` (e.g. `fix: dues total on snapshot page`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
