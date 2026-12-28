# Operations & Handover Guide

The monthly and yearly rhythms of running the center's data: backups and their offline archive,
watching the free-tier storage ceiling, and the Recycle Bin's three verbs — hold, restore, purge.
If you are handing the site to another person, this page plus `docs/GO-LIVE.md` is the handover.

## 1. Backups

### The automatic copy in the cloud

Every night at 02:30 (`/api/admin/jobs/cloud`) the site sends locked copies to the center's own cloud space:

- **Every night:** each new PDF, lecture sheet and picture that is stored in the database.
- **Once a week:** the whole database, every collection. The newest four copies are kept. A big database takes
  more than one night; the job goes on where it stopped.
- **Before a removed student is erased** (30 days after removal): one file with everything about that student.

**Where it goes.** The owner's Google Drive when it is linked (free, 15 GB), otherwise the Cloudinary account from
the site's settings, otherwise nowhere: then nothing is sent and nothing is deleted. To link Google Drive once,
open **Backup** as super admin and follow the five steps under *Connect Google Drive*. The site gives a small
script to paste into script.google.com; it runs in the owner's own account and can read only the files in the
folder it makes, **Diction Backup**. If a Google account is changed, do the steps again with the new account and
copy the folder's files there first.

**Every file is locked** (AES-256-GCM). The key of each file is kept in the database and, wrapped with
`NEXTAUTH_SECRET`, inside the file itself. **Keep `NEXTAUTH_SECRET` somewhere safe outside Vercel**: with the Drive
folder and that secret an empty database can be rebuilt; without both, nobody can read the files, not even you.

**A file is written down only after it was read back and compared.** A copy that fails is reported under *Automatic
work* on the same page and by push, and nothing is deleted from the database for it.

**Download.** *Backup → Download* gives one weekly copy as a file. It carries no passwords and no PDF bytes.

**Rebuild** (into an empty database only; the script refuses any other):

```sh
# From the file downloaded on the Backup page. Prints a first password for the super admin.
MONGODB_URI="…" npx tsx scripts/restore-backup.ts diction-full-backup-2027-01-08.jsonl.gz
# From the Google Drive folder, with passwords, PDFs and pictures.
MONGODB_URI="…" NEXTAUTH_SECRET="…" npx tsx scripts/restore-backup.ts ./"Diction Backup"
```

Try the rebuild once, into a second free cluster, before you need it.

### Monthly backup export and offline archive

The Overview reminds the Super Admin when the last full backup is older than thirty days; an automatic copy
and a download both write that date (`lastBackupAt`). Once a month, and always before a data import:

1. Open **ব্যাকআপ / Backup** (`/[locale]/admin/backup`) as Super Admin. Nobody else can reach this page.
2. Download the JSON and the Excel workbook, open both, and check that the student count is what you expect.
3. Archive offline under the name the export gives you (`diction-backup-YYYY-MM-DD`): two copies on
   two different shelves, one of them an encrypted external drive. A backup that lives only in the cloud is one lost account away from no backup.
4. Write the date and the file sizes in the center's operations log.

A `mongodump` from a trusted machine (`docs/DEPLOYMENT.md` §1) also captures indexes. Take it quarterly.

## 2. Storage: watching the 512 MB free-tier ceiling

The Overview's **ডাটাবেস ব্যবহার / database usage** card reads the live storage against the M0 ceiling of
**512 MB**, with the record counts that explain it. Atlas counts a free cluster by the documents *before*
compression plus the indexes, and so does the card. It warns at **70% (about 358 MB)** and **90% (about
461 MB)**; if the read fails it says *unavailable* rather than inventing a zero.

- **What grows:** class PDFs (up to 2 MB each) and lecture sheets (up to 4 MB each) are stored in the database and
  fill it first, then achievement photos. Pictures go to Cloudinary when it is configured. Students, fees and
  exams grow slowly. The daily job trims the SMS and activity logs at **twelve months**.
- **What happens at 70%:** with a cloud connected, the nightly job makes room down to 55% by itself. It first lets go
  of the oldest PDFs and pictures that have a checked cloud copy (they still open on the site, a little slower), and
  if that is not enough, of roll calls and homework older than last year, one year a night. Those can be read
  on the student's *Progress* tab. **Students, fees, receipts and exam results never leave the database.**
- **Without a cloud** the job only warns at 70%. Connect Google Drive, or plan the upgrade: Atlas → *Upgrade*. A paid
  cluster needs **no code change**, only a new `MONGODB_URI` in Vercel and a redeploy. Export a full backup
  before the move and read one report after it.
- Atlas's own *Metrics → Storage* chart is the second opinion.

## 3. Recycle Bin: hold, restore, purge

Deleted center records are not destroyed — they move to the bin (`/[locale]/admin/recycle-bin`)
with a countdown.

- **Hold.** Every binned record keeps for **30 days** (`RECYCLE_RETENTION_DAYS`), showing the days
  left beside it. Deleting a record that other records reference is refused with counts, so a class
  group with students, or a student with payments, cannot be binned by accident.
- **Restore.** Staff and above can restore any row inside the window from the bin page: filter by
  kind, search, and *Restore* puts the record back exactly as it was, references intact.
- **Purge.** Two ways, both deliberate: the daily job (01:00 Asia/Dhaka) destroys everything whose
  30 days are up, including its Cloudinary assets; and *Delete forever* on the page is Super Admin
  only, behind a typed-name confirmation. There is no undo after either — which is why the monthly
  backup in §1 comes first.
- Handover note: the bin is the center's grace period. Teach a new operator to look there *before*
  answering "the record disappeared", and to never purge to make space — storage is §2's job.

## 4. Handover pack

When the site changes hands, hand over this list and nothing secret:

- This page, `docs/GO-LIVE.md`, `docs/DEPLOYMENT.md`, and the latest `verify-report.md`.
- Where each secret lives (Vercel environment, BulkSMSBD dashboard, Atlas) and the rotation rule:
  any credential that appeared in a chat, screenshot or email is rotated the same day.
- The cron table: `/api/admin/jobs/daily` at 01:00, `/api/admin/jobs/cloud` at 02:30 and `/api/admin/jobs/sms-flush`
  at 07:05 (Asia/Dhaka), all bearer-protected by `CRON_SECRET`; a run without the secret answers 401.
- **Did they run?** `/admin/backup` → *Automatic work* (super admin) shows the last run of each job and what
  failed. Super admins with notifications on are told by free push when a job fails or does not run.
- The feature gates and their owners (`.env.example`), the SMS automatic switches and who may pull
  the emergency brake, and the date and place of the last two offline backups.
