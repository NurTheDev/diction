import 'server-only';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { CenterMeeting } from '@/models/CenterMeeting';
import { CenterClassGroup, CenterStudent } from '@/models/CenterRecords';

type Name = { bn: string; en?: string };
const pick = (n: Name | undefined, locale: string) => ((locale === 'en' && n?.en) || n?.bn || '');
type Doc = { _id: unknown; teacher: unknown; teacherName?: string; startAt: Date; minutes?: number; place?: string; bookedBy?: unknown; student?: unknown; studentName?: string };

export type MeetingItem = { id: string; teacherName: string; startAt: string; minutes: number; place: string; booked: boolean; mine: boolean; studentName: string };

const toItem = (d: Doc, me = ''): MeetingItem => ({
  id: String(d._id), teacherName: d.teacherName || '', startAt: new Date(d.startAt).toISOString(), minutes: d.minutes || 15,
  place: d.place || '', booked: !!d.bookedBy, mine: !!me && String(d.bookedBy || '') === me, studentName: d.studentName || '',
});

/** A teacher's own slots from today on, soonest first, with who booked each. */
export async function teacherMeetings(teacherId: string, now = new Date()): Promise<MeetingItem[]> {
  await connectDB();
  const docs = await CenterMeeting.find({ teacher: teacherId, startAt: { $gte: new Date(now.getTime() - 86400000) } })
    .sort({ startAt: 1 }).limit(80).lean<Doc[]>();
  return docs.map((d) => toItem(d));
}

/** The teachers of each child's class: a parent may book only these teachers, and only for that child. */
async function childTeachers(studentIds: string[], locale: string) {
  const ids = studentIds.filter((id) => mongoose.isValidObjectId(id));
  if (!ids.length) return [];
  const students = await CenterStudent.find({ _id: { $in: ids }, status: { $ne: 'removed' } }).select('name classGroup')
    .lean<{ _id: unknown; name: Name; classGroup?: unknown }[]>();
  const groups = await CenterClassGroup.find({ _id: { $in: students.map((s) => s.classGroup).filter(Boolean) } }).select('teachers')
    .lean<{ _id: unknown; teachers?: unknown[] }[]>();
  const byClass = new Map(groups.map((g) => [String(g._id), (g.teachers || []).map(String)]));
  return students.map((s) => ({ id: String(s._id), name: pick(s.name, locale), teachers: byClass.get(String(s.classGroup || '')) || [] }));
}

/** For each child: future slots of that child's teachers that are free or booked by this parent. */
export async function parentMeetings(parentId: string, studentIds: string[], locale: string, now = new Date()) {
  await connectDB();
  const children = await childTeachers(studentIds, locale);
  const teacherIds = [...new Set(children.flatMap((c) => c.teachers))];
  const docs = teacherIds.length
    ? await CenterMeeting.find({ teacher: { $in: teacherIds }, startAt: { $gt: now }, $or: [{ bookedBy: null }, { bookedBy: parentId }] })
      .sort({ startAt: 1 }).limit(120).lean<Doc[]>()
    : [];
  return children.map((c) => ({
    id: c.id, name: c.name,
    slots: docs.filter((d) => c.teachers.includes(String(d.teacher)) && (!d.bookedBy || String(d.student) === c.id)).map((d) => toItem(d, parentId)),
  }));
}

/**
 * Book one free, future slot for one of this parent's children with that child's teacher. The
 * filter on `bookedBy: null` makes the claim atomic: a second parent racing for it gets 'taken'.
 */
export async function bookMeeting(parentId: string, allowedStudents: string[], slotId: string, studentId: string, locale: string, now = new Date()) {
  if (!allowedStudents.includes(studentId) || !mongoose.isValidObjectId(slotId)) return 'invalid' as const;
  await connectDB();
  const [child] = await childTeachers([studentId], locale);
  const slot = await CenterMeeting.findById(slotId).select('teacher').lean<{ teacher: unknown } | null>();
  if (!child || !slot || !child.teachers.includes(String(slot.teacher))) return 'invalid' as const;
  const won = await CenterMeeting.findOneAndUpdate(
    { _id: slotId, bookedBy: null, startAt: { $gt: now } },
    { $set: { bookedBy: parentId, student: studentId, studentName: child.name.slice(0, 120), bookedAt: now } },
    { new: true },
  ).lean();
  return won ? 'booked' as const : 'taken' as const;
}

/** A parent frees their own booking (future slots only); the slot opens again for others. */
export async function cancelMeeting(parentId: string, slotId: string, now = new Date()) {
  if (!mongoose.isValidObjectId(slotId)) return false;
  await connectDB();
  const res = await CenterMeeting.updateOne({ _id: slotId, bookedBy: parentId, startAt: { $gt: now } },
    { $set: { bookedBy: null, student: null, studentName: '', bookedAt: null } });
  return res.modifiedCount === 1;
}
