/** The nightly cloud work. Without a cloud store it does nothing at all, and nothing is deleted. */
import 'server-only';
import mongoose from 'mongoose';
import { bytesUsed, FREE_BYTES } from '@/lib/center/database-usage';
import { dhakaCalendar } from '@/lib/center/month-status';
import { connectDB } from '@/lib/db';
import { moveOldYears } from './archive';
import { runBackup, weeklyDue } from './backup';
import { copyFiles, letGoOfFiles } from './files';
import { currentStore } from './store';

/** From 70% full the site makes room by itself, down to 55%, so it does not start again the next night. */
export const MAKE_ROOM_AT = 0.7;
export const ROOM_ENOUGH = 0.55;
/** With nowhere to put things the owner is told at 70%, otherwise only when making room did not help. */
const FULL = 0.9;
const used = async () => bytesUsed(await mongoose.connection.db!.command({ dbStats: 1 }) as { dataSize?: number });

export async function runCloudWork({ deadline, backup, now = new Date(), limit = FREE_BYTES }: { deadline: number; backup?: boolean; now?: Date; limit?: number }) {
  await connectDB();
  const store = await currentStore();
  if (!store) return { store: null, full: await used() > limit * MAKE_ROOM_AT };
  const files = await copyFiles(store, deadline);
  const copy = Date.now() < deadline && (backup || await weeklyDue(now)) ? await runBackup(store, deadline, now) : null;
  const before = await used();
  let freed = 0, moved = 0;
  if (before > limit * MAKE_ROOM_AT) {
    const need = before - limit * ROOM_ENOUGH;
    freed = await letGoOfFiles(need, deadline);
    if (freed < need) moved = await moveOldYears(store, dhakaCalendar(now).year, deadline);
  }
  return { store, files, copy, madeRoom: { freed, moved }, full: await used() > limit * FULL };
}
