/**
 * Class PDFs, lecture sheets and pictures are stored inside the database and are what fills it first.
 * Every night each one gets a copy in the cloud. When space runs short the database lets go of its own
 * bytes, oldest first, and `storedFile` reads them from the cloud without the visitor noticing.
 */
import 'server-only';
import mongoose from 'mongoose';
import { CloudFile, type StoreName } from '@/models/CloudFile';
import { FILE_COLLECTIONS } from './backup-rules';
import { isLost, putFile, readFile, removeFile } from './store';
import { sha256 } from './seal';

type Row = { _id: mongoose.Types.ObjectId; data?: { buffer: Uint8Array } | Buffer };
const bytesOf = (data: NonNullable<Row['data']>) => Buffer.from(Buffer.isBuffer(data) ? data : data.buffer);
const table = (name: string) => mongoose.connection.db!.collection<Row>(name);

/** Copy what has no copy yet, and drop the copies of records that are gone for good. */
export async function copyFiles(store: StoreName, deadline: number): Promise<{ copied: number; left: number }> {
  let copied = 0, left = 0;
  for (const name of FILE_COLLECTIONS) {
    const have = new Set((await CloudFile.find({ kind: 'file', group: name }).select('source').lean()).map((file) => String(file.source)));
    const live = await table(name).find({}, { projection: { _id: 1, has: { $gt: ['$data', null] } } }).toArray() as unknown as { _id: mongoose.Types.ObjectId; has: boolean }[];
    for (const row of live) {
      if (!row.has || have.has(String(row._id))) continue;
      if (Date.now() > deadline) { left++; continue; }
      const full = await table(name).findOne({ _id: row._id }, { projection: { data: 1 } });
      if (full?.data) { await putFile(store, { kind: 'file', group: name, name: `file-${name}-${row._id}`, source: row._id, rows: 1 }, bytesOf(full.data)); copied++; }
    }
    // Records in the recycle bin are still in the collection, so only a purged one loses its copy.
    const alive = new Set(live.map((row) => String(row._id)));
    for (const file of await CloudFile.find({ kind: 'file', group: name }).select('source').lean())
      if (!alive.has(String(file.source)) && Date.now() < deadline) await removeFile(file._id);
  }
  return { copied, left };
}

/** Free about `need` bytes. The cloud copy is read and compared once more before the database forgets its own. */
export async function letGoOfFiles(need: number, deadline: number): Promise<number> {
  let freed = 0;
  for (const file of await CloudFile.find({ kind: 'file', only: false }).sort({ source: 1 }).lean()) {
    if (freed >= need || Date.now() > deadline) break;
    const row = await table(file.group).findOne({ _id: file.source! }, { projection: { data: 1 } });
    if (!row?.data) continue;
    const own = bytesOf(row.data);
    let back = '';
    try { back = sha256(await readFile(file._id)); } catch (error) { if (!isLost(error)) throw error; }
    // A lost or broken copy is forgotten, and the next night makes a new one.
    if (sha256(own) !== back) { await CloudFile.deleteOne({ _id: file._id }); continue; }
    // Marked first: a reader between the two writes finds the file in one place or the other, never in neither.
    await CloudFile.updateOne({ _id: file._id }, { $set: { only: true } });
    await table(file.group).updateOne({ _id: file.source! }, { $unset: { data: '' } });
    freed += own.length;
  }
  return freed;
}

/** The bytes of a stored file, from the database or from the cloud. Null when there are none anywhere. */
export async function storedFile(collection: (typeof FILE_COLLECTIONS)[number], id: unknown, data: Row['data'] | null | undefined): Promise<Buffer | null> {
  if (data) return bytesOf(data);
  const copy = await CloudFile.findOne({ kind: 'file', group: collection, source: new mongoose.Types.ObjectId(String(id)) }).sort({ createdAt: -1 }).select('_id').lean();
  return copy ? readFile(copy._id) : null;
}
