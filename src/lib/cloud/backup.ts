/** The full copy in the cloud: every collection, once a week, in as many nights as it needs. */
import 'server-only';
import mongoose from 'mongoose';
import { gzipSync } from 'node:zlib';
import { CenterSettings } from '@/models/CenterRecords';
import { CloudFile, CloudRun, type StoreName } from '@/models/CloudFile';
import { lineOf, pack, parts, unpack } from './rows';
import { putFile, readFile, removeFile } from './store';

const DAY = 86_400_000;
export const KEEP_RUNS = 4;
/** Counters, sign-in traces and this job's own notes: nothing anybody would want back. */
const SKIP = new Set(['ratelimits', 'pageviews', 'loginevents', 'pushledgers', 'jobruns', 'cloudruns', 'cloudlinks']);
/** Files with a copy of their own (`file`): their bytes are not sent again every week. */
export const FILE_COLLECTIONS = ['learningmaterials', 'publicsheets', 'mediafiles'] as const;

export async function weeklyDue(now = new Date()): Promise<boolean> {
  const last = await CloudRun.findOne({}).sort({ startedAt: -1 }).lean();
  return !last || !last.finishedAt || now.getTime() - last.startedAt.getTime() > 6.5 * DAY;
}

/** Start a copy, or go on with one that was cut off. Stops at the deadline; the next night continues. */
export async function runBackup(store: StoreName, deadline: number, now = new Date()): Promise<{ finished: boolean; rows: number }> {
  const db = mongoose.connection.db!;
  const run = await CloudRun.findOne({ finishedAt: null }).sort({ startedAt: -1 }) || await CloudRun.create({ startedAt: now });
  const group = String(run._id), day = run.startedAt.toISOString().slice(0, 10);
  const names = (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray()).map((row) => row.name).filter((name) => !name.startsWith('system.') && !SKIP.has(name)).sort();
  for (const name of names) {
    if (run.done.includes(name)) continue;
    if (Date.now() > deadline) return { finished: false, rows: run.rows };
    // A collection cut off halfway is sent again from its start.
    for (const old of await CloudFile.find({ kind: 'backup', group, name: { $regex: `^backup-${day}-${name}-\\d+$` } }).select('_id').lean()) await removeFile(old._id);
    const projection: Record<string, number> = (FILE_COLLECTIONS as readonly string[]).includes(name) ? { data: 0 } : {};
    let rows = 0, bytes = 0, part = 0;
    for await (const { data, ids } of parts(name, db.collection(name).find({}, { projection }).sort({ _id: 1 }))) {
      const saved = await putFile(store, { kind: 'backup', group, name: `backup-${day}-${name}-${++part}`, rows: ids.length }, data);
      rows += ids.length; bytes += saved.bytes;
    }
    run.done.push(name); run.rows += rows; run.bytes += bytes;
    await run.save();
  }
  // Last of all: the restore script takes only a copy that carries this file.
  await putFile(store, { kind: 'backup', group, name: `backup-${day}-complete-1` }, pack([lineOf('_complete', { collections: run.done, rows: run.rows })]));
  run.finishedAt = new Date();
  await run.save();
  await CenterSettings.updateOne({ key: 'main' }, { $set: { lastBackupAt: run.finishedAt }, $setOnInsert: { key: 'main' } }, { upsert: true });
  await dropOldRuns();
  return { finished: true, rows: run.rows };
}

async function dropOldRuns() {
  for (const run of await CloudRun.find({ finishedAt: { $ne: null } }).sort({ startedAt: -1 }).skip(KEEP_RUNS).select('_id').lean()) {
    for (const file of await CloudFile.find({ kind: 'backup', group: String(run._id) }).select('_id').lean()) await removeFile(file._id);
    await CloudRun.deleteOne({ _id: run._id });
  }
}

/** A copy that leaves on somebody's laptop carries no way to sign in: no password hash, no second-step secret. */
function withoutSecrets(data: Buffer): Buffer {
  return gzipSync(unpack(data).map(({ c, d }) => {
    if (c === 'users') for (const key of ['passwordHash', 'resetTokenHash', 'resetExpiresAt', 'twoFactor']) delete d[key];
    if (c === 'cloudfiles') delete d.key;
    return lineOf(c, d);
  }).join(''));
}
/** One finished copy as one file, sent part by part. Gzip files put after each other are one gzip file. */
export async function backupStream(runId: string): Promise<ReadableStream<Uint8Array> | null> {
  if (!mongoose.isValidObjectId(runId) || !await CloudRun.exists({ _id: runId, finishedAt: { $ne: null } })) return null;
  const files = await CloudFile.find({ kind: 'backup', group: runId, name: { $not: /-complete-1$/ } }).select('_id').sort({ name: 1 }).lean();
  let at = 0;
  return new ReadableStream({
    async pull(controller) {
      if (at >= files.length) return controller.close();
      controller.enqueue(new Uint8Array(withoutSecrets(await readFile(files[at++]._id))));
    },
  });
}
