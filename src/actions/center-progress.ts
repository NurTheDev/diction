'use server';
import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { CenterActivityLog, CenterClassGroup, CenterStudent } from '@/models/CenterRecords';
import { CenterProgress, CenterProgressObservation, CenterProgressMeeting } from '@/models/CenterProgress';
import { getPortalUser } from '@/lib/portal-guard';
import { portalResultStudents } from '@/lib/exams/student-results';
import { CenterSettings } from '@/models/CenterRecords';
import { classDuring, type Membership } from '@/lib/progress/membership';
import { asciiDigits } from '@/lib/admin/format';
import { progressScope, covers, publishedExams, currentMonth, todayDhaka, asOfFor, score } from '@/lib/progress/data';
import { AREA_KEYS, previousMonth, validObservationDate, validMonth, validateAssessment, type Assessment } from '@/lib/progress/rules';

const read = (form: FormData, key: string) => String(form.get(key) || '').trim();
function integer(form: FormData, key: string, max: number): number | null {
  const raw = asciiDigits(read(form, key));
  if (!raw) return null;
  if (!/^\d+$/.test(raw) || Number(raw) > max) throw Error('INVALID_INPUT');
  return Number(raw);
}
function assessment(form: FormData): Assessment {
  const interrupts = read(form, 'interruptsClass');
  if (interrupts && !['yes', 'no'].includes(interrupts)) throw Error('INVALID_INPUT');
  const target = read(form, 'priorTargetStatus');
  if (target && !['achieved', 'partly', 'not_yet'].includes(target)) throw Error('INVALID_INPUT');
  return { daysHeld: integer(form, 'held', 31), daysAttended: integer(form, 'attended', 31),
    homeworkAssigned: integer(form, 'homeworkAssigned', 200),
    homeworkCompleted: integer(form, 'homeworkCompleted', 200),
    interruptsClass: interrupts ? interrupts === 'yes' : null,
    behaviorEvidence: read(form, 'behaviorEvidence'),
    priorTargetStatus: (target || null) as Assessment['priorTargetStatus'], priorTargetNote: read(form, 'priorTargetNote'),
    ratings: Object.fromEntries(AREA_KEYS.map(key => [key, integer(form, key, 5)])) as Assessment['ratings'],
    strengths: read(form, 'strengths'), improvements: read(form, 'improvements'),
    targets: read(form, 'targets'), support: read(form, 'support'), familyNote: read(form, 'familyNote'),
    writingFeedback: read(form, 'writingFeedback'), focusFeedback: read(form, 'focusFeedback') };
}
const errors = new Set(['INVALID_INPUT', 'INVALID_MONTH', 'INVALID_ATTENDANCE', 'INVALID_HOMEWORK', 'INVALID_RATING', 'TOO_LONG',
  'STUDENT_UNAVAILABLE', 'STALE', 'INVALID_DATE', 'TARGET_OUTCOME_REQUIRED', 'NO_DRAFT', 'INCOMPLETE', 'REASON_REQUIRED', 'UNAUTHORIZED', 'FAILED']);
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
      CenterStudent.findOne({ _id: id, status: { $ne: 'removed' } })
        .select('classGroup startMonth classHistory').lean<Membership|null>(),
      CenterClassGroup.findOne({ _id: classId }).select('name shift active').lean<{name: {bn: string; en?: string}; shift?: string; active:boolean} | null>(),
    ]);
    const existing = await CenterProgress.findOne({student:id,month}).select('classGroup').lean<{classGroup:unknown}|null>();
    const historical = student ? classDuring(student,month) === classId : false;
    if (!student || !group || (scope.role==='teacher' && (String(student.classGroup)!==classId || !group.active)) ||
        (!historical && !(scope.role!=='teacher' && existing && String(existing.classGroup)===classId)) ||
        (!group.active && !existing)) throw Error('STUDENT_UNAVAILABLE');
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
      const prior=await CenterProgress.findOne({student:id,month:previousMonth(month),published:{$ne:null}})
        .select('published.assessment.targets').lean<{published?:{assessment?:{targets?:string}}}|null>();
      const priorTarget=String(prior?.published?.assessment?.targets||'').slice(0,500);
      if(priorTarget && !draft.priorTargetStatus)throw Error('TARGET_OUTCOME_REQUIRED');
      const exams = await publishedExams(id, classId, month);
      const asOf=asOfFor(month);
      const observations=await CenterProgressObservation.find({student:id,classGroup:classId,visibility:'family',
        day:{$gte:`${month}-01`,$lte:asOf}}).select('day kind note').sort({day:1,createdAt:1}).limit(100).lean();
      const snapshot = { assessment: draft, exams, className: group.name,priorTarget,
        observations:observations.map(note=>({id:String(note._id),day:note.day,kind:note.kind,note:note.note})),
        asOf, index: score(draft, exams), by: scope.userId, at: new Date(), reason };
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

