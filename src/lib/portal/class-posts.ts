import 'server-only';
/**
 * Who a notice or a PDF is for, and who may send one.
 *
 * Both are addressed to a class: everybody in it, or one of its shifts. Rows written for an old portal batch
 * keep that batch and stay readable by the same people as before; nothing new is written for a batch.
 */
import mongoose, {type FilterQuery} from 'mongoose';
import {assignedBatchFilter} from '@/lib/academic/batch-teachers';
import {classChoices, type ClassChoice} from '@/lib/classes/class-choices';
import {isShiftKey, oneShift, shiftLabelsOf, shownShift} from '@/lib/classes/class-shared';
import {shiftsOf} from '@/lib/exam-routine/rules';
import {teacherClassGroups} from '@/lib/exams/exam-scope';
import {portalResultStudents} from '@/lib/exams/student-results';
import {Batch, Student} from '@/models/Academic';
import {CenterClassGroup, CenterStudent} from '@/models/CenterRecords';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';

export type PostReader = {id: string; role: string};
export type PostTarget = {batch?: unknown; classGroup?: unknown; shift?: string};
export type PostClass = {id: string; name: string; shifts: {value: string; name: string}[]};

const isOffice = (role: string) => role === 'admin' || role === 'superadmin';
const shiftNames = {bn: shiftLabelsOf((key) => bn.classAdmin[key]), en: shiftLabelsOf((key) => en.classAdmin[key])};
const shiftName = (shift: string, locale: string) => isShiftKey(shift) ? shiftNames[locale === 'en' ? 'en' : 'bn'][shift] : shownShift(shift);

/** The rows this person may open, checked against their classes on every request. Says nothing about drafts. */
export async function readablePosts(user: PostReader): Promise<FilterQuery<unknown>> {
  if (isOffice(user.role)) return {};
  if (user.role === 'teacher') {
    const [classes, batches] = await Promise.all([teacherClassGroups(user.id), Batch.find({...assignedBatchFilter(user.id), active: true}).distinct('_id')]);
    return {$or: [{classGroup: {$in: classes}}, {batch: {$in: batches}}]};
  }
  if (user.role !== 'student' && user.role !== 'parent') return {_id: {$in: []}};
  const [people, batches] = await Promise.all([portalResultStudents(user), Student.find(user.role === 'student' ? {user: user.id} : {parent: user.id}).distinct('batches')]);
  const students = people.length ? await CenterStudent.find({_id: {$in: people.map((person) => person.id)}, status: {$ne: 'removed'}})
    .select('classGroup examShift').lean<{classGroup: unknown; examShift?: string}[]>() : [];
  return {$or: [{batch: {$in: batches}}, ...students.map((student) => ({classGroup: student.classGroup, shift: {$in: ['', oneShift(student.examShift)]}}))]};
}

/** What this writer may change: the office everything, a teacher only what they sent to a class they still teach. */
export async function ownPosts(writer: PostReader): Promise<FilterQuery<unknown>> {
  return isOffice(writer.role) ? {} : {createdBy: writer.id, classGroup: {$in: await teacherClassGroups(writer.id)}};
}

/** The class (and shift) chosen, only when it is running, the shift is one of its own and this writer teaches there. */
export async function postTarget(writer: PostReader, classGroup: string, shift: string): Promise<{classGroup: string; shift: string} | null> {
  if (!mongoose.isValidObjectId(classGroup)) return null;
  const group = await CenterClassGroup.findOne({_id: classGroup, active: true, ...(isOffice(writer.role) ? {} : {teachers: writer.id})})
    .select('shift shifts').lean<{shift?: string; shifts?: string[]} | null>();
  return group && (!shift || shiftsOf(group).includes(shift)) ? {classGroup, shift: oneShift(shift)} : null;
}

/** The classes this writer may send to, each with its shifts when it has more than one. */
export async function postClasses(writer: PostReader, locale: string): Promise<PostClass[]> {
  const groups = await classChoices<ClassChoice>('', isOffice(writer.role) ? {} : {teachers: writer.id});
  return groups.map((group) => {
    const shifts = shiftsOf(group).filter((shift) => oneShift(shift));
    return {id: String(group._id), name: (locale === 'en' && group.name.en) || group.name.bn,
      shifts: shifts.length > 1 ? shifts.map((value) => ({value, name: shiftName(value, locale)})) : []};
  });
}

/** "Class 7 · Morning" for each row, or the old batch's name. */
export async function postAudienceNames(rows: PostTarget[], locale: string): Promise<(row: PostTarget) => string> {
  const [groups, batches] = await Promise.all([
    CenterClassGroup.find({_id: {$in: rows.flatMap((row) => row.classGroup ? [row.classGroup] : [])}}).select('name').lean<{_id: unknown; name: {bn: string; en?: string}}[]>(),
    Batch.find({_id: {$in: rows.flatMap((row) => row.batch ? [row.batch] : [])}}).select('titleBn titleEn').lean(),
  ]);
  const names = new Map([...groups.map((group) => [String(group._id), (locale === 'en' && group.name.en) || group.name.bn] as const),
    ...batches.map((batch) => [String(batch._id), (locale === 'en' && batch.titleEn) || batch.titleBn] as const)]);
  return (row) => [names.get(String(row.classGroup || row.batch)) || '—', row.shift && shiftName(row.shift, locale)].filter(Boolean).join(' · ');
}
