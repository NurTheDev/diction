/**
 * Old rows leave the database for the cloud and can still be read: roll calls and homework of past years when
 * space runs short, and a student who left, before their record is erased.
 * Money never moves: payments, dues, fees and exam results stay in the database for good.
 */
import 'server-only';
import mongoose from 'mongoose';
import { CloudFile, type StoreName } from '@/models/CloudFile';
import { lineOf, pack, parts, unpack, type Line } from './rows';
import { currentStore, putFile, readFile, removeFile } from './store';

const table = (name: string) => mongoose.connection.db!.collection(name);

/** Send the matching rows, then delete exactly the ones that arrived. */
export async function moveRows(store: StoreName, collection: string, filter: Record<string, unknown>, group: string, deadline = Infinity): Promise<number> {
  let moved = 0;
  for await (const { data, ids } of parts(collection, table(collection).find(filter).sort({ _id: 1 }))) {
    await putFile(store, { kind: 'rows', group, name: `${group}-${ids[0]}`, rows: ids.length }, data);
    moved += (await table(collection).deleteMany({ _id: { $in: ids as mongoose.Types.ObjectId[] } })).deletedCount;
    if (Date.now() > deadline) break;
  }
  return moved;
}

const YEARLY = [{ group: 'attendance', table: 'centerattendances', day: 'day' }, { group: 'homework', table: 'centerhomeworks', day: 'dueDate' }] as const;
/** This year and the year before always stay, so progress and reports read what they always read. */
export async function moveOldYears(store: StoreName, thisYear: number, deadline: number): Promise<number> {
  let moved = 0;
  for (const { group, table: name, day } of YEARLY) {
    const oldest = await table(name).find({ [day]: { $lt: `${thisYear - 1}-01-01` } }, { projection: { [day]: 1 } }).sort({ [day]: 1 }).limit(1).next();
    if (!oldest || Date.now() > deadline) continue;
    const year = Number(String(oldest[day]).slice(0, 4));
    moved += await moveRows(store, name, { [day]: { $gte: `${year}-01-01`, $lt: `${year + 1}-01-01` } }, `${group}-${year}`, deadline);
  }
  return moved;
}

const read = async (files: { _id: unknown }[]): Promise<Line[]> => { const out: Line[] = []; for (const file of files) out.push(...unpack(await readFile(file._id))); return out; };
/** The years whose roll calls and homework are in the cloud. */
export async function archivedYears(): Promise<number[]> {
  const groups = await CloudFile.distinct('group', { kind: 'rows', group: /^(attendance|homework)-\d{4}$/ });
  return [...new Set(groups.map((group) => Number(String(group).slice(-4))))].sort((a, b) => b - a);
}
export type OldYear = { months: { month: string; came: number; held: number }[]; homework: { title: string; dueDate: string; done: boolean }[] };
/** One student's own year out of the archive. */
export async function oldYearOf(student: string, year: number): Promise<OldYear> {
  const files = await CloudFile.find({ kind: 'rows', group: { $in: [`attendance-${year}`, `homework-${year}`] } }).select('_id').sort({ name: 1 }).lean();
  return yearOf(student, await read(files));
}
/** Pure: what a student did, out of anybody's rows. A homework nobody ticked is not counted, as everywhere else. */
export function yearOf(student: string, lines: Line[]): OldYear {
  const months = new Map<string, { came: number; held: number }>(), homework: OldYear['homework'] = [];
  const classes = new Set<string>();
  for (const { c, d } of lines) if (c === 'centerattendances') {
    const mark = (d.marks as { student: unknown; status: string }[]).find((row) => String(row.student) === student);
    if (!mark) continue;
    classes.add(String(d.classGroup));
    const month = String(d.day).slice(0, 7), sum = months.get(month) || { came: 0, held: 0 };
    sum.held++; if (mark.status !== 'absent') sum.came++;
    months.set(month, sum);
  }
  for (const { c, d } of lines) if (c === 'centerhomeworks' && !d.deletedAt && classes.has(String(d.classGroup)) && (d.submitted as unknown[]).length)
    homework.push({ title: String(d.title), dueDate: String(d.dueDate), done: (d.submitted as unknown[]).some((id) => String(id) === student) });
  return { months: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, sum]) => ({ month, ...sum })), homework: homework.sort((a, b) => a.dueDate.localeCompare(b.dueDate)) };
}