const NOTE_KINDS = ['homework', 'focus', 'behavior', 'writing', 'positive', 'other'] as const;
/** A quick observation can be staff-only or family-visible after the monthly report is published. */
export async function writeProgressObservation(form:FormData):Promise<void>{
  let failure='';
  try{
    const scope=await progressScope();
    const id=read(form,'student'),classId=read(form,'classId'),month=read(form,'month');
    const day=read(form,'day'),kind=read(form,'kind'),visibility=read(form,'visibility');
    const note=read(form,'note'),observationId=read(form,'observationId');
    if(!scope||!mongoose.isValidObjectId(id)||!mongoose.isValidObjectId(classId)||!covers(scope,classId))throw Error('UNAUTHORIZED');
    if(scope.role==='teacher' && read(form,'section')!=='teacher')throw Error('UNAUTHORIZED');
    if(!validObservationDate(day,month,todayDhaka()))throw Error('INVALID_DATE');
    if(!NOTE_KINDS.includes(kind as typeof NOTE_KINDS[number])||!['family','staff'].includes(visibility)||!note||note.length>500)
      throw Error('INVALID_INPUT');
    const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}})
      .select('classGroup startMonth classHistory').lean<Membership|null>();
    const existing=await CenterProgress.findOne({student:id,month,classGroup:classId}).select('_id').lean();
    if(!student||(classDuring(student,month)!==classId && !(scope.role!=='teacher'&&existing))||
       (scope.role==='teacher'&&String(student.classGroup)!==classId))throw Error('STUDENT_UNAVAILABLE');
    const editing=observationId&&mongoose.isValidObjectId(observationId)
      ? await CenterProgressObservation.findOne({_id:observationId,student:id,classGroup:classId}) : null;
    if(observationId&&!editing)throw Error('STALE');
    if(editing){
      if(String(editing.recordedBy)!==scope.userId&&!scope.publish)throw Error('UNAUTHORIZED');
      const revision=integer(form,'revision',1_000_000);
      if(revision===null)throw Error('STALE');
      const changed=await CenterProgressObservation.findOneAndUpdate({_id:editing._id,revision},
        {$set:{day,kind,visibility,note},$inc:{revision:1}},{new:true,runValidators:true});
      if(!changed)throw Error('STALE');
      try{await CenterActivityLog.create({actor:scope.userId,action:'progress.observation.edited',
        target:editing._id,before:{day:editing.day,kind:editing.kind,visibility:editing.visibility,note:editing.note},
        after:{day,kind,visibility,note}})}catch{console.error('Progress observation audit failed.')}
    }else{
      await CenterProgressObservation.create({student:id,classGroup:classId,day,kind,visibility,note,recordedBy:scope.userId});
    }
    refresh(id);
    for(const language of ['en','bn'])revalidatePath(`/${language}/${scope.role==='teacher'?'teacher/progress/observations':'admin/students/progress/observations'}/${id}`);
  }catch(error){
    const code=error instanceof Error?error.message:'FAILED';failure=errors.has(code)?code:'FAILED';
    console.error('Progress observation write failed:',failure);
  }
  const locale=read(form,'locale')==='en'?'en':'bn';
  const section=read(form,'section')==='teacher'?'teacher/progress':'admin/students/progress';
  redirect(`/${locale}/${section}/observations/${encodeURIComponent(read(form,'student'))}?month=${encodeURIComponent(read(form,'month'))}`+
    (failure?`&error=${failure}`:'&notice=saved'));
}

