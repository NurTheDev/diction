# Feature guides

How the major optional features behave, what they store, and the limits that matter before
real student data is used. The deployment flags for these features are described in `SETUP.md`; the
launch blockers are in `RELEASE-READINESS.md`.

Consolidated from the former root files `ACHIEVEMENT-WORKFLOW.md`, `ADMIN-ROLES-AND-CONTENT.md`, `CONTENT-AND-LECTURE-SHEETS.md`, `PUBLIC-PRACTICE-AND-AI.md`.

## Contents

- [Student portal accounts (automatic provisioning)](#student-portal-accounts-automatic-provisioning)
- [Admin menu, class page and student page](#admin-menu-class-page-and-student-page)
- [Public website: the first path](#public-website-the-first-path)
- [Achievements](#achievements)
- [Admin roles, staff accounts and blog content](#admin-roles-staff-accounts-and-blog-content)
- [Blog, public lecture sheets and student AI](#blog-public-lecture-sheets-and-student-ai)
- [Public AI, practice tests and PDF preview](#public-ai-practice-tests-and-pdf-preview)

---

## Public website: the first path

The home page follows the order a family asks its questions.

- **Which class?** `ClassPicker` (`src/components/public/home-start.tsx`) shows Class 4–12 and the two model tests as buttons in the first screen. One tap opens `/courses?grade=…` with that class chosen; "Free trial class" there opens `/trial-class?grade=…` with the class already filled in. An unknown value is ignored and the form asks.
- **Speed.** What the front page reads from the database is kept for five minutes (`src/lib/content/cached-read.ts`) and dropped at once when an admin saves content; the routine can be up to five minutes old there. The countdown and the question of the day are worked out at every visit. An answer given while the database is away is never kept. Admin, portal and money pages are never cached.
- **Quick links.** `HomeDoors`: results, fees and homework (opens the family's own portal, or the login page), notices, practice tests, lecture sheets, the AI helper and admission.
- **New notices.** `HomeNotices` shows the three newest published notices; with none, nothing is drawn.
- **One trip through the page (`src/components/public/home-scenes.tsx`, `src/styles/public/home-scenes.css`).** The yellow bus of the About page starts on the road under the first screen (`HeroRoad`), climbs a hill with the four stops from the free class to the good result (`HomePath`), and waits at the bus stop in front of the center at the end (`HomeStop`). The four reasons are drawn: a board, an answer sheet, a rising line, a corrected sum (`HomeReasons`). Everything is SVG and CSS and follows the scroll (`view-timeline`); a browser without that, or *reduce motion*, shows the finished drawings standing still. On a phone the hill passes by like a film and the four stops are a list under it.
- **Every page is a place on the road (`src/components/public/page-scene.tsx`, `src/styles/public/page-scenes.css`).** The top of each public page (`PublicPageHero`, prop `scene`) draws what the page is about: stairs of the classes 4–12 for courses (a class page puts the flag on its own step), a board for teachers, a notice board, a photo line, a podium, an answer sheet with a stopwatch, a form, a robot and so on. The bus drives in once and stops there. Sign-in, password, receipt check, trial feedback, 404, the error page and the pages of one teacher, one sheet or one achievement have the same road at their foot (`.page-ground` + `<PageScene>`). The page of a running practice test stays plain on purpose. Lists follow the same idea: notices are pinned, gallery photos are prints, sheets have a folded corner. A new public page needs a `SceneName` and its drawing; *reduce motion* shows everything finished and still.
- **Subjects.** Equal notebooks in two rows glide past each other by themselves (`HomeSubjects`, CSS only, no buttons): every subject of the center's own list (Students → groups, `subjectPlan()`), each with its own icon, and how many there are. They wait under a pointer or finger; with *reduce motion* all subjects stand still in full view.
- **Photos and "visit us".** Three or more published gallery photos show as a strip on the home page (`HomeGallery`); fewer show nothing. Before the last banner stand call, WhatsApp, directions and the map (`ContactPanel`, the same part as on the contact page).
- **Class times.** `HomeTimes`, before the path: every class and shift with its usual start and end, read from the weekly routine (`src/lib/routine/public-times.ts`, rule in `usual-time.ts`: the hours most class days share; exam days and days off do not count). No teacher or room is shown. With fewer than three classes written it stays hidden.
- **For parents.** `HomeParents`, after the path: a sample of the guardian's page, marked "Sample" and without any name, and the four things a family sees there.
- **Exam countdown and admission season.** `HomeSeason` (`home-season.tsx`) stands under the first screen: the days left (Dhaka days) to the two nearest events, and the admission card. The owner writes them in Website settings → *Countdown & admission* (`HomeCardsForm`, saved by `saveHomeCards` in `homeCards`, checked by `src/schemas/home-cards.ts`): title, day, words before the date and a button that opens a page of the site or an https link; Bangla is enough. An event says *Today* on its day, leaves the page by itself the day after and then offers *Start it for next year*. The admission card shows by itself from November to February, always, or never; empty words keep the usual ones with the right year, and it needs the online forms on unless it links elsewhere. Until the first save the SSC date built into `src/lib/content/home-season.ts` (or the old `examDays`) is used.
- **Ask box.** `HomeAsk` shows only while the public study helper is on (`publicAiReady`). It opens `/study-buddy?q=…` with the question written in; the visitor still agrees and presses send there.
- **Facebook ads pixel.** `MetaPixel` (`src/components/layout/meta-pixel.tsx`) counts a page view on the public pages named in `src/lib/meta-pixel.ts` and nowhere else: not on admin, portals, sign-in, password links, trial feedback, admission tracking or the study helper, because Facebook is told the whole address of the page. Its automatic click and form collection is off. It does not run on localhost. A new public page is added to that list by hand (`tests/meta-pixel.test.ts`).
- **Question of the day.** `HomeQuiz` + `home-quiz.tsx`: 24 built-in school questions (`homeStart.quiz`, right letters and class groups in `src/lib/content/home-quiz.ts`) for Class 4–5, 6–8 and 9–12, a new one each Dhaka day, answered on the spot with the reason. The class group and the days in a row stay in the visitor's own browser; "Challenge a friend" opens WhatsApp with the question. Test: `npm run test:home`.
- **Your path.** `HomePath`, before the part for parents: free class, admission, learning, following from home, joined by one pencil line and each a link. Texts in `homeStart.path`.
- **Formula background.** Every public page (not the portals or admin) has faint maths, physics and chemistry formulas on its white areas: `public/brand/formulas.svg`, one still picture set in `src/styles/public/content-polish.css`.
- **Results, opinions, articles.** `src/components/public/home-voices.tsx`: `HomeSuccess` shows up to four published results with the whole picture (poster or face), title, category and the first lines of the text, a single result being one wide card; `tidyCaption` (`src/lib/content/caption.ts`) leaves out hashtags and a repeated title, and `/results` shows the text in full; `HomeOpinions` up to three testimonials in full; `HomePosts` the three newest articles, each opening itself. Each part stays hidden until something of its kind is published.
- **Study corner.** `HomeQuiz` and `HomeAsk` stand side by side in one section (`.home-play`, `#quiz`); while the public study helper is off the question stands alone in the middle.
- The look of these parts is `src/styles/public/home-touches.css`; taking its line out of `globals.css` gives the plain look back.
- There is no welcome screen before the page. On a phone one bar at the bottom holds free class, call and WhatsApp (number from Site settings); the round WhatsApp button is for wider screens only.
- **Contact** starts with three things to tap: call, WhatsApp, directions.

Test: `npm run test:public:start` (needs test mode).

## Achievements

This feature is implemented for controlled testing but is **not approved for real student data** until the full deployment, privacy, security and safeguarding reviews in `RELEASE-READINESS.md` are completed. It is disabled unless both `DATA_COLLECTION_ENABLED=true` and `ACHIEVEMENTS_ENABLED=true` are set server-side. Never use a development server with live data.

### What it does

- The authenticated admin editor creates a privately stored draft, or loads and updates an existing draft. It stores a re-encoded JPEG of the selected/cropped photo, a re-encoded picture of the card (JPEG; PNG in records made before 2026-12-30, told apart by `pictureType`), card settings, optional English fields, the processing-consent reference, the recording admin and timestamp in one MongoDB record. No Cloudinary upload is used. Staff must have a valid reason and confirmed permission to process the data; the checkbox is an attestation, not proof. Use only a reference to the separately secured consent record, not sensitive evidence or a phone number.
- Images are decoded and re-encoded server-side with Sharp, limiting dimensions and stripping metadata. Requests are bounded to 4,000,000 bytes, the JPEG input to 2,000,000 bytes and PNG input to 3,000,000 bytes; re-encoded images combined are limited to 3,200,000 bytes. The page sends the card as JPEG and the photo at 1400 px at most, about 1 MB together, because a card with a real photo was over the limit as PNG. These limits are below typical serverless body limits but must be checked against the actual host. MongoDB storage quotas, encryption, access control and backups must be reviewed before live use. Drafts are private from anonymous app requests, not from authorized staff, database operators, or backups.
- Only live, active admins with the current session version can list, create, edit, publish, withdraw or delete. State-changing API requests verify canonical origin and host and use a database-backed rate limit. Query/bulk updates are blocked and document updates use full validation and optimistic concurrency; a stale edit is rejected. Direct database writes bypass application protections. The list is limited to the latest 100 records; searching, pagination, duplicate and bulk export remain unimplemented.
- Publication requires a separate explicit guardian/subject attestation, a consent reference of at least five characters, an admin identity and a server timestamp. Publication and withdrawal events are retained with the record (up to 200 events); this is not a comprehensive tamper-resistant audit log. Deletion is allowed only after withdrawal and removes that record and its images/history from the active MongoDB collection. Existing backups, provider logs, previously downloaded copies and external caches may remain; implement and test a retention/deletion process. General admin audit logging remains best-effort.
- `/bn/achievements` and `/en/achievements` list published consented items, and per-card pages support Open Graph metadata and manual Facebook/WhatsApp sharing. Pages and PNG responses read current status at request time and the image response is `no-store`; external sites may cache share previews. There is no automatic Facebook posting, sharing analytics, QR, guaranteed external-cache invalidation, or dedicated wide OG card. Unpublishing prevents subsequent normal app requests from obtaining the card, but cannot recall a response already in flight or copies already made.
- First-name-only masks the public text fields as rendered by the app; a trusted admin can supply arbitrary image pixels to the API, so the server cannot independently verify that the uploaded PNG contains only first names. Staff must inspect the actual card, all pictured people, crop and content before publication. The software cannot verify guardianship or detect faces.

- A new card is made in one of ten designs (`card-pro.tsx`, `cards-pro.css`), each shown small with the person's own photo and words. The words shrink together until they fit. The 15 older designs stay only for cards saved with them. **Save the card** names whatever is missing and goes to it; saving again changes the same card. Saved cards show their picture and a download button (`GET …/achievement-records/[id]?picture`, admins only).

### Testing and operations

`npm run typecheck` and `npm test` check TypeScript and deterministic validation. For the isolated workflow integration test, install browser/system dependencies and build first:

```sh
npx playwright install --with-deps chromium
npm run build -- --webpack
npm run test:achievement-workflow
```

The test starts a temporary MongoDB server and local production server with generated test credentials, uses artificial images and synthetic text, and exercises authentication, origin rejection, draft isolation, editing with stale-version rejection, consent checks, publication, public page/image, withdrawal, deletion and browser admin interaction. It is not an independent security audit or real-Atlas/cloud/production test. The existing generic CMS, gallery and topper content use separate public-media workflows and must be reviewed for consent and minors' privacy; the new feature does not retroactively protect them.

---

## Admin roles, staff accounts and blog content

### Start safely

This source is newer than `diction-public-learning-update.zip`. Back up the existing source, database, and private environment configuration first. Extract the new archive in a separate folder. Use Node 22.13 or newer, run `npm ci`, privately configure the correct `.env.local`, and then run `npm run dev`. Use the exact browser origin in `NEXTAUTH_URL` and `AUTH_URL`; restart after changing environment values. See `SETUP.md`. Do not send passwords, keys, or private student information in chat. No credentials are included in the archive.

### Preset staff roles

Sign in as an **active superadmin**, then open Admin → **Admin roles & permissions**. Only a superadmin may list or manage staff roles. Presets:

- **Super admin:** existing full access, staff roles and audit view. This screen cannot create, disable or change any superadmin, including yourself. This avoids accidentally locking out the highest-privilege account. Initial superadmin provisioning remains the existing local seed procedure in `SETUP.md`; it is not a default password or public registration.
- **Full admin:** existing administrative access including student/financial workflows; cannot manage staff roles or the superadmin-only audit view. Existing `admin` accounts retain their existing access.
- **Content editor:** may create, edit, publish and delete **blog** posts, upload immediately-public images, and manage all public lecture-sheet drafts and their publication/deletion. They cannot see other editorial drafts (such as testimonials), student records, batch-private material, fees, or manage staff accounts through these role-gated routes.
- **Exam manager:** may create/publish existing model tests and manage public practice tests; no student records, fees, blogs, private batch materials or staff role management are granted.

The superadmin creates a staff account with a name, email, initial password and preset. Use a long unique password (at least 12 characters, at most 72 UTF-8 bytes); share it over a secure channel and ask the staff member to change it via Account security. No forced first-login change or emailed invitation is implemented. A superadmin may change a non-superadmin staff member's role or disable/reactivate the account. Each change revokes their existing sessions and reset links; they must sign in again. The staff list currently shows the most recent 200 accounts without pagination. Existing student, teacher and parent accounts cannot be converted into staff through this screen, and staff email addresses must be unique. Staff account deletion, superadmin recovery/transfer, MFA, and independently durable audit logs are not implemented; plan these operationally and do not let the last superadmin credentials be lost. Audit writes are best-effort, not tamper-resistant.

Authorization is checked on the server for the protected pages, actions and API handlers, with active-account/session-version rechecks. Hiding links is not the security boundary. A staff member's permitted scope is organization-wide within the modules listed above, not limited to their own posts or tests. Existing old full admins are not silently downgraded. Grant full-admin access only to trusted staff. An independent security/penetration review, production HTTPS, MFA and operational controls are still necessary before real users or minor data.

### Blog and educational resources

Go to Admin → Content manager and choose **Blog**. Enter a Bangla title. Add Bangla article text **or** at least one supported image, a valid YouTube video, or an already-published public lecture PDF. You may combine these. English title/article and other fields are optional; if omitted, the Bangla version is used as fallback. The editor supports headings, bold/italic, bullet/numbered lists, undo, and HTTP(S) links. Select text before adding a link. Save a draft or select Published to show the post publicly. Content editors may publish directly; there is no approval workflow.

- **Images:** upload a cover and up to three additional JPEG, PNG or WebP images, max 4 MiB each. Images are grouped after the article, not inserted inline. Upload uses the existing public media storage and converts images to WebP. **An uploaded image becomes publicly accessible immediately even when the post is a draft.** Never upload confidential or unconsented student/minor photos. Review rights and guardian permission before any personal image is uploaded. Removing a post or image reference does not automatically remove downloaded/cached copies or the underlying uploaded media.
- **Video:** paste a supported public YouTube URL. The article page offers a click-to-load YouTube-nocookie embed and an external link; it is not an arbitrary video file upload. Playback may send information to YouTube. Invalid or unsupported video URLs are rejected.
- **PDF:** first upload, review and publish a lecture sheet under Admin → Public lecture sheets. Then choose it from the blog's PDF dropdown. Only published sheets are available. Readers can preview/download through the public sheet page. If the sheet is withdrawn, its link is hidden from the blog and its public PDF endpoint stops serving it; previously downloaded/cached copies cannot be recalled. The PDF validator checks size and signature, not malware or full validity. Scan and rights-check trusted files independently.

Other file formats, audio, direct video uploads, arbitrary HTML/JavaScript, editable inline image positioning and scheduling are not implemented. The existing HTML sanitization strips unsupported markup and potentially unsafe links. Blog metadata and sitemap support discovery but do not guarantee search ranking. The design does not yet implement image alt-text editing; generated alt text uses the title and image number, so add meaningful context in the article. For accessibility, review every post.

### Verification and outstanding work

With synthetic data and a temporary local database, `npm run typecheck`, `npm test`, and `npm run build -- --webpack` passed. `npm run test:staff-blog` exercised superadmin-only staff creation, denial for other roles and wrong origins, duplicate handling, restricted role access, private unrelated editorial drafts, role changes/session revocation/deactivation, public image upload, content-editor PDF management, multimedia and video-only blog publication, YouTube click-to-load, withdrawn-PDF link hiding, protection against deleting an extra image in use, and document overflow at 360/390/768 pixels on the content screen. `npm run test:content-sheets` and `npm run test:public-learning` also passed in focused synthetic tests in this pass; the latter uses a local mock AI provider, not real Gemini. These are not a complete audit of every legacy endpoint, a full-site regression or penetration test. The broader launch blockers in `RELEASE-READINESS.md` remain, including protection for minors, consent procedures, privacy, hosting, MFA, secure media handling and live-service verification.

---

## Blog, public lecture sheets and student AI

### First: use the updated source

This version is newer than `diction-production-progress.zip`. Back up your existing local project and database first. Copy or deploy this source using your own private `.env.local`; no credentials are included. Run `npm ci` using Node 22.13 or newer, then `npm run dev`. See `SETUP.md` for local database and admin setup. Set `NEXTAUTH_URL` and `AUTH_URL` to the exact origin used in the browser, such as `http://localhost:3000`, and restart the server after environment changes. Do not paste secrets into chat or screenshots.

### Blog

Admin → Content: choose Blog, enter a Bangla title and either Bangla article text or a supported image, YouTube video, or published lecture-sheet PDF, then save. See the admin-roles section above for the multimedia workflow and role permissions. English and other optional information can be entered by expanding the optional section. If English is left blank, the Bangla title/article is stored as the English fallback. Check Published before saving to make the post appear on the public blog; otherwise it remains hidden. Create a proper English translation if you want distinct English text. The page title and description, canonical path and sitemap aid discovery but cannot guarantee search indexing or rankings. Configure your real HTTPS public origin and verify your domain in Google Search Console after launch. Never put personal or confidential information in public content.

The exact error in the earlier downloaded local installation was not supplied, so it is not proven that missing English fields were its only cause. In an isolated synthetic test the new browser form saved and published a Bangla-only article successfully, with English fallback. If your own install still fails, note the exact on-screen message and server error category, whether you're logged in as an active admin, whether MongoDB is reachable, and whether your canonical origin matches; redact any credentials and student data.

### Public lecture sheets

Admin → Public lecture sheets → provide Bangla title and a PDF of at most 4 MiB → Save draft → Publish. Class, subject, description and English details are optional, but useful for readers and search metadata. A public index is at `/bn/lecture-sheets` and `/en/lecture-sheets`; each published sheet has its own indexable page and an open/download link. No account is required to view published sheets. Withdraw hides the page and PDF immediately from the application; delete removes the record from the live database. Neither action recalls copies that people downloaded or that search engines, browsers, CDN caches or backups retained. These are separate from existing private batch materials.

Only admins can upload and change the sheets. Draft records and their bytes are not exposed by the public routes; an admin-only draft preview and a public-page PDF preview are available; a synthetic simple PDF was rendered in a local browser test; editing is not implemented, so delete and reupload a draft if corrections are needed. The admin list shows the most recent 200 items and the public list/sitemap the most recent 500; search/pagination and editing must be implemented before the library grows beyond these limits. The app stores PDF bytes in MongoDB, so monitor database storage/cost and plan backups, restore, deletion and limits. The upload checks size and the `%PDF-` signature; this is NOT complete PDF validation, malware scanning or sanitization and can be spoofed. Only publish trusted, rights-cleared files that an operator has checked with appropriate security tools. Avoid embedded active content. Do not upload student records, identifying details or confidential content. Review security and rights before real publication.

### Student AI

Student dashboard → AI Study Buddy, or `/bn/dashboard/study#ai-study-buddy`, is open to every active student account that is linked to a student (center classes and the old batch system alike). The new public assistant is at `/bn/study-buddy`; see the public-AI section below for its additional flag. Admin status and a safe connection diagnostic are at Admin → AI Study Buddy. The feature intentionally defaults off. `SETUP.md` explains local private key and model configuration, both required flags, restart, student test account, and the prerequisite guardian/privacy/provider/safety review. The broader data-collection flag affects other features too. A configuration checklist is not a live AI test. No live Gemini provider was tested here; never send keys in chat. AI responses may be wrong and students must not enter personal information.

### Verification and limitations

The current source passed `npm run typecheck`, `npm test`, `npm run build -- --webpack`, and the focused public-learning workflow test using synthetic data and a mock AI provider. This section records the test coverage and important production blockers. `npm run test:content-sheets` used an isolated temporary MongoDB, synthetic admin/data and Playwright against the production build: it checked Bangla-only browser blog save/publication and fallback; public-sheet authorization/origin, draft privacy, publish, byte-for-byte response, sitemap, withdrawal and deletion; browser sheet upload/publish/withdraw/delete; and horizontal document overflow on admin overview, content and public-sheet screens at widths 360, 390 and 768. That earlier test checked PDF delivery only; the newer public-learning test rendered a simple synthetic PDF in Chromium. This targeted test is not a full-site responsive, security or end-to-end certification. Existing production blockers, including safeguarding, independent security/privacy review, MFA and live service validation, remain in `RELEASE-READINESS.md`.

---

## Public AI, practice tests and PDF preview

### Before installing

This package is newer than `diction-content-update.zip`. Back up the local project, database, and your private `.env.local` first. Use **Node 22.13 or newer**, extract the new archive, run `npm ci`, then `npm run dev`. Copy configuration privately from your existing environment only after backup; never paste keys into chat or commit `.env.local`. `SETUP.md` covers local MongoDB/auth. The exact browser origin must match both `NEXTAUTH_URL` and `AUTH_URL` (for example `http://localhost:3000`), then restart.

### What your screenshots showed

The original student-only AI link requires a linked student profile. The screenshot says the logged-in account has no linked student profile, so the student Study Lab redirects to the dashboard. The green checklist says configuration values are present, **not** that the real Gemini service has successfully answered. Use Admin → AI Study Buddy → connection test to check the configured provider. Do not include keys, real student information or personal questions in screenshots/logs. The new public assistant is separate and does not require student login or a student profile.

### Public AI assistant

The website's More → AI Study Buddy or `/bn/study-buddy` opens the public chat. It can answer study questions, use published center details and offer an AI-generated practice quiz. Only published courses, published FAQs/facilities and public site settings are supplied as contextual facts; keep these accurate and current. The model is instructed not to invent awards, rankings, testimonials or guaranteed results, and not to claim the center is objectively best. A model can still hallucinate or follow malicious instructions—prompting is not a guarantee. Staff must review its responses and correct source material.

The AI can offer feedback on answers in its current conversation; this is **not a reliable grade or long-term progress record**. AI-generated questions, answers and assessments can be wrong. The separate teacher-authored MCQ tests use the teacher's stored answer key and deterministic scoring instead.

#### Activation after review

Public AI is separately **off by default**. In your private environment, only after guardian/child-safety, privacy/provider terms, moderation, abuse prevention, spending and other data-collection features have been reviewed and approved, configure a working provider as described in `SETUP.md`, and set:

```dotenv
DATA_COLLECTION_ENABLED=true
AI_STUDY_BUDDY_ENABLED=true
PUBLIC_AI_ENABLED=true
```

The first flag also enables other data-collection functionality; it is not AI-only. An existing private `GEMINI_API_KEY`, valid `AI_MODEL`, reachable database, secret and exact canonical origin are required. Restart the server. Admin → AI Study Buddy shows the extra public flag and a provider connection diagnostic. This checklist only detects configuration; test the live provider separately with a non-personal test question. No actual Gemini key or live provider was tested in this project pass.

No login is required for public chat. A confirmation checkbox reminds minors to obtain guardian permission, but it does **not** verify age, guardianship or consent. Do not enter names, phone numbers, passwords or other personal information. The entered questions and up to seven prior messages are sent to the configured AI provider, and provider retention is governed by its terms. The application holds conversation text in browser page memory and does not intentionally persist it to the database, but infrastructure/provider logs are outside this guarantee. The app stores a temporary hashed IP-based rate-limit record; rate limiting depends on trusted proxy configuration and is not sufficient on its own. Add deployment-level WAF/bot protection, quotas, cost limits, monitoring, moderation/incident procedures and review of prompt-injection risks before exposing this publicly, especially to minors. This is not independently security-certified or child-safety-compliant.

### Public practice tests (teacher-authored MCQ)

Admin → **Public practice tests** → enter title, subject, optional class, then type each question, four options, correct option and optional explanation. Save draft; review the entire answer key and publish in the saved list. Published exams appear under More → Practice tests (`/bn/practice-tests`) for anonymous or signed-in visitors. Users see their score, correct answers and explanations after submission. Unanswered questions are marked incorrect. These are informal practice tests, not secure, timed, proctored or high-stakes exams; answer keys can be obtained by submission and repeated attempts are allowed. Grading is only as accurate as the teacher's answer key. Draft question content is not exposed on public endpoints. Existing batch-specific tests and materials remain separate/private.

#### CSV upload and Bangla Unicode

The form also imports a **UTF-8 CSV** file of up to 30 questions and 256 KB. `.xlsx` is not imported directly: in Excel choose **Save As → CSV UTF-8** first. Download the blank template from the admin form, or make your own. The first line must be exactly:

```csv
question,option1,option2,option3,option4,correct,explanation
"২ ও ৩ যোগ করলে কত?",৪,৫,৬,৭,2,"২ ও ৩ যোগ করলে ৫।"
```

The row is a synthetic instructional example, not a published test. `correct` is 1–4. Quote fields containing commas or line breaks and escape a double quote by doubling it. CSV import replaces questions already in the form; review them before saving. Imported content is treated as text, not executable formulas. Up to 30 questions per test. The admin list and public test list currently show up to 200 most recent tests; editing and pagination/search are not yet available, so delete and recreate an incorrect draft. Withdrawing hides future public access, but copied questions/answers cannot be recalled.

#### Results and privacy

Anonymous users receive an immediate result, but it is not saved to an account or tracked across visits. A signed-in student may explicitly check **Save my result**; this requires `DATA_COLLECTION_ENABLED=true` and a linked student profile. Only title, subject, score, total, date and linked profile are stored; the detailed answer selections are not stored. The student can review up to 100 recent saved results at `/bn/dashboard/practice-history` and delete individual results. If the account has no linked student profile, a score is still shown but will not be saved. There is no independent guardian verification, automatic retention expiry, automatic cascade deletion of results with student/test deletion, export, or aggregated progress analytics. Operators must establish and test consent, retention, backup and deletion policies before using real minor data. Logged-in results are private to the owning student route, but security still requires independent review.

### Ready-made website content (`src/data/starter`)

Nine articles with pictures, four notices, fourteen practice tests (ten questions each, classes 4 to 12) and four PDF sheets are kept in the code, in both languages where the record has two. They are **not** on the website by themselves: an admin sees one box (`StarterBox`) on Blog, Website notices, Practice tests and Lecture sheets, and a line in *Do next* on the Overview. **Add all** publishes everything; **Not needed** closes the offer.

- Each item is offered once (`CenterSettings.starterSeen`): a deleted one never comes back, and a record that already has the same address is left as it is (`addStarter` in `src/lib/content/starter.ts`).
- Afterwards they are ordinary records: edit, archive or delete them like any other. A new item added to the files later is offered again on its own.
- Nothing about the center itself is made up: no results, opinions, photos, students, teachers or fees are in these files.
- Dates to check when the boards announce: SSC 2027 (article, notice and the home countdown), HSC 2027 (article and notice say it is not final) and the 2027 holidays.
- Tests: `tests/starter.test.ts` (part of `npm test`) and `npm run test:starter:db`.

### Old notices ask to be removed

A published website notice nobody has touched for 60 days (`OLD_NOTICE_DAYS`, `src/lib/content/old-notices.ts`) is called old. *Do next* on the Overview and the morning message to the owner count them, the notices page shows a yellow bar and an *Old notices* filter, and each one shows its age. Delete it, or press **Still needed** to rest the reminder for another 60 days. Nothing is deleted by itself. Class notices inside the portals are not covered.

### Public lecture-sheet PDF preview

In Admin → Public lecture sheets, upload a PDF draft and open **PDF preview** to see pages before publishing; the draft preview endpoint requires a live admin session. A published lecture-sheet page includes a public page-by-page preview and an open/download button. The preview uses locally hosted Mozilla PDF.js assets; image-only pages may not allow text copy/search and unusual or damaged PDFs may not render. No automatic PDF malware scanner or sanitization is provided. Publish only trusted, rights-cleared files with no private/student data. Keep PDF.js and its bundled worker/assets matched and update them together after security review. Withdrawal cannot recall downloaded or cached copies.

### Verification and outstanding work

On synthetic data, `npm run typecheck`, `npm test`, and `npm run build -- --webpack` passed. `npm run test:public-learning` used an isolated temporary MongoDB, synthetic accounts and a local **mock** HTTPS AI provider: anonymous chat API and guest browser chat, admin draft/publish, private answer keys before submission, deterministic scoring and explanations, anonymous vs opt-in student result, student-owned deletion, admin-only draft PDF bytes, a simple real synthetic PDF rendered in public and admin previews, CSV UI save and mobile document-overflow checks at 360/390/768 were tested. The mock deliberately disables TLS certificate verification **only inside its test process**; never use that setting in production. No real Gemini, production database, live deployment, all-device PDF/browser rendering, full-site regression, security penetration test or production load test has been completed. Production still needs the independent security/privacy/minor-safety reviews and MFA listed in `RELEASE-READINESS.md`.

---

## Where the rest of the feature record lives

- `STATUS.md` — what is actually working, partial, missing or blocked, module by module.
- `HISTORY.md` — earlier feature checkpoints and design reviews, kept for context.
- `G2-OPERATOR-SCREENS.md` — the operator's screens and the ten-step click checklist.

---

## Student portal accounts (automatic provisioning)

**A whole class at once.** `/admin/accounts/families` (admins) makes the missing guardian and student logins of
one class, five per request, and shows a slip for each person to send on WhatsApp or print. Brothers and sisters
with one guardian number share one guardian login. A number that already opens another login is named, never taken
over. Right after a new admission the box also offers the guardian's login. A student whose own number is the same
as the guardian's signs in with the student ID, so the number stays free for the guardian. Test:
`tests/launch-browser.integration.ts`.

Added 2026-12-06. Previously, `createCenterStudent` wrote only a `CenterStudent` record; a separate manual
portal-account form was needed before a student could sign in, and the two records had no stored link.

### What happens now

- **One write, one transaction.** Saving the student form (`/admin/students?new=1`, or a class hub's
  enrolment form) creates both the `CenterStudent` and a `student`-role `User` inside the same MongoDB
  transaction. If the account write fails (including a duplicate email), the student record rolls back
  too — there is never a half-created student without a login.
- **Per-student temporary password.** Every account receives its own CSPRNG-generated 14-character
  password (`XXXX-XXXX-XXXX`, unambiguous alphabet without `0/O/1/l/I`, guaranteed upper, lower and
  digit), hashed with bcrypt cost 12. There is no shared default password. The plaintext password is
  returned once in the server-action reply, shown in a copy-friendly card, and is never stored or
  written to `CenterActivityLog` or `AdminAudit`.
- **Forced first-login change.** New accounts carry `mustChangePassword: true`. `src/proxy.ts`
  redirects any workspace request (`/admin`, `/teacher`, `/dashboard`, `/parent`) to
  `/[locale]/account/security?forced=1`, and `getPortalUser` / `getStaff` / `getAdmin` refuse portal or
  admin reads and writes while the flag is set. `changePassword` refuses re-using the temporary
  password, clears `mustChangePassword`, and increments `sessionVersion` so the student signs in again
  with their new password.
- **Sign-in identifier fallback.** Email (new optional `CenterStudent.email` / `User.email`) is used
  first, then the student's own mobile (`studentPhone`), then the student ID (`DC-XXXXXXXX`) stored as
  `User.loginId`. A student with neither email nor phone can still sign in with their student ID.
- **Shared family phone.** `User.phone` is unique. If `studentPhone` already belongs to another login
  (for example, an older sibling), the phone is left off the new `User` and the card says so; sign-in
  falls back to email or student ID. `portalResultStudents` resolves the exact `User.centerStudent`
  reference first (falling back to exact phone matching only for older unlinked accounts), so siblings
  on one number never see each other's results.
- **Existing students and resets.** The student profile has a **Portal login** panel
  (`provisionStudentAccount`) that creates a missing login for students enrolled/imported before this
  change, or — only after explicit confirmation — issues a fresh temporary password, clears reset
  tokens, and revokes all existing sessions. Removing a student deactivates their linked login;
  restoring reactivates it.
- **Teacher and parent logins.** A teacher's login is made on the Teachers page, a parent's on
  `/admin/accounts?new=1` (*Student and parent logins*). A mobile number or an email is enough. The site makes the
  first password, shows it once, and asks for a new one at the first sign-in. **New password** in the row menu does the
  same for somebody who lost theirs, and ends their open sessions (`issuePortalPassword`). A parent login must have a
  mobile number: a parent sees a child only when it is the child's guardian number. A number that another login already
  uses is refused with that reason, and a parent login can never be left without one.
- **Teachers (`/admin/faculty`).** Every teacher once: name and photo, classes, website profile, login. The two saved
  records (`TeacherContent` and `User`) are joined by a saved link (`TeacherContent.user`), or by the name when exactly
  one profile and one login carry it (`src/lib/teachers/directory.ts`); **Link another login** corrects a wrong match.
  *New teacher* needs a Bangla name and a qualification, and makes the login in the same save when ticked. An empty
  English field takes the Bangla words. A teacher hired from a CV links back to it. Somebody who only edits the website
  sees no login; only an admin may make or change one.
- **A duplicate email names its holder.** A refused email returns the account's name, role and recycle
  state instead of a bare "email taken": a binned holder links to the Recycle Bin
  (`?kind=portalAccount&q=<email>`), a live portal login links to its role-filtered list, and a staff
  holder links to Users & permissions (Super Admin). A database index-build failure is reported as a
  maintenance problem, never as a duplicate email.

### Verification

- `npm run test:student:account` (also in `npm test`) — password generator, fallback rules, duplicate-key
  mapping, schema compatibility, and transaction/auth source invariants.
- `npm run test:student:account:db` — disposable replica set: partial unique indexes, transaction
  rollback on account failure, sibling isolation on a shared phone, and sign-in lookup shapes.

## Stylesheet architecture & compact admin sidebar

- **Ordered manifest.** `src/app/globals.css` only lists `@import`s over `src/styles/{tokens,base,public,admin,portals,achievements}`. Edit rules inside the matching domain partial and append new layers at the bottom of the manifest; never paste rules back into `globals.css` or import `.css` from a component (`npm run test:css` enforces both, plus balanced braces, root-absolute asset URLs, and cascade anchors).
- **Compact desktop sidebar (≥ 761px).** `--admin-rail-w` on `.admin-shell` sets both the aside width (264px expanded, 76px collapsed) and the workspace column. Brand, search and the rail toggle stay fixed while `.admin-nav` scrolls; opening one section folds the others (accordion, remembered on route change to the active section), and an open section scrolls inside `.sbx-group-body` (`clamp(150px, 100dvh - 410px, 440px)`) so all six section headers stay visible on one screen.
- **Icon-only rail.** Toggled by the footer button or `[` (outside form fields), stored in `localStorage` under `diction-admin-rail`, defaulting to collapsed on 761–1180px windows when no choice is saved. In rail mode, `/` or the search icon expands and focuses search; clicking a section icon (or pressing Enter / Space / ArrowRight) opens a flyout beside the rail with that section's doors, closed by Escape, outside click, navigation, or resize.
- **Pinned dock & phones.** Starred doors (up to 8) render as a compact icon dock on desktop only once at least one door is pinned, and as full rows in the phone drawer. Phones (≤ 760px) always open the full-width drawer with ≥ 44px targets regardless of the desktop rail choice.

## Admin workspace UX (Overview, quick search, smart defaults)

- **Find anything.** The top bar of every admin page has one box that finds students (name, student ID, guardian/student phone — Bangla or Latin digits) and exams by name via `quickWorkspaceSearch`, gated by the sidebar's `permitted()` table and escaped with `literalSearch` (max 6 students + 4 exams, ≥ 2 characters). `Ctrl/⌘+K` focuses it (`/` stays sidebar search); Arrow keys + Enter navigate; stale responses are dropped. Each student hit offers **Profile** and a one-tap **Collect fee** deep link (`/admin/students/collect?student=<id>`). Empty results offer **Enroll "<query>" as a new student** (`/admin/students?new=1&name=...`); loading, error + retry states are inline. *+ New* sits beside the box.
- **Exams & marks panel (`/admin`).** `loadWorkspacePulse` lists the next 4 upcoming exams and up to 3 recent (≤ 45 days) past-dated draft exams still awaiting marks, with class names, subject/result counts, and a one-tap **Enter marks** link. Read failures render an inline error instead of blanking the dashboard. Front-desk `staff` Overview remains visitor-queue only.
- **Each admin's own page.** The Overview shows *Do next*, the four numbers, today's classes with this month's money, and exams. Due calls, visitor follow-ups with team work, new applications, the fee year and website work are one tick away under **Arrange page**, which also moves a card up or down and goes back to the usual page. The choice is saved on the person (`User.homeLayout`, `src/lib/admin/home-layout.ts`) and changes nobody else's page; a card a person may not see is never offered. A card that is not shown is not read.
- **Front desk, exam manager.** The staff page starts with today's visitor calls and **New visitor**, then one list of waiting work. An exam manager's page starts with coming exams and exams waiting for marks.
- **One of each on the Overview.** *Do next* is the only task list on the owner's page (it also counts absent homes still to be called, and says so when a count could not be read). Dues, money, SMS balance (in taka) and new applications each show once. The student count is on the Students page.
- **Morning quick actions.** `[data-quick-actions]` holds the four owner-named verbs (Collect fee, New visitor, Routine, Send SMS) in a 2×2 phone block; dues and parent messages remain on their own cards on the same page.
- **Exam creation smart defaults (`src/lib/exams/exam-defaults.ts`).** New exams start on today's Dhaka date with a suggested title from type + month + year (updates until the operator edits the name), the centre's active grading scale preselected, and `?type=` / `?classId=` filters carried into the form. One-click subject chips (from `pages.subjects`), full/pass presets (100/33, 50/17, 25/8, 30/10) and Written+MCQ split presets (50+50, 25+25, 70+30) fill subject, parts, full and pass together; typing full marks auto-fills the one-third pass mark until pass is edited manually. After saving, **Enter marks / open exam** and **Create another** sit under the confirmation. The exam list empty state distinguishes "no exams yet" (create CTA) from "no matches" (clear filters).
- **Guardian name is optional** on the student form, the list's edit row and the teacher's contact form; the guardian phone stays compulsory.
- **Student profile.** The exam shift is a plain fact and is changed in *Edit*. Class history and the fee list appear after the first change.
- **Student enrolment defaults.** A single active class is preselected with its advertised fee; `?class=` and `?name=` prefill the form. Fields are grouped under four section headers in two columns on desktop (one on phones, all fields always visible), with a **Same as guardian** one-tap phone fill and mobile `autoComplete` hints. After saving, beside the one-time login credentials, **Collect first payment** (`?student=<id>&fee=admission`) and **Add another student** (keeps class, fee, start month and admission date) cut repeat data entry.

## Portals (student, parent, teacher)

- **One frame.** `<PortalShell>` (`src/components/portal/portal-shell.tsx`, used by the three portal layouts) hides the public site's top bar, page links and footer and draws one menu: a tab row under the header on a computer, a fixed bar at the bottom of a phone. It holds Home and the four most used pages of that role.
- **One list of pages.** `src/lib/portal/doors.ts` names every page of each portal once (`bar: true` puts it in the menu). The home draws them all as small tiles (`PortalHomeShortcuts`); the colour says what a page is for: class work, results, money, talking to people. A new portal page needs a door here, or `tests/portal-home-ux.test.ts` fails. A page this person cannot open is left out (`hidden`), and the AI helper shows only when it is switched on.
- **An empty part is not drawn.** No box says "nothing here yet" except today's classes.
- **Student home (`/dashboard`).** Name, class, shift, ID and roll in the header; *Do next* (fees owed, homework to hand in, exams in 7 days); today's classes, or tomorrow's once today's are over; the next exams with their syllabus from the exam routine; the last result; the tiles; attendance; the trend of the results; notices. Data: `getStudentPulse` (`User.centerStudent` first, then `portalResultStudents`' exact phone match).
- **Parent home (`/parent`).** Fees with *See fees*, *Weekly report*, *Call the office* and *Call me*; *Do next* (homework, exams); one card for each child with a mark for today's attendance, the last result, the next exam and the last 20 roll calls; the tiles; notices. Data: `portalLearnerViews` and `childAcademics`, only for ids the first one returned.
- **Teacher home (`/teacher`).** Today's periods, each with **Take attendance** (or the next teaching day), draft exams waiting for marks with **Enter marks**, the waiting work, the office's tasks, coming exams, class results over the latest 8 exams, classes, notices, and the tiles last. `getTeacherPulse` reads only the teacher's own classes and never money or guardian data. The old-batch overview and forms show only to a teacher who still has a batch.
- **Attendance strip.** The last 20 roll calls are small dated cells (green came, red absent and struck out, amber late and underlined); the full table is on the history page.
- **Notices.** `latestPortalNotices` merges centre-wide published `Editorial` notices (they reach centre-class students with no `Batch`) with the published class notices this person may read, newest first. A section that fails to load says so in one line. Notes for developers ("needs backend work", "coming soon") are no longer shown to students, parents or teachers.
- **Attendance history (`/dashboard/history`, `/parent/history`).** Reads the center's own daily roll (`attendanceHistory`, `src/lib/academic-read.ts`), 20 days a page; the old batch register only for an account without a center student.
- **Pages behind the home** show their own title and "← Back to the portal"; account security, dark mode and sign out are three round buttons on the home.
- **Styles & guard.** `src/styles/portals/home-pulse.css` (imported in `globals.css`, ahead of `src/styles/motion.css`); all strings live in `portalHome` in both `bn.json` and `en.json` (server-only namespace, 0 locale ternaries). Guard: `npm run test:portal:home` (`tests/portal-home-ux.test.ts`, wired into `test:unit:core`).

## Private-route motion & polish

- **One private-route classifier (`src/lib/motion/private-route.ts`).** `isPrivateRoute()` accepts both locale-prefixed (`next/navigation`) and locale-stripped (`@/i18n/navigation`) paths and is shared by `PublicEnhancements`, `HeaderNav` and `PublicLoading`. It also covers `/achievement-preview` (an `AdminShell` preview that previously leaked the floating WhatsApp button, mobile quick bar and public page-enter animation). Segment matching keeps public near-misses (`/teachers`, `/achievements`, `/study-buddy`) public.
- **Public marketing motion stays public.** `.public-motion-root` carries `data-motion="private|public"` alongside `.private-motion-disabled`. Entering a private route from a public page no longer flashes the marketing route-loading skeleton; `HeaderNav` never mounts the Framer Motion spring `<ActivePill/>` or `.scroll-progress` portal on private routes; shared `.button` hover/press lifts (`translateY(-2px)` / `scale(.97)`) and footer/header chrome lifts are suppressed under both `.private-motion-disabled` and `html:has(.private-motion-disabled)`.
- **Blanket wildcard removed; functional motion restored.** The old `.private-motion-disabled * { animation: none !important; transition: none !important }` rule in `public/navigation-dialogs-motion.css` had silently frozen loading spinners (`admin-spin`, `ldg-rotate`, `af-spin`, `dsf-spin`, `li-spin`, `cf-spin`, `sms-spin`), skeleton shimmer (`ldg-shimmer`, `admin-skeleton-pulse`), indeterminate progress (`ldg-slide`, `sms-bar-slide`), flyouts/popovers/dialogs (`sbx-flyout-in`, `tph-pop`, `rc-open`, `cm-pop`, `rm-pop`, `dsf-open`) and all hover/focus transitions. `src/styles/motion.css` (imported last) replaces it with shared tokens (`--motion-fast: 120ms`, `--motion-base: 180ms`, `--motion-ease-out`), no-lift 120ms color/border/shadow feedback on buttons, instant `:focus-visible` (`transition-duration: 0s`), 120ms `private-pop-in` on `.pop-body` / `.admin-more-body` / `.admin-help-popover`, a 180ms `dialog::backdrop` fade, and compositor-only `scaleY` growth on portal performance bars.
- **Sidebar & drawer geometry are atomic at every width.** Removed `transition: width 0.2s` on `.admin-sidebar.sbx` (which desynced from `--admin-rail-w` on `.admin-shell`) and `transition: transform 0.2s` on the `≤760px` `.admin-sidebar` drawer (so `aside[inert]`, focus trap and visibility flip in the same frame). Every `.admin-sidebar` rule now resolves to `transitionDuration === '0s'`, satisfying `tests/ux.test.ts` without relying on a wildcard.
- **Reduced motion & print always win.** Both `@media (prefers-reduced-motion: reduce)` and `@media print` reset animations/transitions on `.private-motion-disabled` subtrees and dialog backdrops (alongside the existing global reduced-motion guard in `public/layout-header.css`), with `transform: none !important` on performance bars. In-page anchors stay instant on private routes.
- **Guards.** `npm run test:motion` (`tests/private-motion.test.ts`, wired into `test:unit:core`) walks all partials in manifest order with a media-query stack (6,682 rules) to prove zero sidebar transitions, no blanket kill-switch outside reduced-motion/print, intact keyframes, cascade order, and JS guard usage. `tests/ux.test.ts` additionally checks live private hover feedback is non-zero by default and `0s` with zero subtree animations under reduced motion.

## One class list, year setup and batches

- **Science, Commerce and Arts are not classes.** From class 9 up each student is in one department, given on the admission form or for a whole class at once on `/admin/students/groups?class=…`. The class card says how many are in each and how many have none, and opens that page. Fee, room and class teacher belong to the class.
- **One class list (`src/lib/classes/class-list.ts`, `class-choices.ts`, `class-catalog.ts`).** A student is admitted to one of eleven fixed classes: Class 4–12 (what the center teaches; `TAUGHT_GRADES`, `offeredGrades()`), **SSC Model Test** and **HSC Model Test**, then a shift. No box shows the same class for two years: before 1 January the list holds the running year's classes, after it the new year's. A class the center added itself (Spoken) is listed after them. Visitor boxes read the same names. Students already admitted for January sit in next year's class and are found in the student list; that class shows only in the new-student form (start month in the new year), on the Classes page, or when a link names it (`keep`).
- **Class 1–3.** Not offered anywhere since 2026-12-28. Old records are kept: a form that already holds an older class still shows it. Once, after the first admin page, the site closes the empty Class 1–3 of this and next year (`closeUntaught`); one with students stays open.
- **One order, one name.** Class 4 to 12, the Model Tests, then the center's own classes (`tidyClassList`, `inClassOrder`). A class under an ordinary name is called by its fixed name ("SSC 2027" of 2026 is Class 10), also in the record (`tidyClassNames`). When the two languages say different classes, the Bangla name counts and the English one is corrected. A section such as "Class 9 A" keeps its name.
- **A class saved twice is joined (`classTwins`, `joinClassTwin` in `new-year.ts`).** Two running classes of one year with the same ordinary class name become one: the one with more students stays and takes the other's students, shifts, teachers, room, routine, notices, PDFs, open homework and trials; the other closes. **Nobody's fee changes** (the class keeps the fee of the bigger one), payments and attendance stay as written, exams keep their students. It never asks: different fees or two timetables no longer stop it, and a join cannot be undone. It runs once a day after the first admin page, in the nightly job and on the Classes page. A second Class 4 in the same year can no longer be saved; tick the shift on the first one.
- **Four shifts.** Morning (সকাল), Noon (দুপুর), Afternoon (বিকাল) and Night (রাত). The stored key `evening` is now called বিকাল, so nothing had to be rewritten; `night` is new. When a student takes a shift the class did not run, the class gets it (`class-shifts.ts`).
- **Shifts of a class (class page → Students, `ClassShiftPanel`).** One tile for each of the four shifts with its number of students. *Add* starts a shift; the first time a second one starts, the students already there are written into the first. Tick students and put them in a shift. A shift with students or a routine cannot be taken off, and a class keeps at least one. An exam a student already sat stays with them. Tests: `npm run test:s2:shifts`.
- **Year rule.** Class 10 of a year sits SSC in the *next* year: in 2026 "SSC 2027" is class 10 and "SSC 2028" is class 9. HSC follows the same rule (in 2026 "HSC 2027" is class 12). `matchClasses` uses it, so an SSC 2027 visitor also fits a running class named "Class 10" of 2026. A list offers each class **once**, with its exam beside it ("Class 9 (SSC 2028)", `examOfGrade`): the visitor form, the visitor filter, lecture sheets and practice tests never show SSC 2028 as a second line. Beside Class 1–12 they offer only SSC and HSC Model Test: "New 9", "New 10", "Old 10" and "Old HSC" are Class 9, 10 and 12 again. A visitor saved in one of those ways keeps the words and sits on that class's line (`classLineOf`), and the class filter finds it. Courses follow the same list.
- **The year's classes add themselves (`ensureClassYears`).** Class 4–12 and both Model Test batches of the running year are created without anybody asking, and from December those of the next year too. The nightly job does it, and so does opening `/admin/classes`. Each year is filled **once** (`CenterSettings.classYearsReady`), so a class the owner closes or deletes stays closed. A class that is already there under any name is never made twice. One class can run many shifts: tick them on the class, do not add a second class.
- **Class fees of the new year.** From December the Classes page shows one box with every class that will have students and has no fee. Last year's fee is already typed; check and press once (`class-needs.ts`, `saveClassFeesAction`). The Overview's "Do next" list has a line for it. A fee is never guessed.
- **1 January by itself (owner's decision, 2026-12-27; `src/lib/classes/new-year.ts`).** Every running or paused student moves one class up: 7 → 8, 10 → SSC Model Test, 12 → HSC Model Test. This year's class takes the teachers, room and weekly routine of last year's same class. The student gets the **new class's fee** from January; a student with a special price keeps it; a month already paid is never priced again. If the new class has no fee, everybody keeps the old fee until it is set, and then only who still pays the old class's fee is changed. Classes left empty close. It runs from the nightly job and from opening the Classes page, never twice.
- **Class 9 or Class 10 next year? (owner, 2026-12-29; `new-year-choices.ts`, `NewYearAsk`).** From November a family may call a child who finished Class 8 "Class 9". So a student who came into a class in November or December is not moved on 1 January until the office has said the class: in the admission form (`newYearStays`), or for all of them at the top of the Classes page. "Stays" puts them in the same class of the new year at the fee they already pay; "up" moves them one class up like everybody else. Students who were here before November go up by themselves; the fold under each class can still keep one back (repeating a class). An answer given in January moves the student at once. The dashboard and next year's WhatsApp list say how many have no answer.
- **What the new year does not do.** Nobody leaves the Model Test batches by itself: when the exam season is over the site *asks* to close the batch. A class the center made itself stays. A student whose first month is January stays in the class they joined. If the site cannot tell the next class, nobody moves and "Do next" says so.
- **Taking a move back.** Each automatic move is listed on the Classes page (**Recent session moves**) with Undo for 7 days, all or nothing: it refuses when a payment, attendance, mark or edit came after it. An undone class is not moved again. Staff can still move a class by hand there.
- **Old exams keep their students.** The move writes on each exam of the old class who sat in it (`movedStudents`, `src/lib/exams/exam-roster.ts`), so December marks can be entered and published in January under the old class.
- **Classes page.** Only the running (and coming) year is listed. A year that is over leaves the list by itself on 1 January; its classes are behind one link (`?old=1`), with closed classes.
- **Special class.** **Add a special class** is only for something outside that list. A class whose Bangla and English names are of different classes shows a warning and cannot be saved until both names agree. An empty level is filled from the name.
- **Old batches.** A class with its shifts does the job of a batch, so nothing makes a new one. While old batches exist, Classes shows an **Old batches** link (`/admin/batches`: edit or close), the class dialog lets staff link them, and the teacher home shows them. With none, no screen mentions them.
- **Batches of a class.** The class dialog lists only the batches of that class and the ones without a class whose grade is that class. Batches without a class whose grade says nothing sit in a closed list below. A batch of another class is never offered.
- **Set up classes for a year (`/admin/classes?setup=1`).** This button shows only when a standard class of the year is missing, for example after one was deleted. The admin ticks what to add; classes that already exist are never created twice.
- **A linked class is the truth.** Trials never compare an old batch's saved grade, so an SSC batch keeps working after New Year. Old batches without a class show a **Link a class** link in the list.
- **One-time correction of old SSC/HSC visitors (Backup page, Super Admin only).** The old reader saved those visitors one class too low. The panel shows counts per batch, asks for a backup first, and changes only `Lead.classGroup`, only where it still holds the old wrong value. It disappears when nothing is left to correct. Nothing runs it automatically (`npm run test:lead:class-fix`).

## Visitor multi-day trials and direct student enrollment

- **What a trial is.** A visitor sits in the regular classroom for a few free days before admission. There is no special trial class. While the trial runs there is no fee, no due, no login and no automatic message; the visitor's own record holds the dates (`LeadTrial`, one for each visitor, 1–30 days, 3 by default).
- **Start (`/admin/leads/[id]/trial`).** **Start trial** is in the visitor list (row menu, and directly on a phone row) and on the visitor page. The class the visitor asked for is already chosen when exactly one running class fits; several fits are listed first, and with no fit staff pick any running class. Class and batch grades are never compared: the class staff choose is the truth. A batch is optional: a class with one running batch uses it by itself, a class with several asks. The next class dates are filled in (`nextClassDays`: the batch's weekdays, else the class routine's off days and holidays, else Friday off) and a tap changes any date. Rules live in `src/lib/leads/trial-program.ts`.
- **In the regular attendance screen.** The office roll and the teacher's roll show **Trial students** above the normal roll, from the first trial day until a week after the last one, with "Trial day 2 of 3". One tap on Present or Absent saves at once; a day nobody planned is added. Trial students are not counted in the roll, in `CenterAttendance`, in progress reports or in absence messages, and teachers never see a phone number there (`src/lib/leads/trial-roll.ts`, the same access rule as the roll).
- **Trial page.** One line for each date: present/absent, liked/not liked, comment; every tap saves. **Admit student** and **Not interested** are at the top. A last "did not like" shows a yellow hint and blocks nothing. The private family feedback link is under **More**: a random secret stored only as a hash, replaceable, valid for at least seven days after the last day, showing no phone number; it cannot set attendance or overwrite an answer.
- **Admit at any time.** Admission is possible on any day of the trial, with or without feedback, by an admin or by staff with Students write access. The student form opens filled in (names, guardian, phone, school, class, shift, fee, today's date) and says "Joining: Class 8 - 2026 - Batch A. Fee starts: December". A class of a later year starts in its own January. Optional boxes are under **More details**. The save is one transaction: student, one-time login, place in the regular batch, visitor *Admitted*, trial *Enrolled*, feedback link closed. The class on the form wins over the trial's class; a missing or unclear batch never stops an admission. Fees start only from the start month; trial days are never billed.
- **Admit without a trial.** **Admit now** on an untouched visitor (no trial, no admission form) opens the same form for an admin. Staff still need a running trial. The older **Convert to admission** path stays.
- **Not interested, and back again.** Every "not interested" door (visitor page, status menu, call list, edit form) asks for a reason while a trial runs and closes the visitor and the trial together. Setting *Admitted* by hand is refused while a trial runs and points to Admit. **Open trial again** keeps the old days and adds the next three class dates.
- **The old one-off system is gone (2026-12-23).** Trial slots (`/admin/slots`), trial bookings (`/admin/bookings`) and portal invoices (`/admin/fees`) were removed from the app: pages, actions, models and Recycle Bin kinds. Their old rows stay in the `slots`, `trialbookings`, `feeinvoices` and `feepayments` collections and nothing reads or deletes them. A visitor who already had a one-off booking keeps that mark.
- **Overview.** *Trial students* lists who is **In class today**, then whose last day is over (**Decision needed**), each with Open and Admit, and no phone number.
- Tests: `npm run test:lead:trial:db` (start, decline, reopen, the real admission action, the attendance panel), `tests/lead-trial.test.ts`.
- **Send on WhatsApp.** An open trial with days left has a WhatsApp button. It opens the family's chat with a ready message (name, class, dates, time, room); staff press send themselves. It is hidden for "Do not contact". The app sends nothing.

## Fast visitor entry and sheet import

- **Order.** Quick add and the front-desk form ask phone, name, class and school, then tap buttons for shift, group (only class 9 and above, SSC and HSC) and version. Only name and phone are required. When a number is merged into a visitor already on file, the three answers fill empty places only.
- **Who has this number.** A complete number in quick add is looked up once (`lookUpFamily`, `src/lib/leads/phone-family.ts`): known visitors with **Open** and **Add brother or sister** (copies guardian name and school only), and known students for a user who may see students. The number is posted, never in the URL. It never blocks saving; the duplicate question stays.
- **Several numbers, and which has WhatsApp.** New visitor and Edit have a **+ Another number** button; every number has its own WhatsApp tick. WhatsApp buttons use a ticked number first. Merging two visitors keeps both sets of numbers and ticks (`npm run test:lead:dup`).
- **Next step.** After a save: **Start trial**, **Admit now** (admins) and **Add another**. The cursor is already in the phone box.
- **Shifts.** Visitors and teacher CVs have the same four shifts and Any. "Day" in a sheet is no longer read as morning. Rows saved earlier are not changed; a "Day" search for teachers also finds CVs saved as any time.
- **The owner's sheets.** Every column of the visitor sheet and the CV sheet is known. "Follow-up Status" words are read into a status and always kept in the note; "Completed / Batch Ended" is shown as a question. The CV sheet's "Selection" is kept in the note, never guessed into a status.
- **Call and WhatsApp links** of visitors and teacher CVs use country code 880 (`tel:+8801…`, `wa.me/8801…`). Before, the zero was missing and the call could not connect.

## Admin menu, class page and student page

- **Eight sections, in the order of a day at the desk (`src/components/admin/nav-items.ts`).** Today · Visitors · Students · Classes · Exams · Money · Messages · Website and settings. The first screen of a section is its main screen. Rarely used screens sit in four folds: money reports, website content, learning content, and maintenance.
- **Top bar on every page.** One box finds students, exams and screens (`Ctrl/⌘+K`, `[data-open-finder]`). *+ New* opens the things the desk starts most: student, fee, visitor, attendance, exam, notice, PDF, SMS (`src/lib/admin/quick-actions.ts`, only what the role may do).
- **Class page (`/admin/classes/[id]`).** Everything about one class in one place. The header shows the name, shift, year and teachers; the strip below shows students, today's attendance, the monthly fee, how many owe and the total due. Tabs (`?tab=`): students, attendance, routine, exams, notices, files, fees. The small number tiles jump to another class and stay on the same tab. *New student* opens the admission box with this class chosen. The old address `/admin/students/classes/[id]` redirects here.
- **Student page (`/admin/students/[id]`).** The same header: name, ID, the class as a link, status, and Collect fee, Call, SMS, Edit. Transfer, fee change, ID card, certificate and Remove are under *More*. The strip shows due now, monthly fee, attendance this month and the last exam (`src/lib/center/student-glance.ts`; the due amount is the due list's own). Edit is a box over the page (`?edit=1`). Someone without fee access sees no amounts.
- **Classes board (`/admin/classes`).** Small cards; the whole card opens the class. A class with students and no fee is marked.
- **Today (`/admin`).** What to do next, the four numbers, then today's classes, due calls, exams and visitor calls. The fee line of the year comes after the day's work.
- **Grouping is presentation, permission is not.** `permitted()` returns the exact same answer for every pre-existing key as before the regroup (`tests/nav-groups.test.ts` holds a frozen per-role set). `leadSchedules` joined as admin/superadmin only because `/admin/leads/schedules` spends SMS credit later and is gated by `requireAdminPage()`. Sections with fewer than `FOLD_MIN_ITEMS` (6) visible doors flatten their folds so narrow roles (`content_editor`, `exam_manager`) never hunt inside a fold.
- **Data-driven sub-folds.** `NAV_FOLDS` in `nav-items.ts` replaces the hardcoded `EXAM_FOLD` array. Both expanded groups and rail flyouts render through one `renderGroupItems`, interleaving folds in item order. A fold opens automatically when it holds the active page or during search; Pin stars, per-item counts and a folded count badge (summing waiting items such as today's follow-ups) are preserved. Legacy `.admin-exams` class hooks remain on `<details data-fold="...">` so existing styles apply unchanged.
- **Persistent local tab bars (`src/lib/admin/section-nav.ts` + `src/components/admin/section-tabs.tsx`).** Seven families — `visitors`, `students`, `classes`, `exams`, `finance`, `reports`, `learning` — render the same `<AdminSectionTabs>` strip above the page heading whenever the role may open at least two doors. `activeTabKey` uses the sidebar's exact deepest-path + query rule (`/admin/leads?followUp=today` lights Follow-ups, not Visitors). Each tab declares its destination page's guard roles, so no tab ever offers a door that would bounce or 404 the current role (e.g. staff never see Call schedules, Lecture sheets or Practice tests in a tab bar).
- **Create where you list (legacy `/admin/academics` hub retired).**
  - `/admin/batches` holds old batches only (see *Old batches*). `/admin/batches?view=portal-exams` returns there.
  - `/admin/accounts?new=1` opens the parent login form in a box; All / Students / Parents tabs filter the table (`?role=`; `role=teacher` goes to the Teachers page).
  - `/admin/academics` now redirects in the reader's locale to `/admin/classes` (`redirect({href:'/admin/classes',locale})`).
- **Class links & legacy list.** `/admin/classes` fixes its misleading breadcrumb to `← Students` (naming its destination) and adds `RowControls` (Archive / Delete) inside each card's More fold. Archived-class edit buttons, routine empty-state "Create class" buttons and Students → More all point to `/admin/classes`. `/admin/students/classes` stays reachable as an **unlinked** legacy URL: it holds the frozen inline `CenterClassEdit` teacher-scope / shift-backfill panel (R5/F-04/F-08) and staff's class-archive access (`getArchiver`), and signposts admins to `/admin/classes`.
- **Guards.** `npm run test:ux-g:ia` runs `nav-groups.test.ts`, `sidebar-rail.test.ts`, `admin-nav-results.test.ts` (previously failing against `nav-groups`; reconciled) and `admin-section-tabs.test.ts` (also in `test:unit:core`). Styles live at the end of `src/styles/admin/workspace-ux.css` (44px targets, horizontal scroll within the workspace, zero hover lift/transition).
- **WhatsApp groups (Messages → WhatsApp groups, `/admin/whatsapp`, `WhatsappGroups`).** One row for every class and shift of a year. In
  December the page opens on next year: students are put where 1 January will put them (`whatsappBoard`, the rules of `runNewYear`), so the
  groups can be made before the first class. If the class they move up to is not open, the page says so and opens it (`openClassAt`); before,
  they stood under a second row of their old class. **Each row is made in three steps:** copy the name and make an empty group in WhatsApp,
  paste its link, then *Send to …* one person at a time. That button opens the person's own chat with the invitation written
  (`whatsappChat`; nobody has to be saved in the phone) and remembers who got it (`whatsappShifts.invited`), so a student who joins later is
  the only one left; a new link starts again. The other way, a contacts file, is folded at the bottom: it holds every number once, each name
  starting with the search word of its group (`DCC-8-M-27`: Class 8, morning, 2027), and works only after the file is saved in the phone. A pasted invite link saves itself (`CenterClassGroup.whatsappShifts`; an older `whatsappLink` still counts for the whole
  class); a link that another group already has is refused. **Class 9 and up** have a tick *a separate group for each department*
  (`whatsappByGroup`): Science, Commerce and Arts then get one group in every shift, from the student's own department (`DCC-9-SCI-M-27`).
  In December the page opens on next year: each row says which class its students are in now, and a class card of next year says how many come on 1 January (`newYearArrivals`).
  A pencil changes a group's name (`whatsappShifts.name`), which is then used on the list, the poster, the notification and the join button.
  From then on it is automatic: families get one free phone notification
  (`runWhatsappInvites`, when a link is saved and every morning) and a join button on their portal home (`ClassGroupJoin`), also after a change
  of shift or class. *QR posters* prints one poster per group (`src/lib/qr.ts`, no package). *Send a message* opens WhatsApp with a ready
  text or a class notice; published class notices have the same button. The desk marks numbers *has it / no*
  (`CenterStudent.hasWhatsapp` / `noWhatsapp`). WhatsApp gives no website a way to make a normal group, add people to it or write in it, so
  those taps stay on the phone; the site sends no WhatsApp message and no SMS here. Tests: `test:class-whatsapp`, `test:new-year:db`,
  `test:teacher-visitors:browser`.
- **Visitor calls for a teacher (`/teacher/visitors`).** Opens with the personal permission *Visitors and calls* (Website and settings →
  People and access → Permissions; read = see numbers, write = also save results and notes), or by itself while the teacher has an open
  assigned task of the type *Visitor*. A level chosen by hand is never widened by a task. The page lists
  today's calls and every open visitor, with each number printed. Staff always have the visitors screens. Every read and write checks
  again (`src/lib/leads/visitor-teachers.ts`, `src/lib/portal/teacher-visitor-access.ts`). The desk's "Call today" list prints the numbers too.

## Do-next lists, morning SMS and the installable dashboard (UX-H6)

- **Admin "Do next" (`TodayBriefing`).** One white card under the greeting: a tinted icon per task, the sentence, a red *Urgent* / amber *Needs a look* tag only when the line is not routine, and a chevron; rows split by hairlines; the header shows how many tasks are waiting. The greeting no longer prints its own "no urgent work today" line, which contradicted the list. Ranking and wording are unchanged (`buildBriefing`, `src/lib/admin/briefing.ts`). Styles: `.brf*` in `src/styles/refresh/base.css` (shared with the portals).
- **Student and parent homes.** `buildFamilyBriefing`: months of monthly fee owed (the parent home has its own fee card instead), homework still to hand in (`homeworkToHandIn`) and exams in the next 7 days, read by `familyBriefingData` (`src/lib/portal/family-briefing.ts`) through `portalResultStudents` and the same ledger engine as the office statement (`loadStudentStatement`, read only). A failed read shows no card rather than a false "all caught up".
- **Family fee page.** `/dashboard/fees` and `/parent/fees` now show a *Monthly fees* card under the heading: each linked child, the amount due and the months, or *Nothing due*, with "contact the office if this looks wrong". Before this, families could not see centre dues anywhere.
- **Task chips are links.** On `/admin/tasks` the overdue/due chips open the open-tasks tab and the waiting-check/blocked chips open their tabs; on the dashboard's tasks tab the three counts do the same.
- **Owner's morning SMS (off by default).** SMS → settings: tick *Text me a summary of the day every morning* and enter the number. The daily job (01:00 Dhaka) builds the same ranked list as the dashboard into one plain-English message of at most 160 characters (one SMS unit; lower lines fold into "+N more"), queues it through the normal send path so quiet hours hold it until the 07:05 flush, and uses a per-day request id so a re-run never sends a second copy. With the box unticked, or no number, nothing is sent. `runMorningSummary` (`src/lib/admin/morning-summary.ts`); text `morningSummaryText`; tests in `tests/briefing.test.ts` and `tests/sms-dialog.integration.ts`.
- **Install as an app (phones).** On a phone, admin pages show *Install app* in the top bar. Android/Chrome opens the browser's install prompt; iPhone Safari shows the two taps (Share → Add to Home Screen). The admin pages use their own manifest (`public/admin.webmanifest`, `start_url` `/bn/admin`), so the home-screen icon opens the dashboard full-screen; the public site keeps `src/app/manifest.ts`. The button hides when already installed.
- **Production basics.** `GET /api/health` (200/503 with a database ping) for an uptime monitor; `src/app/global-error.tsx` (bilingual, inline-styled) for a root-layout failure; a Content-Security-Policy in `next.config.ts`; Sentry error reporting (`src/instrumentation.ts`, `src/instrumentation-client.ts`, `useReportError` in every error screen), off until a DSN is set. Setup: `docs/DEPLOYMENT.md` §2 and §8b.

## Collect fee: start from who owes (2026-12-17)

- **The list.** `/admin/students/collect` with no student open and nothing typed shows **Students with dues (N)** with the total owed, every student the dues engine says owes (`liveCollectList` in `src/lib/center/dues-query.ts` runs the same `liveClassDues` as the Dues screen, class by class, so the two never disagree). Each row: name, class, student ID, months owed from the oldest, amount. A class filter appears when more than one class owes. A class the engine refuses is skipped and the list says so (use search for those students).
- **One tap to collect.** Tapping a row opens the student on the oldest owed month's year with that month **already ticked at what it owes**; the cursor lands in the receipt box. Type the receipt number, press Enter. Every chip can still be changed before saving; the save path (`collectCenterCash`) is unchanged.
- **Filter the list.** A box in the list's header narrows it by name (Bangla or English), student ID or guardian phone; Bangla digits work (`matchesDue`). It is separate from the main search box, which is unchanged.
- **Next receipt suggested.** After a save, this device remembers the receipt number (`localStorage`, key `diction-center-last-receipt`). Opening the next student fills the receipt box with the number after it, same width (`nextReceipt`: 0099 → 0100), already selected: Enter accepts it, typing replaces it. Nothing saves without the operator pressing Enter. Each desk counts its own book.
- **Search is unchanged.** Picking a student from search ticks nothing, exactly as before. After a save, *Next student* reloads the list so the paid student drops off or shows less.
- Read-only action `collectDueStudents` (`payments` read permission). Test: `tests/collect-list.test.ts` (in `npm test`).

### Repeat the last monthly amount (speed idea #5)

With a student open on **Collect fee**, **Same as last time** is offered only if the student is active, has an unpaid month, and has a valid monthly payment line. It uses the most recently recorded valid monthly line's **face amount, before any discount**, even if that differs from the month currently owed. It selects the **oldest outstanding month**, including one in a previous year; if none is overdue but the current month is unpaid, it selects the current month. The desk shows the current outstanding amount and explicitly warns when the two amounts differ. Nothing is saved by clicking the shortcut: the operator reviews the month, amount and receipt and uses the existing Save action. Extra fees, discounts, notes and voided lines are never copied. A paused student has no shortcut. No fee calculation or payment write rule is changed. Pure selection tests: `tests/collect-list.test.ts`.

## Name suggestions

School fields offer an instant local list (also on the public admission form). Staff-only school fields additionally load previously saved, live school names once per page visit; the CV form does the same for departments, universities and current institutes. Any new name remains valid free text; keyboard arrows, Enter and Escape operate the suggestion list without delaying ordinary form submission. Public forms never load names from private records.

## Sibling discount (suggested) (roadmap #10)

- **Off by default.** An admin sets the sibling discount on the collect screen (`/admin/students/collect`, settings fold beside the due day): a whole percent from 0 to 50. The change is logged (`center.sibling-discount`). Staff cannot change it.
- When the student being collected has another current student (active or on hold) on the same guardian number, the screen shows: "Sibling rule: N other student(s) on this guardian number, P% → suggested discount Tk X", with **Use it**. X is P% of each monthly line being collected, each rounded **down** to whole taka, summed.
- The suggestion is never applied by itself. Clicking **Use it** only fills the existing Discount box; the operator can change it. The receipt is then saved exactly as any discounted receipt already was (the `discount` field on the first monthly line; cash = amount − discount).
- If the suggestion would be refused by the existing rule (a discount must be less than the first monthly line), it is shown without the button and the operator is told to use separate receipts.
- Past payments, the fee engine, dues and every report are unchanged; the money write path (`src/actions/center-cash.ts`) does not know the rule.
- **Not built:** merit and staff-child discounts. They need the owner's answers (who qualifies, percent or fixed, stacking, from which month, who may grant).
- Test: `npm run test:discount:db`.

## AI drafting helper (roadmap #47)

- On `/admin/portal-notices`, admins open **Draft with AI**, choose notice or SMS and the language, describe the topic, and get a draft in an editable box with a Copy button. Nothing is saved or sent from it; the page reminds them to check every date, fee and name.
- Off by default. It needs the existing AI settings (Gemini free tier, see `docs/SETUP.md`) **and** `AI_HELPERS_ENABLED=true`. `AI_HELPERS_DAILY_CAP` (default 30) limits drafts per Dhaka day for the whole centre; the count is kept in MongoDB and holds under concurrent requests. Each admin is also limited to 10 drafts per 10 minutes.
- Phone numbers and e-mail addresses are replaced with `[number]` / `[email]` before the text leaves the server. The prompt tells the model to leave blanks rather than invent dates, fees or numbers.
- Only the first helper from the roadmap list (draft text) is built; visitor-note summaries and exam explanations are not.
- Test: `npm run test:ai-helpers:db` (no real API call).

## Teacher voice notes (roadmap #48)

- Teachers open **Voice notes** from the teacher home (`/teacher/voice-notes`), pick one of their own students, record (stops by itself at 60 seconds), listen back, and send.
- `POST /api/teacher/voice-notes`: teacher login, same origin, 20 per 10 minutes, at most 1.5 MB, audio types only, the student must be active in one of the teacher's classes. The file goes to Cloudinary (`dictioncoaching/voice-notes`, resource type `video`); if Cloudinary's measured length is over 62 seconds the upload is destroyed and refused. Without Cloudinary keys the page says voice notes are not set up.
- Parents open **Teachers' voice notes** from the parent home (`/parent/voice-notes`) and hear notes about their own children only. Parents who turned on notifications get a free web push; no SMS.
- A teacher can remove their own note: Recycle Bin (kind `voiceNote`); the purge destroys the Cloudinary audio.
- `Permissions-Policy` now allows `microphone=(self)` (the site only, no embedded page).
- Cost: a 60-second note at 32 kbps is about 240 KB, so the Cloudinary free tier holds thousands. The URL is unguessable but not signed.
- Test: `npm run test:voice-notes:db`.

## Parent's corner videos (roadmap #52)

- Staff and admins manage `/admin/parent-videos` (menu: Communication ▸ Parent videos, same roles as portal notices): title, YouTube link, short note, order, show/hide. Only the 11-character video id is stored; any other link is refused. Nothing is uploaded, so it costs nothing.
- Parents open **Parent's corner** from the parent home (`/parent/videos`). Videos are embedded from `youtube-nocookie.com`, which the CSP `frame-src` already allowed.
- Delete (admins) sends a video to the Recycle Bin (kind `parentVideo`); Hide keeps it but takes it off the parent page.
- Test: `npm run test:parent-videos:db`.

## Alumni wall (roadmap #34)

- Admins manage entries at `/admin/alumni` (menu: Website ▸ Alumni wall, admin and super admin only, same as achievements): name, batch year, where they are now, an optional quote, a photo (the same Cloudinary uploader as faculty), order.
- **Consent rule:** "Show on the public page" stays disabled until "Consent recorded" is ticked, and the server refuses a published entry without consent.
- The public page `/alumni` shows published entries with consent only, newest batch first. It is in the sitemap.
- Delete sends an entry to the Recycle Bin (kind `alumni`), which refreshes the public page.
- Kept separate from Achievements: those are generated image cards with their own consent workflow; an alumni entry is a simple profile.
- Test: `npm run test:alumni:db`.

## Class landing pages (roadmap #27)

- `/{locale}/courses/class-N` (N = 4–12) shows that class's published courses (schedule, fee, seats left) with buttons for a free trial class and admission.
- The page exists only while at least one published course has that grade, so the owner turns a page on or off by publishing or unpublishing courses in `/admin/courses`. Other URLs are 404.
- Metadata: title, description, canonical and bn/en alternates. JSON-LD: an `ItemList` of `Course` items (`src/lib/content/class-pages.ts`).
- The sitemap lists every live class page. Saving a course refreshes the pages; otherwise they are at most ten minutes old.
- Season pages ("SSC 2027 batch") are not built: courses carry no season field yet.
- Test: `tests/class-pages.test.ts` (in `npm test`).

## Online test → visitor (roadmap #25)

- Every published practice test (`/practice-tests/<slug>`) works as a free admission test. After the result, the taker sees **Want a teacher to call you?** with name and phone (both required).
- `POST /api/practice-tests/<slug>/lead`: same-origin only, 5 per 10 minutes per IP, 4 KB body, Zod-checked. The score is computed again on the server from the stored answer key; the browser never sends a score and never receives the key before submitting.
- A new number becomes one visitor with source `other`, the test's grade as class, and a note "Online test: <title> — score x/y". A number already on file gets that note on the existing visitor instead . No SMS is sent.
- Notes from the website have no staff author.
- Test: `npm run test:practice-lead:db`.

## Referrals (roadmap #24)

- A visitor (lead) has an optional **Referred by**: a phone (stored as 01XXXXXXXXX) or a centre student ID (upper case). Anything else is dropped, not stored (`src/lib/leads/referral.ts`).
- Staff fill it in the quick-add panel (under more fields); the separate desk check-in form (#23) was removed on 2027-01-01 as a duplicate of it, and `/admin/leads/check-in` opens **New visitor**.
- `/admin/leads/referrals` (same guard as the funnel, linked from the funnel page) lists each referrer, the student it matches, visitors sent, and how many were admitted (same admitted evidence as the funnel).
- Counts only. A reward that touches fees waits for the owner's discount rules (#10).
- Tests: `tests/referral.test.ts` (in `npm test`), `npm run test:referral:db`.

## Parent–teacher meetings (roadmap #21)

- A teacher opens meeting times on `/teacher/meetings` (Dhaka date and time, 5–120 minutes, optional place or call link) and sees who booked each. Removing a time sends it to the Recycle Bin (kind `meeting`).
- A parent opens `/parent/meetings` (link on the parent home). For each linked child they see future free times of that child's class teachers, and book one. Booking is one atomic update on a free slot, so two parents can never hold the same time; the loser sees "someone booked that time just now".
- A parent can cancel their own future booking; the time opens again for others.
- No SMS is sent. The teacher gets a free push when a parent books or cancels; the parent gets one when the teacher removes a booked future time. Model `CenterMeeting`; logic in `src/lib/meetings/data.ts`; writes in `src/actions/meetings.ts`.
- Test: `npm run test:meetings:db`.

## Homework (roadmap #13)

Teachers open Homework from their portal home (`/teacher/homework`): pick one of the classes they take
(the same class list as exams), give a title, optional details, a due date and an optional https link.
Each homework has a class list where the teacher ticks who handed it in (`/teacher/homework/[id]`).
Remove sends it to the recycle bin (the office can restore it for 30 days). Students
(`/dashboard/homework`, shortcut on the home) and parents (`/parent/homework`, one list per child) see
their class's work due from two weeks ago onward, soonest first, marked "Handed in" when ticked. A
teacher can never post to, tick or remove another class's homework. No SMS is sent; families with
notifications on get a free push (see "Automatic messages and work").
Code: `src/lib/homework/data.ts`, `src/actions/homework.ts`, model `CenterHomework`.

## Admission → student in one click (roadmap #3)

On `/admin/admissions/[id]` an open admission (pending, contacted or approved) shows **Enrol as student**
(admins only). It opens `/admin/students?new=1&admission=<id>` with the child's name, guardian, number
and school filled in; the operator still chooses the class, fee and start month. Saving creates the
student, the login and the admission's `enrolled` status in **one transaction** and logs
`admission.enrol`; an admission already enrolled or rejected cannot be opened or claimed again, so one
form never becomes two students. "Add another" is hidden on this path for the same reason. Proven by
`tests/student-account.test.ts` (contract) and an end-to-end browser run in test mode.

## Daily class roll call (roadmap #2)

`/admin/students/attendance` (admin, super admin, staff; *Students ▸ Attendance*) and `/teacher/attendance`
(a teacher, only the classes they teach) take one roll per class per day for `CenterStudent` classes:
**Present / Absent / Late** per student, **Mark all present** for a normal day. On-hold students are listed
but not markable; only active students of that class are accepted. The office may correct up to 62 days
back, a teacher 7; the future never. Two people saving the same class at once cannot overwrite each other
(revision check; the second is told to reload). Every save is logged as `attendance.roll`. Rolls are
corrected, never deleted. Student Progress (`/admin/students/progress`, `/teacher/progress`) fills
*days held* and *days attended* from the month's rolls when the month has no saved draft, and says so; late
counts as attended. Code: `src/models/CenterAttendance.ts`, `src/lib/attendance/{rules,data}.ts`,
`src/actions/center-attendance.ts`, `src/components/attendance/*`. Tests: `npm run test:attendance`
(in `npm test`), `npm run test:attendance:db`, plus a browser run in test mode. Not yet: parent alerts
for an absence (waits for free web push, roadmap #1).

## Student progress from the daily records

- **The card (`ProgressLive`, `src/lib/progress/{live,live-rules}.ts`).** The student page (*Progress*), the student portal and the parent portal show in one sentence whether the student does better, the same or worse than the month before, what moved, and the last six months. It reads the roll, published exams, checked homework and the teacher's four ratings, so nobody has to publish a report first.
- **Honest numbers.** Weights are those of the monthly report (exams 30, attendance 25, homework 15, class work 30). Missing information is never zero. A rated month uses the teacher's homework rating, like the report; other months use the homework handed in, and the two are never compared. Two months are compared only in the areas both have. A family never sees an unpublished rating or exam.
- **A whole class at once (`QuickReview`, `writeClassProgress`).** The monthly review opens with one line per student: attendance, exams and homework are filled in, four boxes are left. *Give everyone the same* and *Use last month's ratings* fill only empty boxes. **Save and publish** sends the complete reports that were never published; the rest are counted and named as left. A correction of a published report still needs its reason, on the student's own form below. Attendance may stay empty only when the class took no roll that month. No message is sent.
- Tests: `npm run test:progress:live`, `npm run test:progress:browser`.

## Class routine: days off and the routine maker

- **A class without shifts has a week too.** Its routine and its days off are saved for the whole class (`WHOLE_CLASS`); before, *Weekly off* did nothing there. When the class gets its first shift, that shift takes the week over.
- **Day off for every class.** On the master routine, one press closes a weekday (or one date on the daily page) in every class, and can be opened again.
- **Routine of the whole centre (`/admin/routine/auto`, `RoutineCentre`).** The office chooses one teacher for each subject of a class; one choice fills every shift. One press then makes every ticked class's week at once, by the centre's own sheet: three periods of 50 minutes in a row, a weekly exam day and day off for each shift, and Saturday (from Class 8 also Friday) as one joint class of all shifts at its own start time. From Class 9 each department has its own week. Times, periods, subjects, rooms, days and "this teacher cannot come" are all changeable, are kept on the class (`routinePlan`) and on the teacher (`offTimes`), and go along on 1 January.
  - No teacher is ever placed in two classes at the same time, joint classes included. A period nobody can take stays without a teacher and is listed with the people who are free. Two classes wanting one room is a warning.
  - Before saving, two taps change the places of two periods, and *Another arrangement* tries again. Saving goes class by class; the periods it replaces stay in the bin for thirty days.
  - A period can be for one department (`group`); students see only their own department's periods.
  - Code: `centre-plan.ts` (the defaults from the sheet), `centre-solver.ts` (the search), `centre-week.ts` (reading and saving) in `src/lib/routine/`. Tests: `npm run test:r9:maker`, `tests/routine-centre-browser.integration.ts`.
- **The week from Google Sheets (`/admin/routine/sheet`, owner's request, 2027-01-01).** The office makes its routine in a spreadsheet, with the classes side by side. The page gives a script with a token of its own; pasted once into the sheet (Extensions, Apps Script, run `start`), it writes a *Routine* tab with the routine of today and a *Names* tab (short names of teachers and subjects, editable).
  - One table for each class, shift and department: heading, room, times, seven days. A box is `Math (Z.M)`, with its own time `Math (Z.M) 9:30` or room `Math (Z.M) #1201` when they differ; `Exam` makes an exam day; an empty day is a day off. The headings of the 2026 sheets (`Class-9 (Day) BS`) are understood too.
  - After every change the sheet asks the website to check it: a teacher or room in two places at once turns red, anything not understood turns yellow, and a note says why. Rough tabs are never read.
  - *Send to the website* leaves a draft. The page shows the mistakes, the clashes and every lesson that goes or comes; **Start this routine** writes only the days that differ, all or none. A mistake blocks the start; a clash is a warning. A class, shift, department or weekday without a table stays as it is. Lessons that leave go to the day's bin, and each day gets a history line.
  - The token can read the routine and leave a draft, never change the routine. Only its hash is stored, and a new script ends the old one. Google must reach the site, so it does not work with a localhost address.
  - Code: `src/lib/routine/{sheet-grid,sheet,sheet-script}.ts`, `src/app/api/routine-sheet/route.ts`, `src/models/RoutineSheet.ts`. Test: `npm run test:r9:sheet`.
- **Routine on paper (`/admin/routine/print`).** One small sheet for each shift and department, four on an A4 page.
- **Busy teachers.** The teacher menu of a period says which class has the person at that time.
- Tests: `npm run test:r9:maker`, `npm run test:r9:daytype`.

## Teachers paid by the class

For guest teachers who come for one class and are paid for it (owner's request, 2027-01-01). Admin page `/admin/teacher-pay` with three tabs: today, accounts, QR and rules. Teacher page `/teacher/class-time`.

- **Count.** One QR stays on the wall, printed once. The teacher scans it with the phone's camera, signs in the first time, and taps *Class started* and later *Class ended*. The server's clock is used, never the phone's. The class comes from the weekly routine, so the routine must name the teacher; a class outside it is saved as an extra class and waits for an admin.
- **Is the phone at the centre?** Two checks: the phone's public internet address must be the centre's, and its location must be within the set distance. An office computer marked once in *QR and rules* reports the centre's address by itself every 5 minutes while an admin page is open (`/api/centre-network`), so a router that gets a new address needs no work. If it has been silent for 20 minutes, the location alone decides. A scan that does not match is still saved and waits for an admin. Only the distance is kept, never where the phone was.
- **Pay.** Each teacher has a rate for a class and, if wanted, another for a long one; the class keeps the rate of its own day. On time, taught in full and at the right place: ready to pay by itself. Late, short, no end, wrong place, extra or too many late in a row: an admin chooses full, half, none or an amount. Every time, amount and note can be edited, with who changed what. All rules are in `src/lib/teacher-pay/rules.ts`.
- **Payment and proof.** Paying writes an expense too, so reports stay right. The teacher signs on the office screen, from their own login, or on the printed sheet (`/admin/teacher-pay/print`). A paid class is locked; cancelling the payment cancels its expense and opens the classes again. That expense cannot be cancelled from the expense list. Nothing is deleted, only voided with a reason.
- **QR on a screen.** `/admin/teacher-pay/screen` shows a QR that changes by itself, for a monitor or tablet later. It needs no internet address check.
- **Who.** Admins; staff only with the *Teacher classes and pay* permission.
- **Limits.** A phone can fake its location, and a few internet companies give two devices on one router different addresses: then switch the Wi-Fi check off in the rules.
- Tests: `npm run test:teacher-pay`, `test:teacher-pay:db`, `tests/teacher-pay-browser.integration.ts` (attached).

## Free phone notifications (roadmap #1)

Web push, at no cost per message (no SMS balance is used). Off until the three VAPID settings exist
(`docs/DEPLOYMENT.md` §2, §8c). Parent, student and teacher home pages then show *Notifications on this
phone*; the browser asks for permission only when the person taps **Turn on**, and **Turn off** switches
that phone off. A blocked or unsupported browser gets a plain explanation (iPhone: add to Home Screen
first) instead of a dead button. Each phone is stored once (`PushSubscription`: user, browser address,
language); it moves to whoever signs in on it, and a phone the push service reports gone is switched off,
never deleted. **Sent today:** a parent gets one alert, in their phone's language, when their child is newly
marked absent on *today's* roll call; corrections of older days and re-saving the same roll send nothing.
Parents are matched by the child's guardian or alternate number. Sending happens after the roll-call reply
(`after()`), so a slow push service never slows the roll call, and a push failure never fails the save.
Code: `src/lib/push/{rules,send}.ts`, `src/actions/push.ts`, `src/components/push/*`,
`src/lib/attendance/notify.ts`, `public/sw.js` (`push`, `notificationclick`). Tests: `npm run test:push`
(in `npm test`) and `npm run test:push:db` (push service stubbed, no network).

## Automatic messages and work

All free web push, never SMS, and only to people who tapped **Turn on**. Each automatic message is claimed in
`PushLedger`, so a second run repeats nothing. One that fails never stops the others or the save that caused it.

| When | Who | What |
| --- | --- | --- |
| 07:05, the day before | student, parents | tomorrow's exams in one message; not for a student left out of the exam or with no subject in it |
| at once | student, parents | new homework |
| 07:05, the day before | student, parents | homework due tomorrow, if the teacher has not ticked it |
| 07:05, the next morning | student, parents | fee received: taka after discount, receipt number, date. Waiting a night lets a wrong receipt be undone first; voided lines are left out, and a receipt dated more than a week ago is silent |
| at once | the students and parents of the class and shift | a published class notice |
| at once | teacher / parent | meeting booked or cancelled / booked time removed |
| 07:05 | teachers, office | their own *To do today* list; nothing when it is empty |
| at once | super admin, admin, front desk | admission request, trial request, message, call request (parent or online test). No name or number in the text |

**To do today** also shows missed roll calls (teacher: own classes), and for the office the parents who want a call,
new admission requests and unread messages. **Do next** (owner and admin) also shows parents who want a call, booked
calls for today or earlier, missed roll calls, students at risk and, for super admins, automatic jobs that failed.
A *missed roll* is one of the last three days on which the class took a roll one or two weeks earlier on the same
weekday, is not off or on holiday, and has no roll (`missedRolls` in `src/lib/attendance/rules.ts`).

**Automatic cloud backup and old records** (super admin, `/admin/backup`; how to run it: `docs/OPERATIONS.md` §1–2).
`src/lib/cloud/` sends sealed files to the owner's Google Drive (a small Apps Script of their own, `drive-script.ts`) or
to Cloudinary (`store.ts`); `files.ts` copies PDFs and pictures and, from 70% full, drops the database's own bytes;
`backup.ts` takes the weekly full copy; `archive.ts` moves old roll calls and homework and keeps a student who left.
Every route that serves a stored file reads it through `storedFile()`. `/admin/students/removed` lists **old students**
whose record is only in the cloud: open one to read fees, results, attendance and homework, bring the record back (it
returns as a removed student, then the usual restore form works), or, super admin only, delete the last copy.
Money and results never leave the database. Tests: `tests/cloud-store.test.ts` (in `test:unit:core`), `npm run test:cloud:db`.

**Automatic work** (super admin, `/admin/backup`): each scheduled job writes a `JobRun` when it starts and when it
ends (kept 90 days), with the names of the steps that failed. States: fine, running, some parts failed, stopped
halfway, did not run on time (26 hours), has not run yet. A failure reaches the super admins' phones, and the night
job and the morning job each notice when the other is missing. The same page shows how many parents, students,
teachers and office people have notifications on.

Code: `src/lib/push/{family,morning,portal,office}.ts`, `src/lib/admin/{job-runs,job-health,office-waiting}.ts`,
`src/lib/attendance/follow-up.ts`. Tests: `npm run test:push:db`, `npm run test:automation:db`,
`tests/job-health.test.ts`, `tests/attendance-rules.test.ts`.

## Portals install as phone apps (roadmap #18)

Parent (`/parent`), student (`/dashboard`) and teacher (`/teacher`) pages each link their own manifest
(`public/{parent,student,teacher}.webmanifest`), so *Add to Home Screen* gives an app that opens on that
portal's home, not the public site. On phones a dismissible banner offers it (Android: the browser's install
prompt; iPhone: the two taps). On an iPhone this is also what makes notifications (#1) possible. The banner
is the admin's `InstallAppButton` with the `portalInstall` texts. Test: `npm run test:push`.

## Weekly family summary by push (roadmap #19)

Fridays at 07:05 Dhaka (`/api/admin/jobs/sms-flush`, after the SMS work) `runWeeklySummary`
(`src/lib/push/weekly.ts`) sends each student and parent with a phone switched on one free push per linked
child, for example *Rafi: this week — Present 4 of 5 class days (1 absent) · Months of fees due: 2 · Exams in
the next 7 days: 1*, in the phone's language and digits. Fees are read through the office ledger engine
(`familyBriefingData`), never recalculated; a statement that cannot be read is left out rather than shown as
0. Each person is claimed in `PushLedger` (`weekly:<ISO week>:<user>`, expires after 400 days) before
sending, so a re-run never repeats it. Off with push itself (no VAPID keys); never SMS. Tests:
`tests/push-rules.test.ts`, `tests/push.integration.ts`.

## Birthday wishes by push (roadmap #51)

Students now have an optional **date of birth** (`CenterStudent.dob`, `YYYY-MM-DD` or empty) on the add
and edit forms; *Enrol as student* fills it from the online admission. A date in the future or one that does
not exist is refused, and an edit that never showed the field cannot clear it. Each morning at 07:05
(`/api/admin/jobs/sms-flush`), `runBirthdays` (`src/lib/push/birthday.ts`) sends a free push to every active
student whose birthday is today, to their own login and to their parents, once per person per year
(`PushLedger`); 29 February birthdays are wished on 28 February in other years. Off with push itself; never
SMS. Tests: `tests/push-rules.test.ts`, `tests/push.integration.ts`.

## Class notices and class PDFs

- **Who gets it.** One class, and if wanted one shift. Students of it and their parents read it in the portal;
  parents and students with notifications on also get a free push. No SMS is sent.
- **Who can send.** The office to any running class; a teacher only to the classes they teach
  (`src/lib/portal/class-posts.ts` holds both rules, `post-writer.ts` the sign-in check).
- **How.** `/admin/portal-notices?new=1` and `/admin/materials?new=1`, and the same boxes in the teacher portal.
  **Send** publishes at once, **Save as draft** waits. English text may be left empty.
- **Old ones.** Notices and PDFs that belong to an old batch stay readable for that batch.
- Tests: `npm run test:class-posts:db`.

## Notice read receipts (roadmap #20)

When a student, parent or teacher opens their notices page (`/dashboard/notices`, `/parent/notices`,
`/teacher/notices`), every published notice on it is marked seen for that person (`NoticeRead`, one row per
notice and person, first sight only). On `/admin/portal-notices` each published notice shows **Seen by N of
M**, where M is the student and parent accounts the notice was sent to (its class and shift, or an old batch) and N is how many of those
have opened it; reads by anyone else (a teacher, an account unlinked since) are not counted, and the office
viewing the list never marks anything. Drafts are neither marked nor counted. Code:
`src/lib/portal/notice-{reach,reads}.ts`. Tests: `npm run test:notices` (in `npm test`),
`npm run test:notices:db`.

## Two-step sign-in for office accounts (roadmap #39)

Super admin, admin, staff, content editor and exam manager accounts can turn on two-step sign-in at
`/account/security` (portal logins are not offered it). Setup shows a **setup key** and an *Open in
authenticator app* link (`otpauth://`, no QR code, by the owner's choice); the first 6-digit code from the app
turns it on and shows **8 one-time backup codes** once. From then on `/login` asks, after the right password,
for the app's code or a backup code. Codes are standard TOTP (RFC 6238, 30 s, ±1 step for a slow clock), built
on Node `crypto` only (`src/lib/totp.ts`). A code works once (the step is claimed atomically, so two racing
sign-ins cannot share one); backup codes are stored as SHA-256 hashes and removed as used; the secret is stored
sealed with AES-256-GCM under a key derived from `NEXTAUTH_SECRET`. Turning it off needs a current code.
Sign-in attempts stay under the existing rate limits. On and off are written to the admin audit log.
**Rotating `NEXTAUTH_SECRET` makes app codes stop working** for everyone who turned this on (their backup codes
still work; they then turn it off and on again). There is no screen yet for a super admin to reset another
person's two-step sign-in; a person who loses both phone and backup codes needs `twoFactor.enabled` set to
false on their user record by whoever runs the database. Tests: `npm run test:2fa` (in `npm test`),
`npm run test:2fa:db`, plus a browser run in test mode (enrol, password only, wrong code, right code, backup
code once).

## Recent sign-ins, new-device alerts, sign out everywhere (roadmap #40)

Every successful sign-in is recorded (`LoginEvent`, kept 180 days): a short browser label (*Chrome · Android*),
the first three parts of the IP address, and the hash of a random http-only `dc_device` cookie (no
fingerprinting, no raw user agent). `/account/security` shows the person's last 10 sign-ins, marks *this
device*, and offers **Sign out on all devices**, which raises the account's `sessionVersion` (every session,
including this one, ends at its next request), is written to the admin audit log, and returns to `/login`.
When an account that has signed in before signs in from a device it never used, its owner gets a free push
*New sign-in to your account — Someone signed in on Firefox · Windows* (only if they switched notifications on;
roadmap #1). Recording happens after the sign-in reply and never blocks it. Code: `src/lib/login-agent.ts`,
`src/lib/login-events.ts`. Tests: `npm run test:signins` (in `npm test`), `npm run test:signins:db`, plus a
two-browser run in test mode.

## Share a result (roadmap #33)

The exam report card (student/parent portal → Results → a published exam) has a "Share" button next to
Print. On a phone it opens the share sheet (WhatsApp, Messenger, SMS app…) with one line built from the
stored result: "<name> got grade <grade> (<percent>%) in <exam> at <centre>". Where the browser has no
share sheet, it copies that line. Absent results show no Share button. No image is generated and nothing
is sent by the centre. Component: `src/components/exams/share-result.tsx`.

## Daily revision (roadmap #15)

The student's mistakes notebook (Model tests → notebook, `/dashboard/model-tests/mistakes`) opens with
"Today's revision": 5 of their own past wrong answers (from the last 50 submitted tests), chosen by a
hash of the Dhaka date so the set stays the same all day and changes tomorrow. Each question shows only
the prompt; tapping it reveals the correct answer and solution. Nothing is stored. Rule:
`src/lib/practice/daily-revision.ts` (`tests/daily-revision.test.ts`).

## Dropout early warning (roadmap #17)

Students → More → "Absent students (dropout risk)" opens `/admin/students/at-risk` (same guard as the
student list). It reads the daily roll (`CenterAttendance`) for the last 30 days and lists active
students whose most recent roll calls are all absences, 3 or more in a row (late counts as came),
longest run first, with class, the first day of the run and a tap-to-call guardian number. Nothing is
sent automatically (SMS costs money). Rule: `src/lib/attendance/dropout.ts` (`tests/dropout.test.ts`).

Since 2026-12-29 the page is "families to check on": a long absence alone (as before), or two of absence (40% of the last 30
days' rolls, at least five of them), falling marks (15 points under the three exams before, or under 33%) and two or more
unpaid months together. The rules are pure (`src/lib/attendance/risk.ts`), the readers in `risk-data.ts`. Unpaid months are
read and shown only for staff who may see payments.

## Website visits counter (roadmap #31)

Public pages send one beacon per page (`navigator.sendBeacon` from `PublicEnhancements`) to
`POST /api/pv`, which adds 1 to a `PageView` row for that path and Dhaka day. Nothing about the visitor
is stored: no cookie, no IP, no user. Private pages (admin, portals, account), login, `/verify` and bots
are skipped; each IP is limited to 120 counts per 10 minutes. Rows expire after about 13 months. The
endpoint always answers 204 so a counting problem never affects a page. Admins see Reports → Website
visits (`/admin/reports/visits`): last 30 days per day and the 10 most-viewed pages. Rules:
`src/lib/reports/page-views.ts` (tested in `tests/page-views.test.ts`).

## Completion certificate (roadmap #14)

On a student's profile, "Certificate" (roles that manage students) opens
`/admin/students/[id]/certificate`: an A4 landscape certificate with the centre logo and name, the
student's name, "for successfully completing <class> in the <year> session", today's date, the student
ID and a signature line for the director. It is a print view only: nothing is saved, and it always uses
the student's current class. Only the certificate prints. Removed students have none.

## Student ID card (roadmap #12)

On a student's profile, "ID card" (for roles that manage students) opens
`/admin/students/[id]/id-card`: a credit-card-size (85.6 × 54 mm) card with the centre logo and name,
the student's photo (or initial), name, student ID in large type, class and session, roll, guardian
phone, and the centre address. Print or save as PDF from the button; only the card prints. No QR (the
package was not approved): the printed student ID is the code staff type into the record search.
Removed students have no card.

## Front-desk keyboard shortcuts (roadmap #38)

On desktop admin screens (not while typing in a field), press `g` then a letter within 1.5 s:
`o` overview, `c` collect fee, `s` students, `v` visitors, `a` admissions, `d` dues, `r` daily
collection report, `t` tasks. A jump is offered only if that role's sidebar shows the screen (same
`permitted()` answer), so it never bounces. `?` opens the list, Esc closes it. Existing keys stay:
`/` menu search, `[` fold the sidebar, Ctrl/Cmd+K overview search. Map: `src/lib/admin/shortcuts.ts`.

## Dark mode (roadmap #36)

A moon/sun button in the public top bar, on every portal home and the admin header switches dark mode.
The choice is saved per device in `localStorage` ("theme") and applied before first paint by a tiny
script in `src/app/[locale]/layout.tsx`, so there is no white flash. Off by default. It is one filter on
`<html>` (`src/styles/theme-dark.css`): invert + hue-rotate keeps the brand colours, while photos, video,
iframes and canvases are inverted back. Print always uses the normal light page, so receipts and reports
print on white. Known limit: CSS background images (not `<img>`) appear inverted; add class
`theme-keep` to such an element to keep it true.

## Record search (roadmap #35)

The overview quick search (Ctrl/Cmd+K) finds students, exams, **visitors** (name, lead ID or phone; leads
permission; binned visitors never show) and **receipts** (the whole receipt number in Bangla or Latin
digits; admin roles only, same as student records). A receipt hit shows the receipt number, the student
and the date, and opens the student page; no amounts are summed in search. In the sidebar, typing 2+
letters in the menu search shows "Find … in students, visitors and receipts" for admin roles, which opens
`/admin?find=…` with the search already typed. The staff overview stays the visitor queue (R3.11).
Code: `src/actions/admin-workspace.ts`, `src/lib/center/receipt-search.ts`.

## Teacher results view (roadmap #16)

`/teacher/results` lists the latest 10 published exams of the classes a teacher takes (same scope as
`/teacher/exams`), newest first: students counted, class average as a percentage of full marks, pass rate,
and the pass-rate change in points against the previous exam. Each exam links to its marks page. Logic:
`src/lib/exams/teacher-results.ts` (tested in `tests/teacher-results.test.ts`). The teacher home has a
"Class results" shortcut, hidden like the marks shortcut when exams are off for that teacher.

## Exam routine of a whole month

`/admin/students/exam-routine/auto` (`ExamMonthMaker`) makes a month of exams for every class and shift at once. The dates are the class's weekly exam day from the class routine; the subjects follow the centre's own order (`src/lib/exam-routine/month-plan.ts`), with a separate line for each department from Class 9. Full marks 30 and pass marks 10 are filled in and can be changed, as can every date, subject and row. *Save* skips a subject that date already has, so pressing it twice adds nothing.
- The syllabus may be left empty. Students then read "will be told later", and the exam page lists what is still missing in one box; one syllabus goes to every shift of the class.
- A student sees only the exams of their own department (`familySchedule`, `student-pulse.ts`).
- `/admin/students/exam-routine/print?month=` prints the month, four classes on an A4 page.
- Next year's classes read the exam day of the same class this year until they have a routine of their own.
Code: `src/lib/exam-routine/month-{plan,data}.ts`, `saveExamMonth` and `saveSyllabuses` in `src/actions/exam-routine.ts`. Tests: `npm run test:exam:routine`, `tests/exam-month-browser.integration.ts`.

### The month from the office's own Google Sheet (`/admin/students/exam-routine/sheet`, owner's request, 2027-01-01)

The office keeps making the exam routine in the spreadsheet it already has. A script with a token of its own is pasted in once; a *Diction exams* menu then checks or sends the tab that is open, or brings a month into a new tab.

- The tables are read the way the office draws them: `Class- 9 (Morning)BS` above, then Date, Subject, Syllabus. Short names (GS, HM, BE), first and second papers, Bangla and day-first dates are understood. A heading without a shift (`Class- 9-10 Arts`) is for every shift of both classes.
- Nothing written means 30 full marks and 10 to pass; `Math 100/33` says otherwise.
- **Departments.** Where Science, BS and Arts have the same date and syllabus it is one exam; where they differ there is one exam each, and only that department sits it (`groups` on the exam's subject and on the routine line). Students and parents see only their own.
- A month without any exam comes filled with the usual subjects on the exam days of each class; a month that has begun comes exactly as it is.
- *Send* leaves a draft. The page lists what is new, changed or gone for each class, the mistakes (yellow in the sheet; they stop the start) and the warnings (red: holiday, day off, past day, too many exams, unknown subject, a department without a table). **Start this routine** writes class by class; if it stops halfway the page shows what is left.
- An empty box never erases a syllabus or marks of the website. A class without a table stays. A row that is gone sends that exam to the recycle bin; an exam with marks or a published result never moves or goes.
- Only people who may write the exam routine of every class can use it, so not a class teacher. The token can read the routine and leave a draft, nothing else.

Code: `src/lib/exam-routine/{sheet-grid,sheet,sheet-script,write}.ts`, `src/app/api/exam-sheet/route.ts`, `src/actions/exam-sheet.ts`. Tests: `npm run test:exam:sheet`, `tests/exam-month-browser.integration.ts`.

## Timetable clash checker (roadmap #50)

The **class routine** already warned when a teacher or a room is booked twice at the same time (R9, `src/lib/routine/conflicts.ts`). The **monthly exam routine** now warns too, above the exam sheet, when one class and shift has:
- more than three exams for one student on the same date (each department is counted by itself, because the centre's own sheet has two or three a day);
- an exam on a date the daily routine marks as a holiday (the reason is shown);
- an exam on the class's weekly day off.

It is only a warning, so nothing is blocked and the printed sheet is unchanged. Code: `src/lib/exam-routine/clashes.ts`, `src/lib/exam-routine/clash-data.ts`. Tests: `tests/exam-clashes.test.ts`, `tests/exam-clash-days.integration.ts` (each shift against its own days off and holidays).

## Google reviews link (roadmap #32)

**Site settings → Social** has an optional **Google reviews link**, to copy from your Google Business Profile (Share → "Ask for reviews"). Once it is set, every page footer shows **Review us on Google**, which opens in a new tab.

Only https links on Google's own hosts are accepted: `g.page`, `maps.app.goo.gl`, `goo.gl`, `g.co`, `google.com` and `maps.google.com`. Leaving the field empty hides the footer link. Test: `tests/site-settings.test.ts`.

## Seats left on course cards (roadmap #26)

Two new fields in **Courses → edit**:
- **Seats in the class:** 0 means don't show anything.
- **Real class that fills the seats:** the class whose students take up the seats.

When both are set, the course card on `/courses` shows **Seats left: 7**, counted live from that class's active students. When no seats are left it shows **Class full: call us to join the waiting list** in red. An over-full class shows as full, never as a negative number. Courses saved before this change show nothing.

Code: `src/lib/content/seats.ts`, `src/lib/content/course.ts`. Test: `tests/course-seats.test.ts`.

## Money card on the overview (roadmap #37)

Admins and super admins see a **Money this month** card on the overview. It shows:
- **today:** the money taken and the number of receipts;
- **this month:** money collected, money paid out, and the profit or loss so far;
- **drawers:** how many of today's cash drawers have been counted (#11), and how many don't match.

Every figure is an existing report's own number (the daily report, the monthly report and the profit page), so the card can never disagree with them. Code: `src/lib/admin/money-today.ts`, `src/components/admin/money/money-today.tsx`. Test: `tests/money-today.test.ts`.

## End-of-day cash check (roadmap #11)

At the end of the day, everyone who took money opens **Reports → Daily collection** for today. The panel there works like this:
- **What they see:** it says how much they took, and in how many receipts. That figure is worked out on the server from today's valid receipts in their own name, using the daily report's own math; it is never taken from the form.
- **Counting the drawer:** they type the cash actually in their drawer, in Bangla or English digits.
- **What gets saved:** the count is saved with the difference (short or over) and written to the activity log.
- **Recounting:** a recount is a new row, and the newest one stands. Counts are never edited or deleted.
- **When the drawer doesn't match:** if it is off by even one taka, the super admins get a free push notification (the same alerts as #41).
- **Who sees what:** staff see only their own count; admins see every count for the day, mismatches in red. The panel is not printed.

Code: `src/models/CenterCashCount.ts`, `src/lib/reports/cash-count.ts`, `src/actions/cash-count.ts`, `src/components/reports/cash-count-panel.tsx`. Tests: `tests/cash-count.test.ts` (in `npm test` and `npm run test:report:math`).

## Receipt check code (roadmap #8)

Every fee receipt saved at **Collect fee** now carries an 8-character check code (for example `K7QM-3XRD`). It appears in the success message, and the printed receipt shows *Check this receipt at <site>/verify with code …*.
- **Checking a receipt:** anyone can open `/verify`, type the receipt number and the code, and see whether it is a genuine receipt. They see the student's first name, class, date and total, and nothing else.
- **Cancelled receipts:** if every line of the receipt was voided, the page says the receipt was cancelled.
- **Wrong details:** a wrong number or code just says "no receipt matches".
- **Why it can't be forged:** the code is a keyed hash of the receipt's cash record, made with `NEXTAUTH_SECRET`, so nobody can make a valid code without the server, and a reprint shows the same code.
- **Guessing is limited:** checks are limited to 20 per connection every 10 minutes, and search engines don't index the page.
- **Changing the secret:** if `NEXTAUTH_SECRET` is ever changed, codes on receipts printed before the change stop matching.

Code: `src/lib/center/receipt-check.ts`, `src/lib/center/receipt-verify.ts`, `src/app/[locale]/verify/page.tsx`. Tests: `npm run test:receipt` (in `npm test`) and `npm run test:receipt:db`.

## Expenses and monthly profit (roadmap #7)

**Reports → Profit** (`/admin/reports/profit`, admin and super admin only) records money paid out and shows the month's profit.
- **Recording an expense:** each one has a date (never in the future), a type, whole taka (Bangla digits accepted), who it was paid to, and a note. The types are teacher or staff salary, rent, bills, supplies, marketing and other.
- **The profit sum:** **Income** is the monthly collection report's own grand total, so it is never recomputed. **Expenses** are the month's valid expense rows. **Profit** is income minus expenses, and a loss shows in red.
- **Fixing a mistake:** a wrong expense is **voided with a reason**, never deleted. It stays in the list, crossed out, and counts for nothing. Adding and voiding are both written to the activity log.
- **Not in the bin:** expenses are a financial record, so they never go to the Recycle Bin.

- **Every month's expenses:** last month's valid salary, rent and utility rows that this month does not have yet (same type and payee) are listed with a tick, last month's amount and one date. The office corrects the amounts and saves them together. Nothing is recorded by itself. The list is worked out again under a lock when saving, so a double tap or an old tab writes nothing twice; one wrong amount writes nothing at all; each row is audited as `expense.add`.

Code: `src/models/CenterExpense.ts`, `src/lib/reports/{profit,regular-expenses}.ts`, `src/actions/center-expenses.ts`. Tests: `tests/profit.test.ts` (in `npm test` and `npm run test:report:math`), `npm run test:automation:db`.

## Dues reminder ladder (roadmap #9)

Unpaid fees are chased in three steps, cheapest first:
1. **Free phone notification.** The morning after the fee due day (07:05; the 11th with the default due day 10), each owing student's own login and parents get *{name}: fees due — 3 month(s) unpaid, Tk 3000 in total*. Only families who switched notifications on receive it. It goes once per person per student per month, and a tap opens the parent's Fees page.
2. **SMS (costs money, opt-in).** This is the existing *Due reminder on the chosen day* switch under SMS settings. It goes only on that day and only to those still unpaid. The settings screen now says to set it a few days after the due day, so the free notification goes first.
3. **Staff call.** Anyone still unpaid stays on the existing Due follow-ups list.

Amounts come from the same live dues read the due list and the SMS use; nothing new is calculated. Code: `src/lib/push/dues.ts` (hooked into the 07:05 job) and `duePushDay` in `src/lib/push/rules.ts`. Tests: `npm run test:push` and section 8 of `npm run test:push:db`.

## Unusual-activity alerts (roadmap #41)

The super admins get a free push (never SMS) when an office action looks unusual. The cases are:
- a payment voided for **Tk 5,000 or more**, or corrected by that much;
- records deleted or archived **outside 07:00–21:00** Dhaka time;
- one SMS send to **200 or more** numbers.

The alert goes to every other active super admin who switched notifications on. The person who did it is not alerted about themselves. A tap opens the audit log, the Recycle Bin or the SMS page.

Watching happens after the reply and only observes. It never blocks, slows or changes the action, and no payment figure is recalculated. Office accounts switch notifications on at `/account/security`; the same switch also carries their new-device alerts (#40).

Thresholds live in `src/lib/admin/watch-rules.ts` and the sender in `src/lib/admin/watch.ts`. Tests: `tests/watch-rules.test.ts` (in `npm test` and `npm run test:push`) and section 7 of `npm run test:push:db`.

## Portal reads centre class and attendance (roadmap #44)

Student and parent portals now show a learner's **centre class, class schedule and attendance** whenever the account is linked to a centre student record.

- **Class and schedule:** the class name from the centre's class list in the language being read, the class level as the grade, and the class's shifts and room (for example *Morning, Evening · Room 201*). If the class has no level, its name is used as the grade. If no shifts or room are written, the portal says no routine has been added.
- **Attendance:** the latest 20 roll calls from the centre attendance sheet (`/admin/students/attendance` or `/teacher/attendance`), showing date, class and present / absent / late. Legacy attendance is never mixed into centre rows.
- **Whose records:** the same identity rule the results screens use (`portalResultStudents`) — an exact student-record link first, otherwise an exact match on the phone number stored for the student. There is no second rule.
- **Unlinked accounts:** an account with no linked centre student still sees its old student profile, batches and attendance exactly as before. Nothing legacy is deleted, and no automatic data-copy script runs.

Nothing needs switching on: linked accounts show centre data automatically, and unlinked accounts keep the legacy view. Linking stays in the existing student account / legacy review screens (`/admin/students/legacy-review`).

Code: `src/lib/academic-read.ts`, `src/lib/classes/class-shared.ts`, `src/components/portal/learner.tsx`, `src/app/[locale]/dashboard/page.tsx`, `src/app/[locale]/parent/page.tsx`. Tests: `npm run test:portal:merge` (unit and source guards) and `npm run test:portal:merge:db` (linked and unlinked student/parent against a real MongoDB).

## Attendance streaks and badges (roadmap #49)

The learner's attendance card on the student and parent portals now shows a **present streak** and four attendance **badges**, worked out from the attendance marks every time the page loads.

- **Present streak:** the number of classes in a row attended up to the newest recorded class. Late counts as present because the student came; any absent mark ends the current streak.
- **Badges:** *5 in a row*, *10 in a row* and *20 in a row* are earned once the longest attended run in the learner's history reaches that number, so a badge stays earned even after the current streak breaks. *Full month present* is earned when a completed calendar month (before the current month) had at least one recorded class and every recorded class was attended; the badge shows that month's name.
- **Computed, never stored:** badges and streaks are not saved anywhere, so there is nothing to migrate or reset. They are calculated over all fetched marks, not just the latest 20 shown in the table.
- **Centre and legacy:** the same rules run on centre roll marks and on legacy attendance, so linked and unlinked accounts both show them.
- **No messages:** no SMS or push is sent for earning a badge.

Code: `src/lib/attendance/streaks.ts` (pure rules), `src/lib/academic-read.ts` (`streak` in the learner view), `src/components/portal/learner.tsx` (streak and badges UI), `src/styles/portals/study-and-editorial.css`. Tests: `tests/attendance-streak.test.ts` (in `npm test` and `npm run test:attendance`), plus streak checks in `npm run test:portal:merge:db`.

## Speed idea #3 — this month's unpaid classroom checklist

Dues → **This month not paid** provides a per-class checklist. It reads the current **Dhaka** month, not all old arrears: active students with a remaining monthly balance (including partially paid) appear even before the configured due day. Valid monthly payments for that month are summed; void payments, waivers, held months, students not yet enrolled, fully paid students, and earlier arrears are excluded by the existing month-status rules. A paused or removed student is not on the active classroom roll. The columns show monthly fee, paid and remaining; boxes are blank **paper-only** checkboxes. Printing and ticking never record a payment. A failed or over-limit read reports an error instead of a partial list.

Teachers with the **payments read** individual permission can open the same checklist from Teacher → Records; they may select only their currently assigned active centre classes. No teacher permission is granted by this feature. Admin workspace access remains behind the payments page guard. Code: `src/lib/center/this-month-unpaid.ts`, `src/components/admin/money/month-unpaid-list.tsx`, `src/app/[locale]/teacher/monthly-unpaid/page.tsx`.

## Speed idea #6 — visitors to call today

The Visitors screen starts with **Call today**: active, contactable visitors with a follow-up date on or before the current Dhaka day, sorted oldest promise first. Closed, binned and do-not-contact visitors are not dialed. A missing phone stays visible for correction, not silently omitted. A failed/over-limit read says so instead of showing a partial worklist. One-tap Call opens the phone dialer; it does not record a call.

After a call: **Coming for admission** atomically marks Interested and clears the old follow-up, but does not claim an admission. **Call again on …** picks a future Dhaka day with the existing calendar and keeps the current status. **Not interested** asks for the existing required reason, records it in the timeline and closes the row. The action is guarded for office staff, checks the visitor is still due and contactable before updating, audits the outcome, and refuses stale/double submissions. No SMS or paid service is invoked. Code: `src/lib/leads/leads.ts`, `src/actions/leads.ts`, `src/components/admin/leads/visitor-call-queue.tsx`.

Each row shows the number itself as the button (dial, copy, WhatsApp chat) and **Write a note**: a note with ready words, saved in the visitor's notes; the newest one stands on the row. The call stays until a result is chosen. The first six show; *Show more* opens the rest (the list no longer scrolls inside a box).

## Speed idea #4 — absent-today guardian calls

After **today's** centre-class roll is saved, Attendance shows **Absent — call guardians**. It uses only the saved absent marks and current active students in that class, displays a tap-to-call guardian number or an explicit missing-number note, and does not appear for an older day or an unsaved roll. Admin, super admin and office staff can see it; a teacher sees numbers and records outcomes only in their assigned class when personally granted **Students: Read**. Attendance-taking itself does not grant that access.

**Called** / **No answer** stores the staff member and time on that absent mark. Another operator sees the saved outcome; correcting the mark to present clears it, while re-saving an unchanged absence keeps it. Each call update increments the roll's revision so a concurrent roll correction cannot silently erase the outcome. Calls do not send an SMS or mark attendance; the existing free push alert for a *new* absence is unchanged. Code: `src/lib/attendance/absent-calls.ts`, `src/models/CenterAttendance.ts`, `src/actions/center-attendance.ts`, `src/components/attendance/absent-call-list.tsx`.

## Speed idea #10 — printable cash-book day sheet

Daily collection already has a detailed **Print** report, CSV/XLSX and cash-count panel; those remain unchanged. **Print day sheet** now prints a compact receipt-level A4 cash-book sheet for the **selected day and operator**. It lists receipt number, student, fee months/other heads, collector and cash received. Multiple lines on the same receipt are grouped; two students who share a receipt number remain separate rows. The bottom is **recorded valid cash after discounts**, not a physical drawer count, and matches the existing filtered daily-report total. Voided payments are excluded by the existing loader. Missing receipt numbers are kept as separate rows rather than guessing they belong together. Print can continue on further A4 pages with the table header repeated; the detailed report still has its original Print button. Code: `src/lib/reports/day-sheet.ts`, `src/app/[locale]/admin/reports/daily/page.tsx`, `src/components/reports/print-day-sheet.tsx`.

### Speed idea #1 — Pay for the whole family at once

In **Students → Collect fee**, selecting an active student with an active sibling on the same validated guardian phone offers **Collect for family**. It loads the live overdue dues for active children only (on-hold children are excluded), preselects their remaining monthly amounts including partial balances and earlier years, and leaves every child and month editable. The configured sibling percent is shown as an opt-in suggestion per child, never applied automatically. Staff review the receipt number, payment date, each child's discount, and the net cash before saving. The server recalculates each due under a transaction and refuses stale, oversized, duplicate, cross-family, or already-used-receipt drafts. A repeated request is an idempotent replay. One batch stores distinct payment lines for each child, a single shared receipt number and verification code, and one combined printable slip. Today's collection and the public verification total use post-discount cash; verification identifies a multi-child receipt without exposing every child's identity. Voiding the batch voids all its children's lines atomically. If fewer than two active children owe overdue months, the family draft cannot be saved. Automatic SMS is not sent for a family batch; staff can continue using the individual payment flow and its existing SMS behavior.

### Speed idea #2 — Enter marks without leaving the keyboard

The existing **Exams → exam detail → Marks** grid already supported Enter to the next student in the same subject, arrow navigation, Bangla digits, red over-full cells, `A` for absence, and debounced per-row saves. This pass kept that established flow rather than adding another marks screen. It closes the missing visual feedback: a green ✓ appears beside **Saved** or a stored **Absent** row only after the row has saved. A row with an invalid typed component says **Needs correction** and does not show an old saved tick; a newly typed absence says **Not saved yet** until its autosave succeeds. Existing server-side stale-row checks and full-mark validation remain unchanged.

### Speed idea #7 — Role-specific morning to-do

The first section of the front-desk, exam-manager/content-editor task, and teacher landing pages (the owner's page has *Do next* instead) lists **only nonzero work the signed-in person can do**. The cards link to the live work screen: active students with overdue dues (not held children), due or overdue contactable visitors, uncalled absences on today's saved roll, assigned-class homework due today with missing submission checks, draft exams dated today or earlier with missing active-student marks, and assigned tasks due today or earlier. Teacher dues and guardian-call counts require the existing explicit Payments-write and Students-read grants respectively and remain scoped to assigned classes. Office student data is gated by the corresponding permissions; editors see their own assigned tasks, not fees, guardians or visitors. The existing dashboards remain below this first section. No zero-count cards appear; if a read fails, the page says some counts could not be checked instead of falsely saying all clear.

### Speed idea #9 — Change the whole class's monthly fee

Classes → open a running class → **Change monthly fee from a month**. Enter a current or future Dhaka month, the new amount and a reason, then preview every **active** student (including individual-price exceptions) before confirming. The preview shows each student's previous and new price, effective month, later fee steps to replace, and any payment that blocks the change. Held/removed students are excluded. A student enrolled later changes from their own start month. If **any** included student has a valid monthly payment in the chosen month or later, the whole change is blocked, not partially saved. A changed roll, fee plan or payment requires a fresh preview.

The save is one Mongo transaction under class-roster and student money locks (also used by new enrolments, restores, hold lifts, transfers and both import paths): each included student's prior fee history remains intact, planned steps at/after that student's effective month are replaced by a dated, attributed and reasoned entry, and the audit log records the batch and each student. For an immediately effective change, the class's new-enrolment fee preset also changes. For a future change the preset stays as it is; the screen explicitly reminds the operator to update it when the month arrives. A class without active students cannot be changed through this door. The existing individual student fee editor remains independent.

Tests: `npx tsx tests/class-fee-change.test.ts` (money timeline, dues engine, blockers, preview fingerprint); the `speed-idea-class-fee` workflow builds a disposable app with MongoDB and Chromium and runs `tests/class-fee-browser.integration.ts` (paid-future blocker, stale preview, atomic save, mixed individual prices, late enrolment, future-plan replacement, and preset behavior).

### Speed idea #8 — Start a new class session

Classes → **Start new session** chooses an existing active destination class in **exactly the next academic year**, a month within that destination year (not before the current Dhaka month), and a reason. The preview lists the old class's active and on-hold students; unticking a student leaves them in the old class. Selected students move together, retain their hold periods, gain a dated class-history line and take the destination class's monthly fee from the effective month (or their later enrolment month). Historical fees and class months remain unchanged; later planned fee amounts are replaced. A destination without an explicit fee or free-of-charge setting cannot be used. If a selected student has a valid payment in the effective month or later, or a future class-transfer plan, the entire move is blocked for review. A changed preview must be refreshed. When no active/on-hold students remain in the source, it is archived; otherwise it stays open.

The move is an atomic transaction and a durable batch record stores the original histories and exam shifts for each selected student. **Recent session moves** on the Classes page opens the detail and **Undo** button for 24 hours. Undo restores all selected students and reopens a class archived by the move, also atomically. After the deadline or if a class, promoted student, payment, attendance, exam mark, homework submission, progress entry, or other audited student record has since changed, undo refuses the entire batch and tells staff to review it manually. No partial undo or silent skip.

Tests: `npx tsx tests/session-move-rules.test.ts`, plus the `speed-idea-session-move` hosted MongoDB/Chromium workflow (`tests/session-move-browser.integration.ts`).

### Speed idea #11 — Pay ahead within the current year

On **Students → Collect fee**, an active student's **Pay ahead** buttons select the next **2, 3 or 6 eligible future months** starting after the current Dhaka month. The shortcut replaces the current draft selection; it does not quietly add old arrears or save anything. Fully paid, waived and held months are skipped; partly paid months contribute only their remaining balance. It follows the existing dated fee history so a future fee change is reflected. Staff may still edit the selected amounts before confirming the normal receipt. The existing cash transaction rechecks monthly eligibility and payment status on save.

The current cash desk records one academic year on a receipt. Accordingly, these buttons only prepare months **within the displayed current year**: a shorter range ends in December, and in December no future months are offered. The screen explains both cases; for a different year staff use the existing year selector and manual month picker. No cross-year receipt or new fee rule has been introduced.

Tests: `npx tsx tests/pay-ahead.test.ts` (2/3/6-month selection, partial balance, paid and held skips, December and held-student guards); hosted `speed-idea-pay-ahead` runs `tests/pay-ahead-browser.integration.ts` with disposable MongoDB and Chromium.

### Speed idea #12 — Partly-paid dues first

On **Students → Dues**, both the whole-centre list and an individual class's list put students with **any valid partial monthly payment on a month still owing** first. The small *Partly paid* badge names the affected month(s) on hover. This includes old years: an overdue month may have the ordinary `DUE` status even after some cash was received, so the list checks the existing valid-payment sums against months with remaining dues instead of relying on a status word. Void payments, fully paid and waived months never earn a badge. Within both the partly-paid and other groups, the largest remaining total comes first. The separate promised-call follow-up view retains its existing date order; no amounts or payment records are changed.

Tests: `npx tsx tests/partial-dues.test.ts` (money and ordering); hosted `speed-idea-partial-dues` checks live MongoDB aggregation and class/whole-centre Chromium lists in `tests/partial-dues-browser.integration.ts`.

### Speed idea #14 — Saved centre-wide month-end dues

A dedicated cron (`/api/admin/jobs/month-end-dues`) is scheduled for **17:55 UTC on the 28th–31st**, corresponding to **23:55 Asia/Dhaka**. It only captures on the **actual final Dhaka calendar day between 23:55 and 23:59**; a late run is not backdated. The existing long `CRON_SECRET` bearer authorization applies. The month-end record is a single, unique, immutable centre-wide due snapshot with its **actual capture timestamp**, total, and student/class/guardian-phone rows. It spans active classes and includes held students' older unpaid months, excluding waived, fully paid, and held months themselves; the same live dues engine is used as the ordinary due screen. Reads are within one database snapshot transaction, and any class read failure aborts the entire save. Duplicate cron calls preserve the original. This is independent of the environment flag for opt-in manual class snapshots and does not modify those records. Missed snapshots remain missing; never substitute a later live balance.

The job needs the deployment cron configuration and `CRON_SECRET` set to function in production. The eventual owner month-end report (#13) will read these saved records. Before the first successful scheduled run, it must visibly report missing data, not a guessed historic total.

Tests: `npx tsx --conditions=react-server tests/month-end-dues.test.ts` for the Dhaka window and phone grouping; hosted `speed-idea-month-end-dues` runs build and `tests/month-end-dues.integration.ts` against a disposable MongoDB replica set (auth, active/held/inactive scopes, immutable/idempotent saved total).

### Speed idea #13 — Printable owner month-end summary

**Reports → Month-end money summary** (admin/owner only) opens a compact A4 print/PDF report for the **last completed Dhaka month** by default. The selected year/month can be changed to any other completed month, including December of the previous year. The first Dhaka day of each month puts a shortcut near the top of the admin dashboard, after the morning jobs. The report reuses the monthly collections report's valid, after-discount income, and the profit report's valid expenses and income-minus-expenses calculation. It separately shows cash received against **monthly fees** in that calendar month, including payments against old, current, and advance fee months (not admission/exam/other fees). The “still owed” total and top ten owing families come **only** from #14's saved centre-wide due record; siblings sharing a valid normalized guardian phone are grouped, missing/invalid-phone students remain separate. The saved capture time is shown. This is a comparison of two different measures, not an equation that balances monthly collections against lifetime arrears.

If the scheduled record is missing, the report still shows known income/expenses/profit, but explicitly marks historical dues and family ranking unavailable. Collections and expenses are read from current valid rows for the selected historical period (later voids may change those figures); the saved due balance never changes. The screen cannot display an incomplete/future month as if it were completed. Print hides filters/navigation and keeps the summary compact.

Tests: `npx tsx --conditions=react-server tests/owner-month-end.test.ts`; hosted `speed-idea-owner-month-end` builds and checks live MongoDB/Chromium, missing and present snapshot states, printable layout, English and Bangla.

### Speed idea #15 — Admission-to-student handoff

The existing **Admissions → Enrol as student** path already opens a prefilled student form, allows class and fee selection, and claims the public admission atomically on successful enrolment. That flow is retained rather than duplicating a second save action. The form now shows **suggested active classes** for the public form's grade, using exact numeric/English or existing translated class-level labels (all matching academic years and shifts appear). Suggestions are **never auto-selected**; staff taps a class or uses the full selector, then sees its preset monthly fee in the same form and can review/edit it before saving. A class without a preset clears the fee input so an earlier selected class's price cannot silently carry over. Unmatched grades simply ask staff to choose. The existing one-time student-login credentials remain visible after save; a new **Print new ID card** link alongside the first-fee action opens the already-existing printable card for the newly created student. It appears only after a successful save and does not auto-open a pop-up.

Tests: `npx tsx tests/admission-class-suggestions.test.ts`; hosted `speed-idea-admission-enrol` builds and tests the admission→suggested class→editable fee→atomic enrolled student→printable card path in disposable MongoDB/Chromium.

### Speed idea #16 — Roll call by exception

On a **new, editable** attendance sheet, all active students start with **Present selected in the unsaved draft**. The teacher/office taps only absent or late students, then **Save**; the existing revision-checked save, activity record and free parent absence notifications remain unchanged. Held students have no mark. Opening an **already-saved** roll preserves its recorded present/absent/late marks and leaves later-added students unmarked; a read-only old day does not pretend unsaved draft presence is recorded. “Mark all present” remains available to fill only unmarked additions. On phones (≤560px), Save sticks to the bottom **within the editable form**, with safe-area space and without covering the call list after it.

Tests: `npx tsx tests/roll-exception.test.ts` and `tests/attendance-rules.test.ts`; hosted `speed-idea-roll-exception` checks the complete draft/save/reopen and held-student behavior in disposable MongoDB/Chromium at phone width.

### Speed idea #17 — Scoped student quick card

Hover or keyboard-focus a student's name in **Students**, **Dues**, or **Roll call** to open a small, lazy-loaded student card; on a phone, long-press and use Close (a normal tap keeps the name's original action). In Visitors, only a visitor **actually linked to a student** has this preview; a prospective visitor without a student keeps the existing visitor details instead. The card may show photo, class, a tappable validated guardian phone, current overdue dues and the most recent saved attendance mark (even from a previous month).

Each request checks the live Students-read permission before looking up a student. Teachers are additionally restricted to **currently assigned classes**; a teacher without Payments-read receives **no dues field**, not a guessed zero. Roles without attendance access get no last-mark field. Removed students and inactive classes are excluded. The browser sends IDs only in a same-origin POST body, never in a preview URL; private responses are not cached. No extra per-row database reads occur until a preview is requested.

Hosted `speed-idea-student-quick-card` verifies the browser hover, close and visibility targets, as well as teacher/no-access/other-class/payment-redaction and linked/unlinked-visitor responses against disposable MongoDB.

### Speed idea #18 — Results ready, free push first

**Leave a student out of an exam.** Under each name in the marks grid of a draft exam, **Leave out of exam** takes that student out: no marks are needed for them, and they are not in the result, the ranking, the SMS or the push. The same button is beside every name that blocks publishing. They are listed under the grid with **Bring back**, and marks already saved come back with them. Whoever may write the marks may do it; after publishing it is locked. Marks may have fractions (2.5, 11.5, 38.25) in every box.

**Group subjects.** One exam holds the subjects of all groups; each student gets their own.

- **The group is set once per student.** Science, Commerce or Arts, for Class 9–12, SSC and HSC. The admission form asks for it (filled in from the visitor's saved group), exam-only students have it too, and `/admin/students/groups` gives it to many ticked students in one press or copies it from their visitor entries.
- **The 4th subject is set once too.** On the student's form, "Which subjects does this student take" has the group's subjects ticked. Untick what the student does not take, or tick an extra one; every later exam remembers it.
- **The subject list** is on the same page, for admins: common subjects, and one list per group. Bangla and English spellings and "1st/2nd paper" are matched. A subject of the exam that is **not on the list counts for everybody**, and the marks page says so.
- **Who sits what:** a hand choice on the marks page wins; then the group together with any subject that already has saved marks; a student without a group works as before and carries a "no group" mark. A student who has no subject in that exam is left out by themselves: no marks row, not absent, no SMS, does not block publishing. One line under the grid gives their number and names.
- Published results keep the subjects they were published with. The student file import has no group column.

**Deleting an exam or a class.** An exam can be deleted with its marks: both go to the Recycle Bin together, come back together within 30 days, and are erased after that. A class can be deleted when no student is in it; its old exams stay as history. A class with students is still refused.

On a draft exam, the publish step shows **Results ready** only after every currently eligible class student **and exam-only participant** has complete saved subject/component marks or an explicit absent mark. It names the exam's classes. Incomplete or truncated rosters never show a false ready banner. Publishing remains a separate, reviewed decision; it still locks the results. The publish dialog defaults the **free push** to on for a ready roster when VAPID push is configured. Its recipients are the published-result students' linked student portal accounts and matching parent accounts with active browser subscriptions. Guest-only exam participants without a linked centre student have no portal account to push to; they may still be part of the readiness count. Push has **no SMS fallback**. Paid guardian SMS starts **unticked** and goes only when staff explicitly ticks it.

The server rechecks readiness after publication before scheduling push. Delivery is best-effort after the action reply, so publishing cannot be rolled back by a disabled subscription or push service; the screen reports scheduling, not guaranteed receipt. Each per-result recipient has a durable push ledger claim tied to the specific publication audit record. A double submit of the same publication sends neither SMS nor push twice; a confirmed unpublish/correct/republish creates a new publication and can notify again. The scheduled job also rechecks that the publication is still current before sending.

Tests: `npx tsx tests/results-ready.test.ts` for complete/absent/missing/guest roster rules; hosted `speed-idea-results-ready` checks the prompt, default free push/unticked SMS and idempotent student+parent claims in disposable MongoDB/Chromium (no real push subscription or SMS provider).

### Speed idea #19 — Copy the last exam's setup

On **Exams & results → New exam**, **Copy from last exam** offers the centre's latest non-binned exam **dated today or earlier** (not a future draft), regardless of the current list filters. One click opens a new, reviewable form with the source's exam type, currently active classes, subjects, full and pass marks, component splits and exact snapshotted grading bands. Archived/unavailable classes are never selected; the screen says when some were omitted. The date starts at today in Dhaka and the title is regenerated from the new type/date/subjects; staff may edit both. A new request ID is minted by the existing create form. The source's marks, participants, results and published status are never copied. **Start blank instead** is available without submitting anything.

Tests: `npx tsx tests/copy-exam-setup.test.ts`; hosted `speed-idea-copy-exam` builds and verifies the last dated (not future) source, full setup, active class filter and a new draft with zero copied results in disposable MongoDB/Chromium.

### Speed idea #20 — Direct visitor → admission entry

The guarded visitor-to-admission conversion already exists in the visitor drawer: name, guardian, school and grade are prefilled, the phone is shown in full but read-only, and copied by the server on confirmed save. On a visitor whose status is **Interested**, who has a number and no previous conversion, the row's usual **Open** slot now reads **Start admission**. One tap opens that same existing handoff form directly; it **does not save** until staff completes and confirms the remaining required admission fields. To keep the row's five-control limit, **Open** moves into the row's ⋯ menu for these interested visitors. All other visitors retain the ordinary Open button. Live handoff blockers and atomic conversion/replay safeguards remain unchanged.

Tests: `npx tsx tests/lead-handoff.test.ts`; hosted `speed-idea-visitor-admission` checks one-tap phone-width opening, the prefill with the full number, zero writes before submit and the existing single admission/visitor status after confirmation in disposable MongoDB/Chromium.

### Speed idea #21 — Saturday visitor report

**Visitors funnel → Weekly visitors** is an admin/owner-only report of the **last fully completed Dhaka Saturday–Friday week**, with Previous/Next links for other completed weeks. The admin dashboard shows a shortcut on Saturdays. No SMS or push is sent. “New visitors” uses each lead’s recorded visit day. “Admitted this week” uses a **confirmed admission/student handoff’s `convertedAt`** falling in that week, even if the visitor first came earlier; a manually chosen *Admitted* status without a dated handoff is excluded rather than assigned an invented date. Source rows show both figures and rank by raw confirmed admission count, not conversion rate, so admissions may exceed new visitors for that week. Binned leads are omitted, and no source is called best when there were no confirmed admissions.

Tests: `npx tsx --conditions=react-server tests/weekly-visitors.test.ts` covers the Dhaka boundary, year/month crossover and ranking; hosted `speed-idea-weekly-visitors` checks real lead records, dated conversions, owner-only access and phone-width UI in disposable MongoDB/Chromium.

### Speed idea #22 — Push-first, confirmed paid split

Every staff send in the existing message dialog now previews **active subscribed-account pushes** versus **paid SMS for unsubscribed phones**. Merely having an account does not make a phone push-eligible. Shared phones choose the active subscribed parent before a student; grouped sibling messages claim one push per phone/message. Typed numbers, visitor and teacher-candidate sends also match an account by normalized phone. The push notification contains only a generic notice and a link to that account's home, never the SMS body or private amounts. If configured push fails, there is **no automatic SMS fallback**. If subscribed accounts exist but web push is unconfigured, the whole confirmation is blocked, not silently billed as SMS.

The dialog displays both phone lists, the count of free pushes, paid SMS segments and the paid-only estimated cost. The final button requires a short-lived server-signed approval for the **exact** channels, recipients, text and price. Changes require a fresh preview; the request's first approved channel split is persisted so a re-preview cannot reprice an already-used request ID. SMS batches and the push ledger separately prevent double sends. Existing quiet-hours SMS queues and their retries are retained. Individual published result sends and per-class exam-result sends use the same preview/split; publishing can still schedule free result pushes but no longer sends paid SMS from the old publish checkbox.

The three automatic paid-SMS settings (receipts, results, dues) are paused server-side even if previously saved ON, and their controls are disabled until each can be confirmed through a preview. New receipt/due reminders must be initiated in the message dialog. Existing queued SMS batches are **not** discarded: they continue their established quiet-hours flush and manual retry path. The unpriced standalone provider test-SMS action is paused as well. This does not turn off the separately configured owner morning-summary SMS, which is a different automated job.

Tests: `npm run typecheck`, `npm run test:i18n`, `npm run test:sms`, `npm run build`; hosted `speed-idea-push-first` runs `tests/push-first.integration.ts` against a disposable MongoDB with fake SMS/push delivery.

### Speed idea #23 — Bilingual saved messages with named blanks

**SMS centre → Templates** already offered named templates. New templates now require a Bangla and English body, with up to eight matching named blanks such as `{date}` and `{occasion}`. Existing templates remain usable in Bangla; their English version becomes selectable after staff writes one. Malformed brace tokens, duplicate/mismatched blank names, and oversize values are refused. The template picker has an outgoing-language choice when an English version exists and shows an input for each blank. Staff fills each blank once for the chosen send. A missing blank makes recipients incomplete rather than sending a broken message.

Preview renders the chosen language, values, recipient list, SMS segments and cost, and #22's signed approval binds the rendered text and delivery split. Changing a blank or language after preview requires another approval. Consent-checked entered numbers can use these saved templates when their non-blank chips do not require a student identity. The existing built-in student/fee chips, default Bangla bodies and custom free-text behavior remain unchanged.

Tests: `npx tsx tests/saved-templates.test.ts`, hosted disposable MongoDB `tests/saved-templates.integration.ts`, plus typecheck, i18n and SMS tests.

### Speed idea #24 — Cost before every paid send and retry

The existing four-step message dialog already showed recipients, segments, unit price, balance and total cost; #22 now separates **free push** from **paid SMS**, so the final confirmation quotes only the SMS actually billed. No separate cost calculator is introduced. For a failed-batch retry, both the SMS centre history and the message dialog now require **Review retry cost** first; the review counts distinct phone-and-message transmissions (sibling log rows are not double-billed), re-estimates at the current unit price, and displays paid SMS count, segments and cost. A short-lived, operator-bound server signature is rechecked before resubmission; changed rows, cost or expiry require another review. Previously failed messages may already have reached the provider, so the warning remains visible.

For an automatic problem with a failed batch, the same review is required. If there is **no batch yet**, the old blind automatic retry is removed from the staff action: **Review retry cost** instead opens the message dialog with the saved receipt/due/result context, where #22 previews the push/SMS split and confirms its cost. Already-queued batches continue the existing flush schedule; standalone provider test SMS remains paused as noted in #22.

Tests: hosted disposable MongoDB `tests/sms-retry-quote.integration.ts` plus existing SMS dialog and unit tests, typecheck and i18n.

### Speed idea #25 — Collect-screen keyboard shortcuts

On **Finance → Collect**, `/` focuses the unpaid-dues filter when the desk is not typing into another input. With the dues list visible, ↑/↓ focuses the previous/next row (clamped at the ends); Enter uses the focused row's existing opening action, including its oldest unpaid month. Esc on the open payment form returns to the dues list and focuses its filter, **after a discard confirmation if the payment is an unsaved draft**. Dismissing that confirmation leaves the draft intact. Shortcuts leave normal typing, search suggestions, open dialogs, and payment saving alone. A short on-screen hint explains the keys in both languages.

Tests: `npx tsx tests/collect-shortcuts.test.ts` for navigation boundaries; hosted `speed-idea-collect-shortcuts` checks the authenticated browser path and phone-width screenshot against disposable MongoDB, including no saved payment on keyboard navigation.

### Speed idea #26 — One-minute payment Undo

Immediately after a new collection, the success panel offers Undo with a countdown for 60 seconds from the receipt's **server-side creation time**. Only the same staff member can undo their latest batch, and the server checks the deadline and ownership inside the void transaction. Undo uses the existing audit-trailed void system and records `entered by mistake`; it never deletes payment lines. A replayed collection has no Undo. After expiry (or for any other receipt) use the existing **Void** control in today's list with an entered reason. Verification: `tests/quick-undo.integration.ts` on a disposable replica set (workflow `speed-idea-payment-undo`).

### Speed idea #27 — Tablet desk mode

On **Finance → Collect**, use **Desk mode** next to the heading. This switch is stored in that browser only; other devices keep their own preference. It enlarges list rows, month cards, form controls and buttons and replaces the small amount-edit popover with always-visible amount inputs. Focus a receipt, selected month's amount, extra fee or discount field, then use the large on-screen digits, clear or backspace. The normal mobile numeric keyboard and hardware keyboard also work. Settings are hidden until desk mode is off; the normal payment validation/save flow is unchanged. The hosted `speed-idea-collect-shortcuts` browser test checks receipt and amount edits, persistence after reload, no payment on mere keypad taps, and a phone-width screenshot.

### Speed idea #28 — Parent-home dues and office phone

The first parent-home card now shows **each linked child's current monthly-fee balance and owed months**, directly from the same scoped statement used by the fees page. A zero balance says no monthly fees due; if a child's statement cannot be read it says unavailable, **not zero**. The card also links to fee details and provides a call link using the **public website contact number**, as requested. `speed-idea-parent-dues` tests a signed-in parent, two-month balance, configured public phone and unrelated-child isolation against disposable MongoDB.

### Speed idea #29 — Parent requests a callback

A signed-in parent with a linked child and valid account phone can select **Call me back** on the parent-home dues card. The server derives their number from the live parent account; it does not accept a number or child from the button. One open request per parent is enforced by a unique partial index, including concurrent taps. It appears with visitor calls in **Visitors → Call today**, ordered by promised day, marked **Parent callback** with a tap-to-dial link. Staff can mark **Callback done** or choose **Call again on…** a future Dhaka day. A parent request is stored separately from prospective visitor leads, so it does not enter visitor admission funnel/report counts or show an admission action. The browser and disposable-Mongo integration are in `speed-idea-parent-dues`.

### Speed idea #30 — Friday push opens a weekly report card

On Friday, each subscribed student's/parent's free weekly push links to **that specific linked student's last fully completed Monday–Sunday report**. The push's roll-call figures are now for that same completed week; dues are the **current** amount and the next-seven-days exam heads-up remains separate, as requested. The once-per-Friday claim key is unchanged, so a retried job does not re-send during deployment. Parents can also open the most recent report from the home dues card; previous completed weeks and linked children can be selected from the report. Student push opens the same read-only report under the student dashboard.

The page shows recorded attendance, homework **due in that week** with the latest hand-in flag, **published** results of exams dated that week, and a clearly labelled **current** dues amount, not an invented historical week-end balance. Corrected entries update when reopened. A forged child id or incomplete week cannot expose data. `speed-idea-weekly-report` tests period/path rules, push delivery against disposable MongoDB, signed-in parent/student pages, unauthorized id denial and a phone screenshot.

## Between home and class, every day (2026-12-29)

- **"Can't come today".** A guardian taps it on `/parent` under the child: today, tomorrow or up to 14 days, and a reason
  (`StudentLeave`, `src/lib/family/leave.ts`). The roll call shows it and that child starts as absent; the teacher still saves
  the roll, which stays the only record of who came. The absent-call list puts these families last without a call button and
  the absence push is not sent to them. "Can come" takes it back; nothing is deleted.
- **"What was taught today".** One line per period from the class teacher (`ClassLesson`, `src/lib/lessons/data.ts`), for the
  last seven days; a class without a routine asks for the subject. Guardians and students of that class (and shift, department)
  see it on their home and on `/parent/lessons`, `/dashboard/lessons`. No push is sent for it.
- **`/teacher/today`.** Today's classes by the clock, and for each: roll, what was taught, homework.
- **Ready comments** on the monthly progress form (`src/components/progress/ready-comments.tsx`): a tap writes the sentence.
- **A word to the owner.** `/parent/suggest` → `/admin/family-voice`, super admin only (`FamilyVoice`). Without a name nothing
  about the sender is stored, so no answer can come back. The owner's push says only that somebody wrote.
- **Who does not use the website.** `/admin/accounts/usage`: guardians without a login, who never signed in, or without
  notifications; one tap makes the login and opens WhatsApp with the text. "Never" needs both no sign-in in 180 days and the
  first password still in use, and `renewUnusedLogin` refuses anyone who has signed in.
- **Student home.** Days left to the next exam, up to three own targets (`StudentGoal`, `src/lib/portal/goals.ts`; only exams
  after the target count) and "fix the mistakes": the weakest subjects of the last exam with practice tests, the AI and notes.
- **Bigger letters.** A button beside dark mode (portals, public top bar, phone menu); kept in this browser only.

## Finding a class, a teacher's page, privacy and terms (2026-12-29)

- **Which class fits my child?** Three questions on `/courses#find` (`src/lib/content/class-finder.ts`). It offers a free class
  and a ready WhatsApp message; it does not promise a seat or a time.
- **`/teachers/[id]`** is a page for every published teacher, to share on Facebook or WhatsApp.
- **Privacy policy and terms** (full text in both languages, 12 and 14 parts) are edited under Website settings → Privacy & terms. The form opens with a draft
  (`src/data/policy-drafts.ts`) that visitors never see; the owner reads, changes and publishes it. The text is plain
  (`## ` heading, `- ` list) and never rendered as HTML. **Keep the drafts true** when the site starts or stops collecting something.
  Owner decisions of 2026-12-30: a fee is returned only before classes start and within 7 days of paying (written in the
  Terms draft; the office handles it, the site does not enforce it); visitors are not asked before the Facebook pixel starts.
- **Help on every admin page** (`adminHelp.pages` in the messages, keyed by address). A new menu page needs its own steps:
  `tests/admin-help.test.ts`.

## About page

- **`/about` (`src/components/public/about-page.tsx`, `src/styles/public/about.css`).** The story with four facts counted by the site (years since 2011, classes, subjects of the owner's list, published teachers); the owner's milestones as stops on a winding road (`AboutRoad`, Website settings, up to eight, sorted by year); how a lesson goes in four steps; the director and the teachers from the teachers' list; gallery photos when there are at least three. A small bus follows the scroll in CSS alone; it is not drawn where the browser cannot do that or the visitor asked for less motion.

## Money, sign-in and backup rules (owner's decisions, 2027-01-01)

- **Exam-only fees are income.** From 2027-01-01 a fee paid by an exam-only student counts in the daily and monthly reports, the year, the receipt check and the profit page, as its own line (*exam only*). Months before that date keep the totals they were reported with (`EXAM_ONLY_FROM` in `src/lib/reports/report-rows.ts`). Tuition and exam-only receipts share one book, so a number used in one is refused in the other. Test: `npm run test:exam-income:db`.
- **What a family reads about fees.** An amount is *due* only after its pay-by day. Before that the home, the fees page and the weekly report say how much this month's fee is and until when it can be paid (`src/components/fees/due-lines.tsx`).
- **Money reports are closed to staff.** The reports hub, month, year, profit, receipt check and month end need the individual permission *Money reports* (`reports`), which an admin can give to anybody under Roles. Without it a person who takes fees sees only their own receipts of the day.
- **Last year's dues on the fee desk.** The desk opens on this year. When a student's oldest owed month belongs to an earlier year, a button above the months says so; it opens that year with that month ticked.
- **Do next, two more lines.** Yesterday's cash that nobody counted, and last month's salaries, rent and bills when nothing is written yet.
- **Sign-in limits (`src/lib/login-limit.ts`).** Forty tries in ten minutes from one address and eight on one account from one address, so a whole centre behind one internet line can sign in. A correct password gives its try back, and a device the account has used before is never locked out by somebody else's wrong tries. Test: `npm run test:login:db`.
- **The backup a person downloads** holds every collection, like the weekly cloud copy. Passwords, sign-in secrets and keys are left out (`src/lib/cloud/backup-rules.ts`).

## Who sees which child, and what the log keeps (2027-01-01)

- **Confirmed children.** `/admin/accounts/links` lists every parent login with the students its mobile number matches. A tick and **Confirm** writes the pair on the login (`User.centerChildren`). While the switch on that page is off, a matching number is enough, as before. Once the owner turns it on (`CenterSettings.confirmedParentsOnly`), a parent sees only confirmed children, and *Do next* counts the pairs still waiting. One rule answers for the portal, pushes and absence messages: `src/lib/family/links.ts`. Test: `npm run test:parent-links:db`.
- **Money lines are never trimmed.** The monthly clean-up of the activity log leaves out everything about fees, payments, expenses, salaries and cash counts (`MONEY_LOG` in `src/lib/admin/cron.ts`).
- **Before and after.** A changed role or permission is written with the old and the new value, and the activity log shows both.

## Work that repeats, notices for a later day (2027-01-01)

- **Repeating tasks.** Adding a task on `/admin/tasks` asks how often: once, every day, every week or every month. Once it is reported done and its next day has come, the 01:00 job makes the next copy for the same person, with an empty checklist. There is never more than one open copy, so a task nobody does stays one late task. A short month uses its last day. **Stop repeating** or **Remove** ends it, and nobody gets a copy while their login is closed. Code: `src/lib/work-task-repeat.ts`, `nextRepeatDay` in `src/lib/work-tasks.ts`. Test: `npm run test:tasks:db`.
- **A class notice for a later day.** Pick a day in the notice box and press **Send**: it waits as a draft marked with its day, and the 07:05 job sends it, with the usual free push, dated by that morning. **Send** on the list sends it at once; clearing the day makes it a plain draft. If the job misses a morning, the notice goes out on the next one. Code: `src/lib/portal/scheduled-notices.ts`. Test: `npm run test:class-posts:db`.
