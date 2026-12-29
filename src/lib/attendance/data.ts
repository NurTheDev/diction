import 'server-only';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { dhakaDay } from '@/lib/admin/today';
import { CenterActivityLog, CenterClassGroup, CenterStudent } from '@/models/CenterRecords';
import { CenterAttendance } from '@/models/CenterAttendance';
import { leavesOn } from '@/lib/family/leave';
import type { LeaveNote } from '@/lib/family/leave-rules';
import { cleanMarks, monthTotals, newlyAbsent, rollDayAllowed, type RollStatus } from './rules';

export type RollRow = { id: string; name: { bn: string; en: string }; roll: string; onHold: boolean; mark: RollStatus | null; /** The guardian said beforehand that the child will not come. */ leave?: LeaveNote };
export type RollSheet = { classId: string; className: { bn: string; en: string }; day: string; revision: number; students: RollRow[] };
/** `alertAbsent`: students newly marked absent on today's roll (a correction of an older day alerts nobody). */
export type RollSaveResult = { ok: true; revision: number; marked: number; alertAbsent: string[] } | { ok: false; code: 'DAY' | 'CLASS' | 'CONFLICT' | 'EMPTY' };

type StudentRow = { _id: unknown; name: { bn: string; en?: string }; roll?: string; status: string };

/** Students on a class's sheet: active ones can be marked; on-hold ones are listed but not markable. */
async function classStudents(classId: string): Promise<StudentRow[]> {
  return CenterStudent.find({ classGroup: classId, status: { $in: ['active', 'on_hold'] } })
    .select('name roll status').sort({ roll: 1, 'name.bn': 1 }).limit(500).lean<StudentRow[]>();
}

export async function rollSheet(classId: string, day: string): Promise<RollSheet | null> {
  if (!mongoose.isValidObjectId(classId)) return null;
  await connectDB();
  const [group, students, roll] = await Promise.all([
    CenterClassGroup.findOne({ _id: classId, active: true }).select('name').lean<{ name: { bn: string; en: string } } | null>(),
    classStudents(classId),
    CenterAttendance.findOne({ classGroup: classId, day }).select('marks revision').lean(),
  ]);
  if (!group) return null;
  const leaves = await leavesOn(students.map((s) => s._id), day);
  const marks = new Map((roll?.marks || []).map((m) => [String(m.student), m.status]));
  return {
    classId, className: group.name, day, revision: roll ? roll.revision : -1,
    students: students.map((s) => ({
      id: String(s._id), name: { bn: s.name.bn, en: s.name.en || '' }, roll: s.roll || '',
      onHold: s.status === 'on_hold', mark: marks.get(String(s._id)) ?? null, leave: leaves.get(String(s._id)),
    })),
  };
}

/**
 * Save one class's roll. `revision` is what the operator loaded (-1 = no roll yet): a roll someone else
 * saved in between is a CONFLICT, never overwritten. Only active students of this class are accepted.
 */
export async function saveRoll(input: { actorId: string; role: string; classId: string; day: string; revision: number;
  marks: { student: string; status: string }[]; now?: Date }): Promise<RollSaveResult> {
  if (!rollDayAllowed(input.day, dhakaDay(input.now || new Date()), input.role)) return { ok: false, code: 'DAY' };
  if (!mongoose.isValidObjectId(input.classId)) return { ok: false, code: 'CLASS' };
  await connectDB();
  if (!await CenterClassGroup.exists({ _id: input.classId, active: true })) return { ok: false, code: 'CLASS' };
  const active = new Set((await classStudents(input.classId)).filter((s) => s.status === 'active').map((s) => String(s._id)));
  const marks = cleanMarks(input.marks, active);
  if (!marks.length) return { ok: false, code: 'EMPTY' };
  // A call outcome belongs to a continuing absence, not a student forever. An attendance correction
  // retains it only if this very student was already absent; a present→absent transition starts fresh.
  const previousRoll = input.revision >= 0 ? await CenterAttendance.findOne({classGroup:input.classId,day:input.day,revision:input.revision}).select('marks').lean() : null;
  if(input.revision >= 0 && !previousRoll)return {ok:false,code:'CONFLICT'};
  const priorAbsences = new Map((previousRoll?.marks||[]).filter(m=>m.status==='absent').map(m=>[String(m.student),m.call]));
  const stored = marks.map(m=>({ student:new mongoose.Types.ObjectId(m.student), status:m.status,
    ...(m.status==='absent'&&priorAbsences.get(m.student)?{call:priorAbsences.get(m.student)}:{}) }));
  let revision: number;
  let before: { student: string; status: string }[] = [];
  if (input.revision < 0) {
    try {
      await CenterAttendance.create({ classGroup: input.classId, day: input.day, marks: stored, recordedBy: input.actorId, revision: 0 });
      revision = 0;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return { ok: false, code: 'CONFLICT' };
      throw error;
    }
  } else {
    const previous = await CenterAttendance.findOneAndUpdate(
      { classGroup: input.classId, day: input.day, revision: input.revision },
      { $set: { marks: stored, recordedBy: input.actorId }, $inc: { revision: 1 } },
      { new: false, runValidators: true },
    ).select('revision marks').lean();
    if (!previous) return { ok: false, code: 'CONFLICT' };
    revision = previous.revision + 1;
    before = previous.marks.map((m) => ({ student: String(m.student), status: m.status }));
  }
  const absent = marks.filter((m) => m.status === 'absent').length;
  await CenterActivityLog.create({ actor: input.actorId, action: 'attendance.roll', target: input.classId,
    after: { day: input.day, marked: marks.length, absent, revision } });
  const alertAbsent = input.day === dhakaDay(input.now || new Date()) ? newlyAbsent(before, marks) : [];
  return { ok: true, revision, marked: marks.length, alertAbsent };
}

/** One student's month (`YYYY-MM`) in one class, as Student Progress reads it. */
export async function monthRollTotals(studentId: string, classId: string, month: string) {
  if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(classId) || !/^\d{4}-\d{2}$/.test(month))
    return { daysHeld: null, daysAttended: null };
  await connectDB();
  const rolls = await CenterAttendance.find({ classGroup: classId, day: { $gte: `${month}-01`, $lte: `${month}-31` } })
    .select('marks').lean();
  return monthTotals(rolls.map((r) => ({ marks: r.marks.map((m) => ({ student: String(m.student), status: m.status })) })), studentId);
}

/** Every student's month in one class, one query — for the Student Progress roster. */
export async function classMonthRollTotals(classId: string, month: string): Promise<Map<string, { daysHeld: number | null; daysAttended: number | null }>> {
  const out = new Map<string, { daysHeld: number | null; daysAttended: number | null }>();
  if (!mongoose.isValidObjectId(classId) || !/^\d{4}-\d{2}$/.test(month)) return out;
  await connectDB();
  const rolls = (await CenterAttendance.find({ classGroup: classId, day: { $gte: `${month}-01`, $lte: `${month}-31` } })
    .select('marks').lean()).map((r) => ({ marks: r.marks.map((m) => ({ student: String(m.student), status: m.status })) }));
  const ids = new Set(rolls.flatMap((r) => r.marks.map((m) => m.student)));
  for (const id of ids) out.set(id, monthTotals(rolls, id));
  return out;
}