/** A meeting note is a separate record. Sharing only exposes explicit action fields, never the internal summary. */
export async function writeProgressMeeting(form:FormData):Promise<void>{
  let failure='';
  const id=read(form,'student'),month=read(form,'month');
  const locale=read(form,'locale')==='en'?'en':'bn';
  try{
    const scope=await progressScope();
    if(!scope?.publish||!mongoose.isValidObjectId(id)||!validMonth(month))throw Error('UNAUTHORIZED');
    const report=await CenterProgress.findOne({student:id,month,published:{$ne:null}}).select('_id');
    const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}}).select('_id');
    if(!report||!student)throw Error('STUDENT_UNAVAILABLE');
    const day=read(form,'day'),mode=read(form,'mode');
    const nextReview=read(form,'nextReview');
    if(!validObservationDate(day,day.slice(0,7),todayDhaka())||
       (nextReview&&(!/^\d{4}-\d{2}-\d{2}$/.test(nextReview)||
         !validObservationDate(nextReview,nextReview.slice(0,7),nextReview)||nextReview<day))||
       !['in_person','phone','online'].includes(mode))throw Error('INVALID_DATE');
    const fields={day,mode,internalSummary:read(form,'internalSummary'),
      studentAction:read(form,'studentAction'),teacherAction:read(form,'teacherAction'),
      guardianAction:read(form,'guardianAction'),nextReview,shared:read(form,'shared')==='yes'};
    if(fields.internalSummary.length>1000||[fields.studentAction,fields.teacherAction,fields.guardianAction].some(x=>x.length>500))
      throw Error('TOO_LONG');
    const meetingId=read(form,'meetingId');
    if(meetingId){
      if(!mongoose.isValidObjectId(meetingId))throw Error('STALE');
      const revision=integer(form,'revision',1_000_000);
      if(revision===null)throw Error('STALE');
      const previous=await CenterProgressMeeting.findOne({_id:meetingId,student:id,month,revision});
      if(!previous)throw Error('STALE');
      const version={day:previous.day,mode:previous.mode,internalSummary:previous.internalSummary,
        studentAction:previous.studentAction,teacherAction:previous.teacherAction,
        guardianAction:previous.guardianAction,nextReview:previous.nextReview,shared:previous.shared,
        revision:previous.revision,acknowledgedAt:previous.acknowledgedAt,at:new Date()};
      const updated=await CenterProgressMeeting.findOneAndUpdate({_id:meetingId,student:id,month,revision},
        {$set:{...fields,acknowledgedAt:null,acknowledgedBy:null},$push:{history:version},
          $inc:{revision:1}},{new:true,runValidators:true});
      if(!updated)throw Error('STALE');
      try{await CenterActivityLog.create({actor:scope.userId,action:'progress.meeting.edited',target:updated._id,
        after:{student:id,month,shared:fields.shared,revision:revision+1}})}catch{console.error('Meeting audit failed.')}
    }else{
      await CenterProgressMeeting.create({student:id,month,...fields,recordedBy:scope.userId});
    }
    refresh(id);
    for(const language of ['en','bn'])revalidatePath(`/${language}/admin/students/progress/meetings/${id}`);
  }catch(error){
    const code=error instanceof Error?error.message:'FAILED';failure=errors.has(code)?code:'FAILED';
    console.error('Progress meeting write failed:',failure);
  }
  redirect(`/${locale}/admin/students/progress/meetings/${encodeURIComponent(id)}?month=${encodeURIComponent(month)}`+
    (failure?`&error=${failure}`:'&notice=saved'));
}

/** An authenticated guardian can acknowledge only a shared plan for their own linked child. */
export async function acknowledgeProgressMeeting(form:FormData):Promise<void>{
  const locale=read(form,'locale')==='en'?'en':'bn',studentId=read(form,'student');
  try{
    const user=await getPortalUser('parent');
    if(!user||!mongoose.isValidObjectId(studentId))throw Error('UNAUTHORIZED');
    const settings=await CenterSettings.findOne({}).select('disabledRoles').lean() as {disabledRoles?:string[]}|null;
    if(settings?.disabledRoles?.includes('parent'))throw Error('UNAUTHORIZED');
    const allowed=await portalResultStudents({id:user.id,role:user.role});
    if(!allowed.some(item=>item.id===studentId))throw Error('UNAUTHORIZED');
    const id=read(form,'meetingId');
    if(!mongoose.isValidObjectId(id))throw Error('UNAUTHORIZED');
    const meeting=await CenterProgressMeeting.findOne({_id:id,student:studentId,shared:true}).select('month acknowledgedAt');
    if(!meeting)throw Error('UNAUTHORIZED');
    const report=await CenterProgress.exists({student:studentId,month:meeting.month,published:{$ne:null}});
    if(!report)throw Error('UNAUTHORIZED');
    if(!meeting.acknowledgedAt){
      await CenterProgressMeeting.updateOne({_id:id,student:studentId,shared:true,acknowledgedAt:null},
        {$set:{acknowledgedAt:new Date(),acknowledgedBy:user.id}});
    }
    for(const language of ['en','bn'])revalidatePath(`/${language}/parent/progress`);
  }catch{console.error('Guardian meeting acknowledgement refused or failed.');}
  redirect(`/${locale}/parent/progress?student=${encodeURIComponent(studentId)}`);
}
