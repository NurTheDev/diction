import 'server-only';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';
import { teacherClassGroups } from '@/lib/exams/exam-scope';
import { CenterVoiceNote } from '@/models/CenterVoiceNote';
import { CenterClassGroup, CenterStudent } from '@/models/CenterRecords';

type Name = { bn: string; en?: string };
const pick = (n: Name | undefined, locale: string) => ((locale === 'en' && n?.en) || n?.bn || '');
type Doc = { _id: unknown; student: unknown; teacherName?: string; url: string; seconds: number; createdAt: Date };

/** The active students of this teacher's classes, grouped by class, for the recorder's picker. */
export async function teacherStudents(userId: string, locale: string) {
  await connectDB();
  const classIds = await teacherClassGroups(userId);
  if (!classIds.length) return [];
  const [groups, students] = await Promise.all([
    CenterClassGroup.find({ _id: { $in: classIds } }).select('name').lean<{ _id: unknown; name: Name }[]>(),
    CenterStudent.find({ classGroup: { $in: classIds }, status: 'active' }).select('name roll classGroup').sort({ roll: 1 }).limit(1000)
      .lean<{ _id: unknown; name: Name; roll?: string; classGroup: unknown }[]>(),
  ]);
  return groups.map((g) => ({
    id: String(g._id), name: pick(g.name, locale),
    students: students.filter((s) => String(s.classGroup) === String(g._id)).map((s) => ({ id: String(s._id), name: pick(s.name, locale), roll: s.roll || '' })),
  }));
}

/** One student, only if they are active in one of this teacher's classes. */
export async function teacherOwnsStudent(userId: string, studentId: string) {
  if (!mongoose.isValidObjectId(studentId)) return null;
  await connectDB();
  const classIds = await teacherClassGroups(userId);
  return CenterStudent.findOne({ _id: studentId, classGroup: { $in: classIds }, status: 'active' })
    .select('name classGroup guardianPhone altPhone').lean<{ _id: unknown; name: Name; classGroup: unknown; guardianPhone?: string; altPhone?: string } | null>();
}

/** A teacher's own recent notes, with the student's name. */
export async function teacherVoiceNotes(userId: string, locale: string) {
  await connectDB();
  const docs = await CenterVoiceNote.find({ teacher: userId }).sort({ createdAt: -1 }).limit(40).lean<Doc[]>();
  const students = await CenterStudent.find({ _id: { $in: docs.map((d) => d.student) } }).select('name').lean<{ _id: unknown; name: Name }[]>();
  const names = new Map(students.map((s) => [String(s._id), pick(s.name, locale)]));
  return docs.map((d) => ({ id: String(d._id), student: names.get(String(d.student)) || '—', url: d.url, seconds: d.seconds, at: new Date(d.createdAt).toISOString() }));
}

/** The notes for these students (a parent's own children), newest first. */
export async function voiceNotesFor(studentIds: string[], locale: string) {
  const ids = studentIds.filter((id) => mongoose.isValidObjectId(id));
  if (!ids.length) return [];
  await connectDB();
  const [students, docs] = await Promise.all([
    CenterStudent.find({ _id: { $in: ids } }).select('name').lean<{ _id: unknown; name: Name }[]>(),
    CenterVoiceNote.find({ student: { $in: ids } }).sort({ createdAt: -1 }).limit(60).lean<Doc[]>(),
  ]);
  return students.map((s) => ({
    id: String(s._id), name: pick(s.name, locale),
    notes: docs.filter((d) => String(d.student) === String(s._id)).map((d) => ({ id: String(d._id), teacher: d.teacherName || '', url: d.url, seconds: d.seconds, at: new Date(d.createdAt).toISOString() })),
  }));
}
