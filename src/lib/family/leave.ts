import 'server-only';
import mongoose from 'mongoose';
import { dhakaDay } from '@/lib/admin/today';
import { portalResultStudents } from '@/lib/exams/student-results';
import { StudentLeave } from '@/models/StudentLeave';
import { LEAVE_REASONS, leaveDaysAllowed, type LeaveNote, type LeaveReason } from './leave-rules';

export type FamilyLeave = { id: string; student: string; from: string; to: string; reason: LeaveReason; note: string };
const open = { cancelledAt: null };

/** What families said about these students for one day. */
export async function leavesOn(studentIds: readonly unknown[], day: string): Promise<Map<string, LeaveNote>> {
  if (!studentIds.length) return new Map();
  const rows = await StudentLeave.find({ student: { $in: studentIds }, from: { $lte: day }, to: { $gte: day }, ...open }).select('student reason note').sort({ createdAt: 1 }).lean();
  return new Map(rows.map((row) => [String(row.student), { reason: row.reason, note: row.note || '' }]));
}

/** Today's and coming ones, for the family's own page. The caller passes children it already knows are theirs. */
export async function comingLeaves(studentIds: readonly string[], now = new Date()): Promise<FamilyLeave[]> {
  if (!studentIds.length) return [];
  const rows = await StudentLeave.find({ student: { $in: studentIds }, to: { $gte: dhakaDay(now) }, ...open }).sort({ from: 1 }).limit(100).lean();
  return rows.map((row) => ({ id: String(row._id), student: String(row.student), from: row.from, to: row.to, reason: row.reason, note: row.note || '' }));
}

/** The child must be this guardian's own. Telling the same days again replaces what was said before. */
export async function tellLeave(parent: string, input: { student: string; from: string; to: string; reason: string; note: string }, now = new Date()): Promise<boolean> {
  if (!mongoose.isValidObjectId(input.student) || !LEAVE_REASONS.includes(input.reason as LeaveReason) || !leaveDaysAllowed(input.from, input.to, dhakaDay(now)) || input.note.length > 200) return false;
  if (!(await portalResultStudents({ id: parent, role: 'parent' })).some((child) => child.id === input.student)) return false;
  await StudentLeave.updateMany({ student: input.student, from: { $lte: input.to }, to: { $gte: input.from }, ...open }, { $set: { cancelledAt: now } });
  await StudentLeave.create({ student: input.student, from: input.from, to: input.to, reason: input.reason as LeaveReason, note: input.note, by: parent });
  return true;
}

/** "He can come after all." Only a guardian of that child, and only while it is not over. */
export async function cancelLeave(parent: string, id: string, now = new Date()): Promise<boolean> {
  if (!mongoose.isValidObjectId(id)) return false;
  const children = (await portalResultStudents({ id: parent, role: 'parent' })).map((child) => child.id);
  const done = await StudentLeave.updateOne({ _id: id, student: { $in: children }, to: { $gte: dhakaDay(now) }, ...open }, { $set: { cancelledAt: now } });
  return done.matchedCount === 1;
}
