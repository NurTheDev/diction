/**
 * Build an EMPTY database again from an automatic backup.
 *
 *   MONGODB_URI=… npx tsx scripts/restore-backup.ts diction-full-backup-2027-01-08.jsonl.gz
 *   MONGODB_URI=… NEXTAUTH_SECRET=… npx tsx scripts/restore-backup.ts ./Diction-Backup-folder
 *
 * The first form takes the file downloaded from /admin/backup. The second takes the folder downloaded from
 * Google Drive (locked .dcb files); it needs the site's own NEXTAUTH_SECRET and also brings back the PDFs.
 * It never writes into a database that already holds something.
 */
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { unpack, type Line } from '../src/lib/cloud/rows';
import { open } from '../src/lib/cloud/seal';

type Doc = { _id: mongoose.Types.ObjectId } & Record<string, unknown>;
export type Restored = { rows: number; files: number; password: string | null };

export async function restoreBackup(db: mongoose.mongo.Db, path: string, secret = ''): Promise<Restored> {
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray())
    if (!name.startsWith('system.') && await db.collection(name).findOne({}, { projection: { _id: 1 } })) throw Error(`The database is not empty (${name}). Nothing was written.`);
  const folder = statSync(path).isDirectory(), names = folder ? readdirSync(path).filter((name) => name.endsWith('.dcb')).sort() : [];
  const unseal = (name: string) => open(readFileSync(join(path, name)), { secret });
  let packs: (() => Line[])[] = [() => unpack(readFileSync(path))];
  if (folder) {
    const day = names.map((name) => /^backup-(\d{4}-\d\d-\d\d)-complete-1-/.exec(name)?.[1]).filter(Boolean).sort().at(-1);
    if (!day) throw Error('No complete backup in this folder. Nothing was written.');
    packs = names.filter((name) => name.startsWith(`backup-${day}-`) && !name.includes('-complete-1-')).map((name) => () => unpack(unseal(name)));
  }
  let rows = 0, files = 0, password: string | null = null;
  for (const read of packs) {
    const byTable = Map.groupBy(read(), (line) => line.c);
    for (const [table, lines] of byTable) {
      const docs = lines.map((line) => line.d as Doc);
      // The downloaded file carries no passwords, so everybody gets a new one; the owner's is shown once.
      for (const user of table === 'users' ? docs : []) if (!user.passwordHash) {
        const fresh = randomBytes(9).toString('base64url');
        if (user.role === 'superadmin') password ??= fresh;
        user.passwordHash = await bcrypt.hash(user.role === 'superadmin' ? password! : fresh, 10);
        user.mustChangePassword = true;
      }
      for (let at = 0; at < docs.length; at += 500)
        await db.collection<Doc>(table).bulkWrite(docs.slice(at, at + 500).map((doc) => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } })), { ordered: false });
      rows += docs.length;
    }
  }
  for (const name of names) {
    const [, table, id] = /^file-([a-z]+)-([a-f\d]{24})-/.exec(name) || [];
    if (!table) continue;
    files += (await db.collection(table).updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { data: new mongoose.mongo.Binary(unseal(name)) } })).matchedCount;
    await db.collection('cloudfiles').updateMany({ kind: 'file', source: new mongoose.Types.ObjectId(id) }, { $set: { only: false } });
  }
  return { rows, files, password };
}

async function main() {
  const path = process.argv[2], uri = process.env.MONGODB_URI;
  if (!path || !uri) throw Error('Usage: MONGODB_URI=… npx tsx scripts/restore-backup.ts FILE_OR_FOLDER');
  await mongoose.connect(uri, { dbName: 'dictioncoaching' });
  const done = await restoreBackup(mongoose.connection.db!, path, process.env.NEXTAUTH_SECRET);
  console.log(`Restored ${done.rows} records and ${done.files} files.`);
  if (done.password) console.log(`Super admin password for the first sign-in: ${done.password}`);
}
if (process.argv[1]?.endsWith('restore-backup.ts')) main().catch((error: Error) => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
