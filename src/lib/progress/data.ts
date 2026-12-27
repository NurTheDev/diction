import mongoose from 'mongoose';
import {CenterExam, CenterExamResult, CenterSettings, CenterStudent} from '@/models/CenterRecords';
import { classChoices } from '@/lib/classes/class-choices';
import { classDuring, type Membership } from './membership';
import { CenterProgress, CenterProgressObservation, CenterProgressMeeting } from '@/models/CenterProgress';
import { getExamScope } from '@/lib/exams/exam-actor';
import { getCurrentUser } from '@/lib/current-user';
import { portalResultStudents } from '@/lib/exams/student-results';
import { dhakaCalendar } from '@/lib/center/month-status';
import { blankAssessment, score, WEIGHTS, validMonth, previousMonth, examEvidenceChanged, type Assessment, type ExamEvidence, type Index } from './rules';

export type ProgressScope = { userId: string; role: string; classes: string[] | null; publish: boolean };
/** Exam scope already rechecks live account, role switches and current class assignments. */
export async function progressScope(): Promise<ProgressScope | null> {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return null;
  const scope = await getExamScope();
  if (!scope) return null;
  // Progress has family-visible data: a settings read failure must not grant a disabled role.
  try {
    const settings = await CenterSettings.findOne({}).select('disabledRoles').lean() as {disabledRoles?: string[]} | null;
    if (settings?.disabledRoles?.includes(scope.role)) return null;
  } catch { return null; }
  return { userId: scope.userId, role: scope.role, classes: scope.classGroups,
    publish: ['admin', 'superadmin', 'exam_manager'].includes(scope.role) };
}
export function covers(scope: ProgressScope, classId: unknown): boolean {
  return scope.classes === null || scope.classes.includes(String(classId));
}
export type FamilyObservation={id:string;day:string;kind:string;note:string};
export type Snapshot = { assessment: Assessment; exams: ExamEvidence[]; className: { bn: string; en: string };
  priorTarget:string;observations:FamilyObservation[];asOf: string; index: Index; at: Date; reason: string };
export type Report = { id: string; month: string; revision: number; classGroup: string;
  draft: Assessment; published: Snapshot | null; draftDirty: boolean; history: Snapshot[] };
