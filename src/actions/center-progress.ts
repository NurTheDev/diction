'use server';
import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { CenterActivityLog, CenterClassGroup, CenterStudent } from '@/models/CenterRecords';
import { CenterProgress } from '@/models/CenterProgress';
import { asciiDigits } from '@/lib/admin/format';
import { progressScope, covers, publishedExams, currentMonth, todayDhaka, asOfFor, score } from '@/lib/progress/data';
import { AREA_KEYS, validMonth, validateAssessment, type Assessment } from '@/lib/progress/rules';

const read = (form: FormData, key: string) => String(form.get(key) || '').trim();
function integer(form: FormData, key: string, max: number): number | null {
  const raw = asciiDigits(read(form, key));
  if (!raw) return null;
  if (!/^\d+$/.test(raw) || Number(raw) > max) throw Error('INVALID_INPUT');
  return Number(raw);
}
function assessment(form: FormData): Assessment {
  return { daysHeld: integer(form, 'held', 31), daysAttended: integer(form, 'attended', 31),
    ratings: Object.fromEntries(AREA_KEYS.map(key => [key, integer(form, key, 5)])) as Assessment['ratings'],
    strengths: read(form, 'strengths'), improvements: read(form, 'improvements'),
    targets: read(form, 'targets'), support: read(form, 'support'), familyNote: read(form, 'familyNote'),
    writingFeedback: read(form, 'writingFeedback'), focusFeedback: read(form, 'focusFeedback') };
}
const errors = new Set(['INVALID_INPUT', 'INVALID_MONTH', 'INVALID_ATTENDANCE', 'INVALID_RATING', 'TOO_LONG',
  'STUDENT_UNAVAILABLE', 'STALE', 'NO_DRAFT', 'INCOMPLETE', 'REASON_REQUIRED', 'UNAUTHORIZED', 'FAILED']);
const route = (form: FormData) => {
  const locale = read(form, 'locale') === 'en' ? 'en' : 'bn';
  const section = read(form, 'section') === 'teacher' ? 'teacher' : 'admin/students';
  const classId = read(form, 'classId'), month = read(form, 'month');
  return `/${locale}/${section}/progress?class=${encodeURIComponent(classId)}&month=${encodeURIComponent(month)}`;
};
function refresh(studentId: string) {
  for (const locale of ['bn', 'en']) for (const path of ['/admin/students/progress', `/admin/students/${studentId}`,
    '/teacher/progress', '/dashboard/progress', '/parent/progress']) revalidatePath(`/${locale}${path}`);
}
/** Forms supply a revision; every sensitive field is independently verified against live DB state. */
export async function writeProgress(form: FormData): Promise<void> {
  let failure = '';
  try {
    const scope = await progressScope();
    const section = read(form, 'section');
    if (!scope || !['admin', 'superadmin', 'staff', 'exam_manager', 'teacher'].includes(scope.role) ||
        (scope.role === 'teacher') !== (section === 'teacher')) throw Error('UNAUTHORIZED');
    const id = read(form, 'student'), classId = read(form, 'classId'), month = read(form, 'month');
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(classId) || !covers(scope, classId)) throw Error('UNAUTHORIZED');
    if (!validMonth(month) || month > currentMonth()) throw Error('INVALID_MONTH');
    const [student, group] = await Promise.all([
      CenterStudent.findOne({ _id: id, classGroup: classId, status: { $ne: 'removed' } })
        .select('classGroup startMonth').lean<{startMonth: {year: number; month: number}} | null>(),
      CenterClassGroup.findOne({ _id: classId, active: true }).select('name shift').lean<{name: {bn: string; en?: string}; shift?: string} | null>(),
    ]);
    if (!student || !group || `${student.startMonth.year}-${String(student.startMonth.month).padStart(2, '0')}` > month)
      throw Error('STUDENT_UNAVAILABLE');
    const expected = integer(form, 'revision', 1_000_000);
    if (expected === null) throw Error('STALE');
    const operation = read(form, 'operation');
    if (operation === 'save') {
      const draft = assessment(form);
      validateAssessment(draft, month);
      let created = false;
      if (expected === 0) {
        const exists = await CenterProgress.exists({ student: id, month });
        if (!exists) {
          try {
            await CenterProgress.create({ student: id, classGroup: classId, month,
              revision: 1, draft, draftBy: scope.userId, draftDirty: true });
            created = true;
          } catch (error) {
            // Another request won the unique (student, month) insert; report a conflict below.
            if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error;
          }
        }
      }
      if (!created) {
        const updated = await CenterProgress.findOneAndUpdate({ student: id, month, classGroup: classId,
          revision: expected }, { $set: { draft, draftBy: scope.userId, draftDirty: true }, $inc: { revision: 1 } });
        if (!updated) throw Error('STALE');
      }
    } else if (operation === 'publish') {
      if (!scope.publish) throw Error('UNAUTHORIZED');
      const doc = await CenterProgress.findOne({ student: id, month, classGroup: classId, revision: expected });
      if (!doc) throw Error('STALE');
      const draft = doc.draft.toObject() as Assessment;
      validateAssessment(draft, month);
      if (draft.daysHeld === null || draft.daysHeld === 0 ||
          (month === currentMonth() && draft.daysHeld > Number(todayDhaka().slice(-2))) ||
          AREA_KEYS.some(key => draft.ratings[key] === null)) throw Error('INCOMPLETE');
      const reason = read(form, 'reason');
      if (doc.published && (!reason || reason.length > 500)) throw Error('REASON_REQUIRED');
      const exams = await publishedExams(id, classId, month);
      const snapshot = { assessment: draft, exams, className: group.name,
        asOf: asOfFor(month), index: score(draft, exams), by: scope.userId, at: new Date(), reason };
      const previous = doc.published?.toObject();
      const changed = await CenterProgress.findOneAndUpdate({ _id: doc._id, revision: expected },
        { $set: { published: snapshot, draftDirty: false }, ...(previous ? { $push: { history: previous } } : {}),
          $inc: { revision: 1 } });
      if (!changed) throw Error('STALE');
      // The published snapshot and former version are retained in the report itself; the
      // activity log is a second, retention-limited audit trail and cannot undo a committed report.
      try {
        await CenterActivityLog.create({ actor: scope.userId,
          action: previous ? 'progress.revised' : 'progress.published', target: doc._id,
          before: previous ? { revision: expected, reason } : null,
          after: { student: id, month, revision: expected + 1 } });
      } catch { console.error('Progress activity log failed for a committed report.'); }
    } else throw Error('INVALID_INPUT');
    refresh(id);
  } catch (error) {
    if (error && typeof error === 'object' && 'digest' in error) throw error;
    const code = error instanceof Error ? error.message : 'FAILED';
    failure = errors.has(code) ? code : 'FAILED';
    console.error('Progress write failed:', failure);
  }
  redirect(route(form) + (failure ? `&error=${failure}` : '&notice=saved'));
}
