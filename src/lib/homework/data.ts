import 'server-only';
import mongoose from 'mongoose';
import { dhakaDay } from '@/lib/admin/today';
import { connectDB } from '@/lib/db';
import { teacherClassGroups } from '@/lib/exams/exam-scope';
import { CenterHomework } from '@/models/CenterHomework';
import { CenterClassGroup, CenterStudent } from '@/models/CenterRecords';

type Name = { bn: string; en?: string };
const pick = (n: Name | undefined, locale: string) => ((locale === 'en' && n?.en) || n?.bn || '');

export type HomeworkItem = {
  id: string; classId: string; className: string; title: string; details: string; dueDate: string; link: string;
  teacher: string; submitted: number;
};

type Doc = { _id: unknown; classGroup: unknown; title: string; details?: string; dueDate: string; link?: string; createdByName?: string; submitted?: unknown[] };

async function classNames(ids: unknown[], locale: string): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const groups = await CenterClassGroup.find({ _id: { $in: ids } }).select('name').lean<{ _id: unknown; name: Name }[]>();
  return new Map(groups.map((g) => [String(g._id), pick(g.name, locale)]));
}

function toItem(d: Doc, names: Map<string, string>): HomeworkItem {
  return {
    id: String(d._id), classId: String(d.classGroup), className: names.get(String(d.classGroup)) || '—',
    title: d.title, details: d.details || '', dueDate: d.dueDate, link: d.link || '',
    teacher: d.createdByName || '', submitted: (d.submitted || []).length,
  };
}

/** The classes this teacher takes (the same list exams use), with names, for the post form. */
export async function teacherClasses(userId: string, locale: string): Promise<{ id: string; name: string }[]> {
  await connectDB();
  const ids = await teacherClassGroups(userId);
  const names = await classNames(ids, locale);
  return ids.map((id) => ({ id, name: names.get(id) || '—' }));
}

/** A teacher's own classes' homework, newest due date first. */
export async function teacherHomework(userId: string, locale: string, limit = 40): Promise<HomeworkItem[]> {
  await connectDB();
  const ids = await teacherClassGroups(userId);
  if (!ids.length) return [];
  const docs = await CenterHomework.find({ classGroup: { $in: ids } }).sort({ dueDate: -1, _id: -1 }).limit(limit).lean<Doc[]>();
  const names = await classNames(ids, locale);
  return docs.map((d) => toItem(d, names));
}

/** One homework with its class list, only if the class is this teacher's. */
export async function homeworkRoster(id: string, userId: string, locale: string) {
  if (!mongoose.isValidObjectId(id)) return null;
  await connectDB();
  const doc = await CenterHomework.findById(id).lean<Doc | null>();
  if (!doc || !(await teacherClassGroups(userId)).includes(String(doc.classGroup))) return null;
  const [names, students] = await Promise.all([
    classNames([doc.classGroup], locale),
    CenterStudent.find({ classGroup: doc.classGroup, status: 'active' }).select('name roll').sort({ roll: 1 })
      .lean<{ _id: unknown; name: Name; roll?: string }[]>(),
  ]);
  const done = new Set((doc.submitted || []).map(String));
  return {
    item: toItem(doc, names),
    students: students.map((s) => ({ id: String(s._id), name: pick(s.name, locale), roll: s.roll || '', done: done.has(String(s._id)) })),
  };
}

/**
 * The homework a student (or a parent's children) should see: their class's work due from two weeks
 * ago onward, soonest first, each marked done when the teacher ticked that child.
 */
export async function homeworkForStudents(studentIds: string[], locale: string) {
  const ids = studentIds.filter((id) => mongoose.isValidObjectId(id));
  if (!ids.length) return [];
  await connectDB();
  const students = await CenterStudent.find({ _id: { $in: ids }, status: { $ne: 'removed' } }).select('name classGroup')
    .lean<{ _id: unknown; name: Name; classGroup?: unknown }[]>();
  const classIds = [...new Set(students.map((s) => String(s.classGroup || '')).filter(Boolean))];
  const from = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const docs = classIds.length
    ? await CenterHomework.find({ classGroup: { $in: classIds }, dueDate: { $gte: from } }).sort({ dueDate: 1, _id: 1 }).limit(60).lean<Doc[]>()
    : [];
  const names = await classNames(classIds, locale);
  return students.map((s) => ({
    id: String(s._id), name: pick(s.name, locale),
    items: docs.filter((d) => String(d.classGroup) === String(s.classGroup)).map((d) => ({
      ...toItem(d, names), done: (d.submitted || []).map(String).includes(String(s._id)),
    })),
  }));
}

/** How many pieces of homework these students still have to hand in, today's included. */
export async function homeworkToHandIn(studentIds: string[], locale: string): Promise<number> {
  const today = dhakaDay();
  const children = await homeworkForStudents(studentIds, locale);
  return children.reduce((sum, child) => sum + child.items.filter((item) => !item.done && item.dueDate >= today).length, 0);
}