function plainAssessment(value: Assessment | undefined): Assessment {
  return { ...blankAssessment(), ...value, ratings: { ...blankAssessment().ratings, ...value?.ratings } };
}
function plainSnapshot(value: Snapshot | undefined | null): Snapshot | null {
  if (!value) return null;
  // Mongoose Maps can be Map instances or plain objects depending on lean/driver version.
  const raw = value.index?.components;
  const rawWeights = value.index?.weights;
  return { assessment: plainAssessment(value.assessment), exams: value.exams || [],
    className: value.className, priorTarget:value.priorTarget||'',observations:value.observations||[],
    asOf: value.asOf, at: value.at, reason: value.reason || '',
    index: { value: value.index?.value ?? null, coverage: value.index?.coverage ?? 0,
      components: raw instanceof Map ? Object.fromEntries(raw) : raw || {},
      weights: { ...WEIGHTS, ...(rawWeights instanceof Map ? Object.fromEntries(rawWeights) : rawWeights || {}) } } };
}
export function reportView(doc: Record<string, any>): Report {
  return { id: String(doc._id), month: doc.month, revision: doc.revision || 0,
    classGroup: String(doc.classGroup), draft: plainAssessment(doc.draft),
    published: plainSnapshot(doc.published), draftDirty: !!doc.draftDirty,
    history: (doc.history || []).map((item: Snapshot) => plainSnapshot(item)!).filter(Boolean) };
}
/** Until March the office also sees last year's closed classes: December is finished in January. */
export async function classList(scope: ProgressScope, keep?: string) {
  const groups = scope.classes ? await classChoices('',{_id:{$in:scope.classes}},{keep}) : await classChoices('',{},{past:dhakaCalendar(new Date()).month<=3,keep});
  return groups.map(group => ({ id: String(group._id), name: group.name as { bn: string; en?: string },
    shift: String(group.shift || ''), year: Number(group.academicYear) }));
}
/** Bounded class roster, including transferred students in a historical month. */
export async function roster(scope: ProgressScope, classId: string, month: string) {
  if (!mongoose.isValidObjectId(classId) || !covers(scope, classId) || !validMonth(month)) return [];
  const historicalReports=scope.role==='teacher'?[]:await CenterProgress.find({classGroup:classId,month}).select('student').limit(500).lean();
  const previousReportIds=historicalReports.map(item=>item.student);
  const students = await CenterStudent.find({ status: { $ne: 'removed' },
    $or: [{ classGroup: classId }, { 'classHistory.classGroup': classId }, { _id:{$in:previousReportIds} }] })
    .select('studentId name roll classGroup startMonth classHistory')
    .sort({ roll: 1, studentId: 1 }).limit(500).lean<(Membership & {_id:mongoose.Types.ObjectId;studentId:string;name:{bn:string;en?:string};roll?:string})[]>();
  const reportIds=new Set(previousReportIds.map(String));
  const eligible = students.filter(student => (classDuring(student, month) === classId ||
    (scope.role!=='teacher' && reportIds.has(String(student._id)))) &&
    (scope.role !== 'teacher' || String(student.classGroup) === classId));
  const ids = eligible.map(student => student._id);
  const [rows, previous, observations] = await Promise.all([
    CenterProgress.find({ classGroup: classId, month, student: { $in: ids } })
      .select('student classGroup month revision draft published history draftDirty').lean(),
    CenterProgress.find({ student: { $in: ids }, month: previousMonth(month), published: { $ne: null } })
      .select('student published').lean(),
    CenterProgressObservation.find({ student: { $in: ids }, classGroup:classId, day: { $gte: `${month}-01`, $lte: `${month}-31` } })
      .select('student day kind visibility note').lean(),
  ]);
  const byStudent = new Map(rows.map(row => [String(row.student), reportView(row)]));
  const prior = new Map(previous.map(row => [String(row.student), plainSnapshot(row.published)]));
  const noteCount = new Map<string,number>();
  const familyNotes=new Map<string,FamilyObservation[]>();
  for (const note of observations){
    const id=String(note.student);noteCount.set(id,(noteCount.get(id)||0)+1);
    if(note.visibility==='family'){const list=familyNotes.get(id)||[];
      list.push({id:String(note._id),day:String(note.day),kind:String(note.kind),note:String(note.note)});familyNotes.set(id,list)}
  }
  const evidence = await publishedExamsForClass(classId, month, ids);
  return eligible.map(student => ({ id: String(student._id), label: String(student.studentId),
    name: student.name as { bn: string; en?: string }, roll: String(student.roll || ''),
    report: byStudent.get(String(student._id)) || null, previous: prior.get(String(student._id)) || null,
    observationCount: noteCount.get(String(student._id)) || 0,
    examNeedsReview: byStudent.get(String(student._id))?.published ?
      examEvidenceChanged(byStudent.get(String(student._id))!.published!.exams,evidence.get(String(student._id))||[]) : false,
    notesNeedReview: byStudent.get(String(student._id))?.published ?
      familyNotesChanged(byStudent.get(String(student._id))!.published!.observations||[],familyNotes.get(String(student._id))||[]) : false }));
}
/** Operator view: drafts and retained revisions stay inside authorized admin screens. */
export async function history(studentId: string): Promise<Report[]> {
  const scope = await progressScope();
  if (!scope || !['admin', 'superadmin'].includes(scope.role) || !mongoose.isValidObjectId(studentId)) return [];
  const projection = 'month classGroup revision draft published history draftDirty';
  const [recent, oldest] = await Promise.all([
    CenterProgress.find({ student: studentId }).select(projection).sort({ month: -1 }).limit(36).lean(),
    CenterProgress.findOne({ student: studentId, published: { $ne: null } }).select(projection).sort({ month: 1 }).lean<Record<string, any> | null>(),
  ]);
  const docs = oldest && !recent.some(doc => String(doc._id) === String(oldest._id)) ? [...recent, oldest] : recent;
  return docs.map(reportView);
}
/** Public projection: not even an empty draft or staff revision is returned to portal callers. */
export async function publishedHistory(studentId: string): Promise<{id:string;month:string;published:Snapshot}[]> {
  if (!mongoose.isValidObjectId(studentId)) return [];
  const query = { student: studentId, published: { $ne: null } };
  // Only family-safe snapshot fields. Never retrieve the publisher or internal correction reason.
  const family = 'month published.assessment published.exams published.className published.priorTarget published.observations published.asOf published.index published.at';
  const [recent, oldest] = await Promise.all([
    CenterProgress.find(query).select(family).sort({ month: -1 }).limit(36).lean(),
    CenterProgress.findOne(query).select(family).sort({ month: 1 }).lean<{_id: mongoose.Types.ObjectId;month: string;published: Snapshot} | null>(),
  ]);
  // A long-enrolled student's actual first review must not disappear behind the 36-month read cap.
  const docs = oldest && !recent.some(doc => String(doc._id) === String(oldest._id)) ? [...recent, oldest] : recent;
  return docs.map(doc => ({ id: String(doc._id), month: String(doc.month),
    published: plainSnapshot(doc.published)! }));
}
/** The portal resolves the account's allowed student IDs BEFORE asking for reports. */
export async function portalHistory(user: { id: string; role: string }, requested?: string) {
  const live = await getCurrentUser();
  if (!live || live.mustChangePassword || live.id !== user.id || live.role !== user.role ||
      !['student', 'parent'].includes(live.role)) return { linked: [], selected: null, reports: [] as Awaited<ReturnType<typeof publishedHistory>> };
  const settings = await CenterSettings.findOne({}).select('disabledRoles').lean() as { disabledRoles?: string[] } | null;
  if (settings?.disabledRoles?.includes(user.role)) return { linked: [], selected: null, reports: [] as Awaited<ReturnType<typeof publishedHistory>> };
  const resolved = await portalResultStudents(user);
  // Legacy student phone matching may be ambiguous on a shared family number. Never guess which child.
  const linked = user.role === 'student' && resolved.length !== 1 ? [] : resolved;
  const selected = linked.find(item => item.id === requested) || linked[0] || null;
  return { linked, selected, reports: selected ? await publishedHistory(selected.id) : [],
    meetings: selected ? await sharedMeetings(selected.id) : [] };
}
/** One exam and result pass for a whole class; never N result queries for an N-student grid. */
export async function publishedExamsForClass(classId:string,month:string,studentIds:unknown[]):Promise<Map<string,ExamEvidence[]>>{
  const evidence=new Map<string,ExamEvidence[]>();
  if(!studentIds.length)return evidence;
  const exams=await CenterExam.find({status:'published',classGroups:classId,
    date:{$gte:`${month}-01`,$lte:`${month}-31`}}).select('_id name updatedAt').lean();
  if(!exams.length)return evidence;
  const rows=await CenterExamResult.find({classGroup:classId,student:{$in:studentIds},
    exam:{$in:exams.map(exam=>exam._id)}})
    .select('student exam percentage grade revision updatedAt').lean();
  const byExam=new Map(exams.map(exam=>[String(exam._id),exam]));
  for(const row of rows){
    const exam=byExam.get(String(row.exam));if(!exam)continue;
    const student=String(row.student),list=evidence.get(student)||[];
    list.push({id:String(exam._id),name:{bn:exam.name.bn,en:exam.name.en||''},
      absent:row.grade==='ABSENT',percentage:row.grade==='ABSENT'?null:Number(row.percentage),
      sourceRevision:Number(row.revision||0),sourceUpdatedAt:new Date(row.updatedAt).toISOString(),
      examUpdatedAt:new Date(exam.updatedAt).toISOString()});
    evidence.set(student,list);
  }
  return evidence;
}
export async function publishedExams(studentId:string,classId:string,month:string):Promise<ExamEvidence[]>{
  return (await publishedExamsForClass(classId,month,[studentId])).get(studentId)||[];
}
/** Scoped operator-only journal, including staff-only notes. Never called by the portal. */
export async function observationsFor(scope:ProgressScope,studentId:string,month:string){
  if(!mongoose.isValidObjectId(studentId)||!validMonth(month))return [];
  const student=await CenterStudent.findOne({_id:studentId,status:{$ne:'removed'}})
    .select('classGroup startMonth classHistory').lean<Membership|null>();
  if(!student)return [];
  const existing=scope.role==='teacher'?null:await CenterProgress.findOne({student:studentId,month}).select('classGroup').lean<{classGroup:unknown}|null>();
  const classId=existing?String(existing.classGroup):classDuring(student,month);
  if(!classId||!covers(scope,classId)||(scope.role==='teacher'&&String(student.classGroup)!==classId))return [];
  const rows=await CenterProgressObservation.find({student:studentId,classGroup:classId,
    day:{$gte:`${month}-01`,$lte:`${month}-31`}})
    .select('day kind visibility note recordedBy revision classGroup').sort({day:-1,createdAt:-1}).limit(100).lean();
  return rows.map(row=>({id:String(row._id),day:String(row.day),kind:String(row.kind),
    visibility:String(row.visibility),note:String(row.note),recordedBy:String(row.recordedBy),
    revision:Number(row.revision),classGroup:String(row.classGroup)}));
}
/** Shared meeting notes are positively projected; internalSummary and actor never reach families. */
export async function sharedMeetings(studentId:string){
  if(!mongoose.isValidObjectId(studentId))return [];
  const published=await CenterProgress.find({student:studentId,published:{$ne:null}}).select('month').lean();
  if(!published.length)return [];
  return (await CenterProgressMeeting.find({student:studentId,shared:true,month:{$in:published.map(row=>row.month)}})
    .select('month day mode studentAction teacherAction guardianAction nextReview acknowledgedAt').sort({day:-1}).limit(24).lean())
    .map(row=>({id:String(row._id),month:String(row.month),day:String(row.day),mode:String(row.mode),
      studentAction:String(row.studentAction||''),teacherAction:String(row.teacherAction||''),
      guardianAction:String(row.guardianAction||''),nextReview:String(row.nextReview||''),
      acknowledgedAt:row.acknowledgedAt?new Date(row.acknowledgedAt).toISOString():''}));
}
export function currentMonth() {
  const now = dhakaCalendar(new Date());
  return `${now.year}-${String(now.month).padStart(2, '0')}`;
}
export function todayDhaka() {
  const now = dhakaCalendar(new Date());
  return `${now.year}-${String(now.month).padStart(2, '0')}-${String(now.day).padStart(2, '0')}`;
}
/** Only completed months may be called final. Current month is explicitly marked through today. */
export function asOfFor(month: string) {
  const today = todayDhaka();
  return month === today.slice(0, 7) ? today : `${month}-${String(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()).padStart(2, '0')}`;
}
export { score };

/** Fresh result revisions are compared with the published copy, never swapped into a family view. */
export async function needsExamReview(studentId:string,classId:string,month:string,saved:ExamEvidence[]):Promise<boolean>{
  return examEvidenceChanged(saved, await publishedExams(studentId,classId,month));
}

export function familyNotesChanged(saved:FamilyObservation[],current:FamilyObservation[]):boolean{
  if(saved.length!==current.length)return true;
  const byId=new Map(current.map(note=>[note.id,note]));
  return saved.some(note=>{const fresh=byId.get(note.id);
    return !fresh||fresh.day!==note.day||fresh.kind!==note.kind||fresh.note!==note.note});
}
