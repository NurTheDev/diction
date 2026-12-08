import 'server-only';
import mongoose from 'mongoose';
import { Lead } from '@/models/Lead';
import { CenterClassGroup, CenterExam, CenterExamResult, CenterPayment } from '@/models/CenterRecords';
import { User } from '@/models/User';
import { DailyRoutine } from '@/models/Routine';
import type { TaskKind } from '@/lib/work-tasks';

export type RecordMatch = 'performed' | 'saved';
export type LinkedWorkRecord = { id: string; key: string; target: string; day: string; shift: string; match: RecordMatch };
export type RecordCheck = { status: 'ok'; record: LinkedWorkRecord } | { status: 'missing'|'not-yours'|'private'|'unsupported'|'ambiguous' };
const objectId = (key: string) => mongoose.isValidObjectId(key);

/** Only this server-side lookup decides whether a task refers to a real saved centre record.
 * A found record is not proof the job is *complete*: a visitor note might not be a call and a single
 * saved mark is not an entire exam. `performed` means the assignee authored a qualifying entry since
 * assignment; `saved` means an admin found a record but the assignee's work is not attributable.
 * Neither result is an automatic completion or an authorization to open the record.
 */
export async function checkWorkRecord(input: {
  kind: TaskKind; key: string; assignee: string; assignedAt: Date; role: string;
}): Promise<RecordCheck> {
  const { kind, assignee, assignedAt, role } = input;
  const key = input.key.trim();
  const admin = role === 'admin' || role === 'superadmin';
  if (!key || key.length > 120 || /[\x00-\x1f]/.test(key)) return { status: 'missing' };
  if (kind === 'other') return { status: 'unsupported' };
  if (kind === 'visitor') {
    if (!admin && role !== 'staff') return { status: 'private' };
    if (!objectId(key) && !/^V-\d{4}-\d{4,}$/.test(key)) return { status: 'missing' };
    const lead = await Lead.findOne(objectId(key) ? { _id: key, deletedAt: null } : { leadId: key, deletedAt: null })
      .select('_id leadId notes doNotContact').lean<{_id: unknown; leadId: string; notes: {by: unknown; at: Date; outcome?: string}[]; doNotContact?: boolean}>();
    if (!lead || lead.doNotContact) return { status: 'missing' };
    const performed = (lead.notes || []).some(note => String(note.by) === assignee && note.outcome && new Date(note.at).getTime() >= assignedAt.getTime());
    if (!admin && !performed) return { status: 'not-yours' };
    return { status: 'ok', record: { id: String(lead._id), key: lead.leadId, target: String(lead._id), day: '', shift: '', match: performed ? 'performed' : 'saved' } };
  }
  if (kind === 'exam' || kind === 'marks') {
    if (!objectId(key)) return { status: 'missing' };
    if (!admin && !(role === 'exam_manager' || (role === 'teacher' && kind === 'marks'))) return { status: 'private' };
    const exam = await CenterExam.findOne({ _id: key, deletedAt: null }).select('_id classGroups createdBy createdAt').lean<{_id: unknown; classGroups: unknown[]; createdBy?: unknown; createdAt: Date}>();
    if (!exam) return { status: 'missing' };
    let performed = false;
    if (kind === 'exam') performed = String(exam.createdBy) === assignee && exam.createdAt.getTime() >= assignedAt.getTime();
    else {
      const assigneeRole = role === 'teacher' ? 'teacher' : (await User.findById(assignee).select('role').lean())?.role;
      const filter: Record<string,unknown> = { exam: key, recordedBy: assignee, updatedAt: { $gte: assignedAt } };
      if (assigneeRole === 'teacher') {
        const groups = await CenterClassGroup.find({ teachers: assignee, deletedAt: null, _id: { $in: exam.classGroups || [] } }).select('_id').limit(1000).lean();
        if (!groups.length) return { status: 'not-yours' };
        filter.classGroup = { $in: groups.map(group => group._id) };
      }
      performed = !!await CenterExamResult.exists(filter);
    }
    if (!admin && !performed) return { status: 'not-yours' };
    return { status: 'ok', record: { id: String(exam._id), key: String(exam._id), target: String(exam._id), day: '', shift: '', match: performed ? 'performed' : 'saved' } };
  }
  if (kind === 'routine') {
    if (!admin) return { status: 'private' }; // Routine editing is currently admin-only.
    if (!objectId(key)) return { status: 'missing' };
    const routine = await DailyRoutine.findOne({ _id: key, deletedAt: null }).select('_id date classGroup shift createdBy createdAt').lean<{_id:unknown; date:string; classGroup:unknown; shift:string; createdBy:unknown; createdAt:Date}>();
    if (!routine) return { status: 'missing' };
    const performed = String(routine.createdBy) === assignee && routine.createdAt.getTime() >= assignedAt.getTime();
    return { status: 'ok', record: { id: String(routine._id), key: String(routine._id), target: String(routine.classGroup), day: routine.date, shift: routine.shift, match: performed ? 'performed' : 'saved' } };
  }
  if (kind === 'fee') {
    if (!admin) return { status: 'private' }; // Never give a teacher/staff a receipt existence oracle.
    const query = objectId(key) ? { _id: key, status: 'valid', createdAt: { $gte: assignedAt } } :
      { receiptNo: key, status: 'valid', createdAt: { $gte: assignedAt } };
    const payments = await CenterPayment.find(query).select('_id receiptNo student academicYear receivedBy groupId')
      .limit(objectId(key) ? 1 : 30).lean<{_id:unknown;receiptNo:string;student:unknown;academicYear:number;receivedBy:unknown;groupId:string}[]>();
    const payment = payments[0];
    if (!payment) return { status: 'missing' };
    // One receipt may hold multiple lines, but never guess across different families or batches.
    if (!objectId(key) && (payments.length === 30 || payments.some(row => row.groupId !== payment.groupId || String(row.student) !== String(payment.student)))) return { status: 'ambiguous' };
    return { status: 'ok', record: { id: String(payment._id), key: payment.receiptNo, target: String(payment.student), day: String(payment.academicYear), shift: '',
      match: String(payment.receivedBy) === assignee ? 'performed' : 'saved' } };
  }
  return { status: 'unsupported' };
}

export function workRecordHref(kind: TaskKind, record: LinkedWorkRecord, role: string): string {
  if (kind === 'visitor' && ['admin','superadmin','staff'].includes(role)) return `/admin/leads/${record.target}`;
  if ((kind === 'exam' || kind === 'marks') && role === 'teacher' && kind === 'marks') return `/teacher/exams/${record.target}`;
  if ((kind === 'exam' || kind === 'marks') && ['admin','superadmin','exam_manager'].includes(role)) return `/admin/center-exams/${record.target}`;
  if (kind === 'routine' && ['admin','superadmin'].includes(role)) return `/admin/routine/daily?date=${record.day}&classId=${record.target}&shift=${encodeURIComponent(record.shift)}`;
  if (kind === 'fee' && ['admin','superadmin'].includes(role)) return `/admin/students/${record.target}?tab=payments&year=${record.day}`;
  return '';
}