/** What is written down when a removed student's record is erased. Payments and results are copied: the originals stay. */
const PERSONAL = ['centerstudents', 'centerpayments', 'centerfeewaivers', 'centerexamresults', 'centerprogresses', 'centerprogressobservations', 'centerprogressmeetings', 'centerduefollowups', 'centervoicenotes'];
/** With no cloud store there is nowhere to keep it, and the record is erased as before. */
export async function keepStudent(student_: unknown): Promise<boolean> {
  const store = await currentStore(), id = new mongoose.Types.ObjectId(String(student_));
  if (!store) return false;
  const lines: string[] = [];
  const student = await table('centerstudents').findOne({ _id: id });
  if (!student) return false;
  for (const name of PERSONAL) for (const row of await table(name).find(name === 'centerstudents' ? { _id: id } : { student: id }).toArray()) lines.push(lineOf(name, row));
  const exams = await table('centerexamresults').distinct('exam', { student: id });
  for (const exam of await table('centerexams').find({ _id: { $in: exams } }, { projection: { name: 1, date: 1, subjects: 1, status: 1, classGroup: 1 } }).toArray()) lines.push(lineOf('centerexams', exam));
  for (const roll of await table('centerattendances').find({ 'marks.student': id }, { projection: { day: 1, classGroup: 1, marks: { $elemMatch: { student: id } } } }).toArray()) lines.push(lineOf('centerattendances', roll));
  const group = student.classGroup ? await table('centerclassgroups').findOne({ _id: student.classGroup }, { projection: { name: 1 } }) : null;
  const older = await CloudFile.find({ kind: 'student', source: id }).select('_id').lean();
  await putFile(store, {
    kind: 'student', group: 'student', name: `student-${student.studentId}`.slice(0, 120), source: id, rows: lines.length,
    label: { studentId: student.studentId, name: [student.name?.bn, student.name?.en].filter(Boolean).join(' / '), phone: student.guardianPhone || '', className: group?.name?.bn || '', leaveDate: student.removal?.leaveDate || '' },
  }, pack(lines));
  for (const file of older) await removeFile(file._id);
  return true;
}
export const studentFile = async (fileId: string): Promise<Line[] | null> => {
  if (!mongoose.isValidObjectId(fileId)) return null;
  const file = await CloudFile.findOne({ _id: fileId, kind: 'student' }).select('_id').lean();
  return file ? read([file]) : null;
};
/** Put the record back as a removed student with new days to decide; the usual "bring back" form does the rest. */
export async function returnStudent(fileId: string, purgeAt: Date): Promise<'ok' | 'gone' | 'taken'> {
  const lines = await studentFile(fileId), row = lines?.find((line) => line.c === 'centerstudents')?.d;
  if (!lines || !row) return 'gone';
  const put = (c: string, d: Record<string, unknown>) => table(c).updateOne({ _id: d._id as mongoose.Types.ObjectId }, { $setOnInsert: d }, { upsert: true });
  // The number may have been given to somebody else since; then nothing at all is written.
  try { await put('centerstudents', { ...row, removal: { ...(row.removal as object), purgeAt } }); }
  catch (error) { if ((error as { code?: number }).code === 11000) return 'taken'; throw error; }
  for (const { c, d } of lines) if (['centerprogresses', 'centerprogressobservations', 'centerprogressmeetings', 'centerduefollowups'].includes(c)) await put(c, d);
  await removeFile(fileId).catch(() => {});
  return 'ok';
}
