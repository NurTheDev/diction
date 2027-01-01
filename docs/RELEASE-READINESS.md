# Release readiness: what is ready, and what only the owner can finish

Last checked: 2027-01-01. The steps themselves are in `GO-LIVE.md` (for the owner) and `DEPLOYMENT.md`
(for an engineer). What each module does today is in `STATUS.md`.

## In the code now

- The public website, the admin dashboard and the student, parent and teacher portals, in Bangla and English.
- Sign-in with per-person permissions, sign-in limits, an activity log that keeps every money line, and a
  recycle bin instead of deletion.
- Fees, dues, expenses, salaries, cash counts and reports. Exam-only fees count as income from 2027-01-01.
- Backups: a download for the superadmin, a weekly locked copy to Google Drive or Cloudinary, and a weekly
  GitHub copy (`offsite-backup.yml`). The last two wait for the accounts below.

## Waiting for the owner

| What | Where | Until then |
| --- | --- | --- |
| Read, correct and approve the privacy policy and terms | Website settings → Privacy & terms; `PRIVACY-DRAFT.md` | The texts are drafts. Students are under 18, so settle this before real data is collected. |
| Consent for photos of students and staff | The offline form the center already uses | Do not publish a face without it. |
| Connect Google Drive, press *Take a full backup now* once | `OPERATIONS.md` §1 | The weekly copy has nowhere to go. It was tested against a pretend Drive only. |
| Add `BACKUP_MONGODB_URI` and `BACKUP_PASSPHRASE` to the GitHub repository | `RESTORE-DRILL.md` | The GitHub copy stops with a warning. |
| A free uptime monitor on `/api/health` | `DEPLOYMENT.md`, Health check | Nobody is told when the site is down. |
| A Sentry DSN (optional) | `DEPLOYMENT.md`, Optional: error monitoring | The package is installed and stays off. |
| Paste the routine script into the Google Sheet | `/admin/routine/sheet` | The routine is edited on the website. The script has not been tried inside a real Google Sheet. |
| Paste the exam script into the exam spreadsheet | `/admin/students/exam-routine/sheet` | The exam routine is made on the website. The script has not been tried inside a real Google Sheet. |
| Set up teachers' class counting: make and print the QR, mark one office computer that stays at the centre, save the place while standing there, give each guest teacher a login and a rate | `/admin/teacher-pay?tab=settings` and `?tab=accounts` | Classes are written by hand on the same page. It has not been tried on the centre's own Wi-Fi. |
| Check that the database and the website run in the same region | Atlas → cluster; Vercel → Settings → Functions (`DEPLOYMENT.md` §1.2, §3) | If they differ, every page that reads the database is slower. |
| Confirm each parent's children, then turn the switch on | `/admin/accounts/links` | A parent sees every student whose number matches theirs. |
| Automatic paid SMS | `GO-LIVE.md` (e) | Paused; families get free phone notifications. |

## Not proven

- No outside security review or penetration test. Sign-in has no second step (MFA).
- No load test on the real hosting, and no formal accessibility audit.
- Real providers (Gmail, BulkSMSBD, Gemini, YouTube, Drive, Google Sheets) are replaced by stand-ins in the tests.
- Some older browser tests look for screens that have changed; `STALE-TESTS.md` names them.

Where the older text of this page went: `git log -- docs/RELEASE-READINESS.md`.
