import 'server-only';
import mongoose from 'mongoose';
import { dhakaDay } from '@/lib/admin/today';
import { SAVED_SHIFT_WORDS, shiftKeyOfWord } from '@/lib/classes/class-shared';
import { teacherClassGroups } from '@/lib/exams/exam-scope';
import { weekDay } from '@/lib/portal/completed-week';
import { teacherSchedule } from '@/lib/routine/read';
import { ClassLesson } from '@/models/ClassLesson';
import { CenterStudent } from '@/models/CenterRecords';

/** A teacher may still write what was taught up to a week ago. */
export const LESSON_BACK_DAYS = 7;
export type LessonSlot = { slot: string; start: string; end: string; subjectBn: string; subjectEn: string; text: string; /** What this class did in the subject the time before. */ last: { day: string; text: string } | null };
export type FamilyLesson = { id: string; day: string; subject: string; text: string; teacher: string };

const noon = (day: string) => new Date(`${day}T06:00:00Z`);
const periodsOf = async (teacher: string, classId: string, day: string) => ((await teacherSchedule(teacher, 'bn', noon(day)))?.today.rows || []).filter((row) => row.classId === classId);

/** The periods this teacher has in this class that day, each with what is already written. No routine: what was written by hand. */
export async function lessonSlots(teacher: string, classId: string, day: string): Promise<LessonSlot[]> {
  if (!mongoose.isValidObjectId(classId)) return [];
  const [periods, written, before] = await Promise.all([
    periodsOf(teacher, classId, day),
    ClassLesson.find({ classGroup: classId, day, teacher }).lean(),
    ClassLesson.find({ classGroup: classId, teacher, day: { $lt: day, $gte: weekDay(day, -45) } }).select('day subject text').sort({ day: -1, _id: -1 }).limit(60).lean(),
  ]);
  const last = (subject: string) => { const row = before.find((one) => one.subject.bn === subject); return row ? { day: row.day, text: row.text } : null; };
  const slots = periods.map((row) => ({ slot: row.start, start: row.start, end: row.end, subjectBn: row.subjectBn, subjectEn: row.subjectEn,
    text: written.find((one) => one.slot === row.start)?.text || '', last: last(row.subjectBn) }));
  return [...slots, ...written.filter((one) => !slots.some((row) => row.slot === one.slot)).map((one) => ({ slot: one.slot, start: '', end: '', subjectBn: one.subject.bn, subjectEn: one.subject.en, text: one.text, last: last(one.subject.bn) }))];
}

/** Which of these classes this teacher has already written something for on that day. */
export const lessonClasses = async (teacher: string, day: string): Promise<Set<string>> => new Set((await ClassLesson.distinct('classGroup', { teacher, day })).map(String));

/** One period of the teacher's own routine, or (a class without one) a subject typed by hand in a class of theirs. */
export async function writeLesson(teacher: { id: string; name: string }, input: { classGroup: string; day: string; slot: string; subject: string; text: string }, now = new Date()): Promise<boolean> {
  const today = dhakaDay(now), text = input.text.trim(), typed = input.subject.trim();
  if (!mongoose.isValidObjectId(input.classGroup) || !/^\d{4}-\d{2}-\d{2}$/.test(input.day) || input.day > today || input.day < weekDay(today, -LESSON_BACK_DAYS) || !text || text.length > 500 || typed.length > 80) return false;
  const period = input.slot ? (await periodsOf(teacher.id, input.classGroup, input.day)).find((row) => row.start === input.slot) : undefined;
  const old = input.slot && !period ? await ClassLesson.findOne({ classGroup: input.classGroup, day: input.day, teacher: teacher.id, slot: input.slot }).select('subject').lean() : null;
  if (!period && !old && (input.slot || !typed || !(await teacherClassGroups(teacher.id)).includes(input.classGroup))) return false;
  const about = period ? { subject: { bn: period.subjectBn, en: period.subjectEn }, group: period.group, shifts: period.shifts.map((word) => shiftKeyOfWord(word, SAVED_SHIFT_WORDS) || word).filter(Boolean) }
    : old ? {} : { subject: { bn: typed, en: '' }, group: '', shifts: [] };
  await ClassLesson.updateOne({ classGroup: input.classGroup, day: input.day, teacher: teacher.id, slot: input.slot || typed },
    { $set: { ...about, text, teacherName: teacher.name.slice(0, 120) } }, { upsert: true, runValidators: true });
  return true;
}

/** What was taught to each of these students, newest first: their own class, shift and department. The caller has checked whose they are. */
export async function lessonsForStudents(studentIds: readonly string[], locale: string, days = 30, now = new Date()): Promise<Map<string, FamilyLesson[]>> {
  const students = studentIds.length ? await CenterStudent.find({ _id: { $in: studentIds }, status: { $ne: 'removed' } }).select('classGroup examShift group').lean<{ _id: unknown; classGroup?: unknown; examShift?: string; group?: string }[]>() : [];
  const rows = students.length ? await ClassLesson.find({ classGroup: { $in: students.map((row) => row.classGroup) }, day: { $gte: weekDay(dhakaDay(now), -days) } }).sort({ day: -1, slot: 1 }).limit(600).lean() : [];
  return new Map(students.map((student) => [String(student._id), rows.filter((row) => String(row.classGroup) === String(student.classGroup)
    && (!student.examShift || !row.shifts.length || row.shifts.includes(student.examShift)) && (!student.group || !row.group || row.group === student.group))
    .map((row) => ({ id: String(row._id), day: row.day, subject: (locale === 'en' && row.subject.en) || row.subject.bn, text: row.text, teacher: row.teacherName }))]));
}
