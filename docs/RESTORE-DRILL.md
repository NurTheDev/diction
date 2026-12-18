# Off-site backups and the restore drill (roadmap #42)

The free Atlas M0 cluster keeps no backups of its own. If it is lost, or someone deletes the wrong thing,
these copies are all there is. Everything here is free.

There are two copies, kept in two places:

| Copy | Where | How often | Made by |
|---|---|---|---|
| Whole database, encrypted | GitHub Actions artifact, kept 90 days | Every Monday 02:30 Dhaka | `.github/workflows/offsite-backup.yml` |
| Office records (JSON or Excel) | Your own drive or USB stick | Once a month | Super admin, **Admin → Backup** |

The weekly job also restores every copy into a throwaway database and counts the rows before it keeps
it, so a broken backup fails loudly (a red run on GitHub) instead of being discovered on the bad day.
It only reads production (`mongodump`); it never writes to it.

## One-time setup (about 10 minutes)

1. **A read-only database user.** In Atlas → *Database Access* → *Add New Database User*. Give it a
   name such as `diction_backup` and the built-in role **backup**, or *Specific privileges* → `read`
   on `dictioncoaching`. Never reuse the app's own user: a leaked backup login must not be able to write.
2. **Network access.** GitHub's machines have changing addresses, so Atlas → *Network Access* must allow
   `0.0.0.0/0`. Vercel already needs this (DEPLOYMENT.md §1), so it is normally already set.
3. **A passphrase.** On your computer run `openssl rand -base64 32`. Save the result in your password
   manager **and** on paper in the office safe. Without it the backups cannot be opened, by you or anyone.
4. **Two GitHub secrets.** In the repository, open *Settings* → *Secrets and variables* → *Actions*,
   then *New repository secret*:
   - `BACKUP_MONGODB_URI`: `mongodb+srv://diction_backup:<password>@<cluster-host>/dictioncoaching`
   - `BACKUP_PASSPHRASE`: the passphrase from step 3

   The database name is `dictioncoaching` by default. Set a repository *variable* `BACKUP_DB` only if
   yours is different.
5. **First run.** Open *Actions* → *offsite-backup* → *Run workflow*. After a few minutes the run should be
   green, its log lists every collection with a count, and *Artifacts* has
   `diction-YYYY-MM-DD.archive.gz.enc`.

If the secrets are missing, the job ends green with a yellow warning and does nothing.

**Storage.** A free GitHub account has 500 MB of artifact storage, and 13 weekly copies are kept at any
time. If the database grows past about 35 MB compressed, shorten `retention-days` in the workflow.

**Public repository.** If this repository is ever made public, anyone signed in to GitHub can download
the artifacts. They are encrypted for exactly that reason. Keep the passphrase secret.

## The restore drill (every three months, about 20 minutes)

A backup nobody has restored is a hope, not a backup. Put this in the calendar for the first Monday of
January, April, July and October. Do it on your own computer, never on the live database.

You need MongoDB running locally (`docker run -d -p 27017:27017 --name drill mongo:8`) and the
MongoDB Database Tools (`mongorestore`).

1. Download the newest artifact from *Actions* → the latest green *offsite-backup* run → *Artifacts*,
   and unzip it.
2. Check the file is complete: `sha256sum -c diction-YYYY-MM-DD.archive.gz.enc.sha256` must print `OK`.
3. Decrypt it:

   ```sh
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
     -in diction-YYYY-MM-DD.archive.gz.enc -out db.archive.gz
   ```

   It asks for the passphrase.
4. Restore it under a different name, so it can never be confused with the real data:

   ```sh
   mongorestore --uri="mongodb://127.0.0.1:27017" --archive=db.archive.gz --gzip \
     --nsFrom='dictioncoaching.*' --nsTo='drill.*'
   ```
5. Compare a few numbers with the live admin screens: active students, this month's payments, the
   number of portal accounts. For example:
   `mongosh drill --eval 'db.centerstudents.countDocuments({status:"active"})'`.
   A difference of a few days' work is expected; a whole missing collection is not.
6. Clean up: `docker rm -f drill` and delete `db.archive.gz` (it is not encrypted).
7. Write one line in the log below.

## On the bad day: restoring the live database

Stop and breathe. Nothing in this section is urgent enough to skip a step.

1. Put the site in a quiet state: tell staff not to save anything.
2. Take a fresh dump of whatever is left first (DEPLOYMENT.md §1 step 8), even if it looks broken. It
   may hold the last few days that the weekly copy does not.
3. Decrypt the chosen backup (drill steps 1–3).
4. Restore one collection at a time if only some are damaged, for example
   `--nsInclude='dictioncoaching.centerpayments'`. Only restore everything with `--drop` if the whole
   database is gone. Use the app's own user (it can write); the backup user cannot.
5. Open the admin screens and check students, dues and today's payments before telling staff to carry on.
6. Anything saved after the backup's date has to be entered again from the paper receipts and the SMS log.

## Drill log

Newest first: date, backup file used, what was compared, who did it.

- _No drill yet: do the first one after the first green run._
