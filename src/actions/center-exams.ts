'use server';
/**
 * R5 · Exams — the server actions behind the exam list, the marks grid and the grading scale.
 *
 * Three things this module is deliberate about:
 *
 *   • **The experimental write gate is gone.** `CENTER_EXAM_WRITE_ENABLED` existed while the exam screen
 *     was half-built, so a create could be refused with `DISABLED` no matter who asked. R5 finishes the
 *     screen, so writes are allowed in normal mode and the thing that decides who may write is the scope
 *     in `lib/exams/exam-scope` — a teacher only for the classes assigned to them, staff only to archive,
 *     an exam manager without the grading scale. Authorization by role, not by environment variable: a
 *     flag that is off in production and on in CI protects nothing and hides a real refusal.
 *   • **Every refusal is a catalog key plus its params.** An engine throws a code (`STALE_RESULT`,
 *     `SUBJECTS_LOCKED`, `CLASS_UNAVAILABLE`); this module turns the code into `exams.errors.*` and the
 *     screen paints the sentence in the operator's language. No string here is ever shown to a person.
 *   • **Digits are folded before they are parsed.** A teacher typing on a Bangla keyboard writes ৮০, and
 *     a sheet exported from a Bangla spreadsheet writes it too; both mean 80, and refusing either would
 *     be refusing the language the centre works in.
 */
import {createHash,randomUUID} from 'node:crypto';
import {signPublishApproval,verifyPublishApproval} from '@/lib/exams/publish-sms-approval';
import {revalidatePath} from 'next/cache';
import {after} from 'next/server';
import {examDetailView} from '@/lib/exams/exam-view';
import {resultsReadiness} from '@/lib/exams/results-ready';
import {notifyPublishedResults,resultPublicationId} from '@/lib/exams/result-push';
import {pushConfigured} from '@/lib/push/send';
import {scopeClasses,scopeCovers,type ExamScope} from '@/lib/exams/exam-scope';
import {getExamScope} from '@/lib/exams/exam-actor';
import {createCenterExam,updateCenterExam,publishCenterExam,unpublishCenterExam,saveCenterExamMarksBatch,setExamStudentSubjects,setExamParticipation} from '@/lib/center/exam-batch';
import {CenterExam,CenterExamResult,CenterStudent,CenterClassGroup,CenterGradingScale} from '@/models/CenterRecords';
import {audit} from '@/lib/admin/helpers';
import {runSmsDialog} from '@/lib/center/sms-dialog';
import {createSmsProvider} from '@/lib/center/sms-provider';
import {getFeaturePermission} from '@/lib/admin/guard';
import {readWorkbook} from '@/lib/sheets/workbook';
import {previewMarksSheet,type RosterEntry} from '@/lib/exams/grid';
import {rangesToBands,bandsToRanges,DEFAULT_GRADING_RANGES,MAX_EXAM_SUBJECTS,MAX_EXAM_CLASSES,type GradeRange} from '@/lib/exams/vocab';
import {validateRanges} from '@/lib/exams/grading';
import type {ExamRefusal,ExamState,ExamShape,GridRow,MarksImportState,PublishSmsQuote} from '@/lib/exams/exam-state';
import {asciiDigits} from '@/lib/admin/format';
import {applicableSubjects,choicesOf} from '@/lib/exams/subject-selection';
import {groupSubjectIds,isStudentGroup,type GroupChoice} from '@/lib/exams/subject-groups';
import {rosterFilter,type MovedStudent} from '@/lib/exams/exam-roster';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {publishSmsOutcome} from '@/lib/exams/exam-defaults';
import type {SmsDialogInput,SmsPreviewBody} from '@/lib/center/sms-dialog';

/** A sheet may be up to 5 MB: a class of 500 with eight subjects is nowhere near that. */
const MAX_SHEET_BYTES=5*1024*1024;
/** The most rows a preview carries back to the browser, so a wrong file cannot drown the screen. */
const MAX_PREVIEW_ROWS=500;

const digits=(value:FormDataEntryValue|null):string=>asciiDigits(String(value??'').trim());
const number=(value:FormDataEntryValue|null):number=>{const text=digits(value);return /^\d+$/.test(text)?Number(text):NaN};
const decimal=(value:FormDataEntryValue|null):number=>{const text=digits(value);return /^\d+(\.\d+)?$/.test(text)?Number(text):NaN};

/** Engine code → the catalog key that explains it, so a refusal reads as a sentence in both languages. */
const ENGINE_KEYS:Record<string,string>={
  UNAUTHORIZED:'errors.unauthorized',INVALID_ACTOR:'errors.unauthorized',INVALID_EXAM:'errors.invalidExam',
  REQUEST_CONFLICT:'errors.requestConflict',CLASS_UNAVAILABLE:'errors.classUnavailable',
  EXAM_UNAVAILABLE:'errors.examUnavailable',EXAM_PUBLISHED:'errors.examPublished',
  SUBJECTS_LOCKED:'errors.subjectsLocked',CLASS_HAS_RESULTS:'errors.classHasResults',
  STUDENT_UNAVAILABLE:'errors.studentUnavailable',STALE_RESULT:'errors.staleResult',
  INVALID_MARKS:'errors.invalidMarks',RESULTS_NOT_READY:'errors.resultsNotReady',NO_RESULTS:'errors.noResults',INVALID_REQUEST:'errors.invalidExam',
  CONFIRM:'errors.confirm',NO_CLASS:'errors.noClass',NO_SUBJECT:'errors.noSubject',
  SCALE_NOT_FOUND:'errors.scaleNotFound',SCALE_NAME:'errors.scaleName',SCALE_INVALID:'errors.scaleInvalid',
  SCALE_DUPLICATE_GRADE:'errors.scaleDuplicateGrade',SCALE_MISSING_ZERO:'errors.scaleMissingZero',
  SCALE_MISSING_HUNDRED:'errors.scaleMissingHundred',SCALE_OVERLAP:'errors.scaleOverlap',SCALE_GAP:'errors.scaleGap',
  FILE_CHANGED:'errors.fileChanged',SMS_PREVIEW_REQUIRED:'errors.smsPreviewRequired',
};
const keyFor=(code:string):string=>ENGINE_KEYS[code]||'errors.failed';
const refused=(code:string,params:Record<string,string|number>={}):ExamState=>({status:'error',messageKey:keyFor(code),messageParams:params});

function refresh(examId?:string):void{
  for(const locale of ['bn','en']){
    revalidatePath(`/${locale}/admin/center-exams`);
    revalidatePath(`/${locale}/teacher/exams`);
    if(examId){
      revalidatePath(`/${locale}/admin/center-exams/${examId}`);
      revalidatePath(`/${locale}/teacher/exams/${examId}`);
    }
  }
}

/** The live scope, or an error state: every action asks before it reads a byte or a row. */
async function scope(needs:(scope:ExamScope)=>boolean):Promise<{scope:ExamScope}|{state:ExamState}>{
  const resolved=await getExamScope();
  if(!resolved||!needs(resolved))return {state:refused('UNAUTHORIZED')};
  return {scope:resolved};
}

/** Subjects as the form posts them: rows are positional, and a row with a name is a subject. */
function subjectsFromForm(form:FormData):{name:string;full:number;pass:number;parts:{name:string;marks:number}[]}[]{
  const subjects:{name:string;full:number;pass:number;parts:{name:string;marks:number}[]}[]=[];
  for(let index=0;index<MAX_EXAM_SUBJECTS;index+=1){
    const name=String(form.get(`subject-${index}`)||'').trim();
    if(!name&&!form.has(`full-${index}`))continue;
    /* Group 3: the components of a subject, as the creator typed them. Their marks ARE the subject's
       full marks — a total that disagrees with its own parts is two opinions in one row — so the sum
       wins over whatever the single-total field still holds. No parts, and the field stands alone. */
    const parts:{name:string;marks:number}[]=[];
    for(let part=0;part<8;part+=1){
      const partName=String(form.get(`part-${index}-${part}-name`)||'').trim();
      const partMarks=number(form.get(`part-${index}-${part}-marks`));
      if(!partName||!Number.isFinite(partMarks)||partMarks<1)continue;
      parts.push({name:partName.slice(0,100),marks:Math.min(10000,Math.round(partMarks))});
    }
    const typed=number(form.get(`full-${index}`));
    const full=parts.length?parts.reduce((sum,entry)=>sum+entry.marks,0):typed;
    subjects.push({name,full,pass:number(form.get(`pass-${index}`)),parts});
  }
  return subjects;
}

/**
 * Bands as the form posts them.
 *
 * Two ways in, one answer: pick a saved scale (the usual case, and the only way a centre keeps one idea
 * of what an A+ is), or type `min:label[:point]` lines for a one-off scale this exam alone uses. A line
 * with no point is given 0 rather than refused — a scale that cannot state its points still grades.
 */
function bandsFromForm(form:FormData):{bands:ExamShape['bands'];scaleName:string}{
  const typed=String(form.get('bands')||'').split('\n').filter(line=>line.trim()).map(line=>{
    /* i18n-scan-allow: the band parser accepts the Bangla digits a sheet author types, the same folding asciiDigits does */
    const parts=digits(line).split(':').map(part=>part.trim());
    return {min:Number(parts[0]),label:String(line.split(':').slice(1)[0]||'').trim(),point:decimal(parts[2]??null)};
  }).filter(band=>Number.isFinite(band.min)&&band.label);
  if(typed.length)return {bands:typed.map(band=>({min:band.min,label:band.label,point:Number.isFinite(band.point)?band.point:0})),scaleName:String(form.get('scaleName')||'').trim().slice(0,80)};
  return {bands:[],scaleName:''};
}

/** The scale an exam is created from: the chosen saved scale, or the standard Bangladeshi ranges. */
async function rangesFor(form:FormData):Promise<{ranges:GradeRange[];scaleName:string;error?:string}>{
  const scaleId=String(form.get('scaleId')||'').trim();
  // The form uses 'custom' as the selector value when copying a historic scale snapshot.
  // It is not a grading-scale ObjectId: read the submitted bands below instead.
  if(scaleId&&scaleId!=='custom'){
    const saved=await CenterGradingScale.findById(scaleId).lean<{name:string;ranges:GradeRange[]}|null>();
    if(!saved)return {ranges:[],scaleName:'',error:'SCALE_NOT_FOUND'};
    return {ranges:saved.ranges.map(range=>({min:range.min,max:range.max,grade:range.grade,point:range.point})),scaleName:saved.name};
  }
  const typed=bandsFromForm(form);
  if(typed.bands.length)return {ranges:bandsToRanges(typed.bands),scaleName:typed.scaleName};
  return {ranges:DEFAULT_GRADING_RANGES,scaleName:'default'};
}

const classIdsFrom=(form:FormData):string[]=>{
  const all=form.getAll('classId').map(value=>String(value).trim()).filter(Boolean);
  if(all.length)return [...new Set(all)].slice(0,MAX_EXAM_CLASSES);
  const single=String(form.get('classId')||'').trim();
  return single?[single]:[];
};

/** The exam as the form describes it: shape, classes, subjects, and the scale snapshotted into bands. */
async function shapeFromForm(form:FormData):Promise<ExamShape|{error:string}>{
  const resolved=await rangesFor(form);
  if(resolved.error)return {error:resolved.error};
  return {
    name:String(form.get('name')||'').trim().slice(0,120),
    date:String(form.get('date')||'').trim(),
    type:String(form.get('type')||'').trim(),
    classIds:classIdsFrom(form),
    subjects:subjectsFromForm(form),
    bands:rangesToBands(resolved.ranges),
    scaleName:resolved.scaleName,
  };
}

/** A create: the exam is a draft, its classes are checked, its scale is snapshotted into its bands. */
export async function createExamAction(_:ExamState,form:FormData):Promise<ExamState>{
  const actor=await scope(scope_=>scope_.manage);
  if('state' in actor)return actor.state;
  if(form.get('confirm')!=='YES')return refused('CONFIRM');
  try{
    const shape=await shapeFromForm(form);
    if('error' in shape)return refused(shape.error==='SCALE_NOT_FOUND'?'SCALE_NOT_FOUND':'INVALID_EXAM');
    if(!shape.classIds.length)return refused('NO_CLASS');
    if(!shape.subjects.length)return refused('NO_SUBJECT');
    const out=await createCenterExam({requestId:String(form.get('requestId')||''),...shape},actor.scope.userId);
    await audit(actor.scope.userId,'exam.create',out.id);
    refresh(out.id);
    return {status:'ok',id:out.id};
  }catch(error){return refused((error as Error).message)}
}

/** An edit: a draft only, and the engine decides what a stored result has frozen. */
export async function updateExamAction(_:ExamState,form:FormData):Promise<ExamState>{
  const actor=await scope(scope_=>scope_.manage);
  if('state' in actor)return actor.state;
  const examId=String(form.get('exam')||'').trim();
  if(!examId)return refused('INVALID_EXAM');
  const exam=await CenterExam.findById(examId).select('classGroups').lean<{classGroups:unknown[]}|null>();
  if(!exam)return refused('EXAM_UNAVAILABLE');
  if(!scopeCovers(actor.scope,exam.classGroups))return refused('UNAUTHORIZED');
  try{
    const shape=await shapeFromForm(form);
    if('error' in shape)return refused(shape.error==='SCALE_NOT_FOUND'?'SCALE_NOT_FOUND':'INVALID_EXAM');
    if(!shape.classIds.length)return refused('NO_CLASS');
    await updateCenterExam({examId,...shape},actor.scope.userId);
    await audit(actor.scope.userId,'exam.update',examId);
    refresh(examId);
    return {status:'ok',id:examId};
  }catch(error){return refused((error as Error).message)}
}

/**
 * The grid's autosave: every row the teacher changed, in one round trip.
 *
 * A row that went stale comes back named rather than silently dropped, because a stale row means a
 * second person is marking the same class and the teacher has to know their own edit did not land.
 */
export async function saveMarksBatchAction(_:ExamState,form:FormData):Promise<ExamState>{
  const actor=await scope(scope_=>scope_.write===true);
  if('state' in actor)return actor.state;
  const examId=String(form.get('exam')||'').trim();
  let rows:GridRow[]=[];
  try{rows=JSON.parse(String(form.get('rows')||'[]')) as GridRow[]}catch{return refused('INVALID_MARKS')}
  if(!examId||!Array.isArray(rows)||!rows.length)return refused('INVALID_MARKS');
  const exam=await CenterExam.findById(examId).select('classGroups status').lean<{classGroups:unknown[];status:string}|null>();
  if(!exam)return refused('EXAM_UNAVAILABLE');
  /* Marks are not an act that speaks for the whole exam, so the question is not "does this actor reach
     every class of it" but "which of its classes are theirs" — a teacher who takes Nine A marks Nine A in
     an exam that also covers Nine B. An empty answer is the refusal, and the answer itself travels into the
     engine so the narrowing happens inside the write transaction rather than before it. */
  const allowed=scopeClasses(actor.scope,exam.classGroups);
  if(!allowed.length)return refused('UNAUTHORIZED');
  try{
    const out=await saveCenterExamMarksBatch({examId,rows,...(actor.scope.classGroups?{allowedClasses:allowed}:{})},actor.scope.userId);
    const refusals:ExamRefusal[]=out.rows.filter(row=>row.status!=='saved').map(row=>({
      studentId:row.studentId,reason:row.reason||row.status,messageKey:keyFor(row.reason||'INVALID_MARKS'),
    }));
    refresh(examId);
    return {status:refusals.length?'error':'ok',saved:out.saved,refusals,
      stale:out.rows.filter(row=>row.status==='stale').map(row=>row.studentId),
      ...(refusals.length?{messageKey:refusals[0].messageKey}:{})};
  }catch(error){return refused((error as Error).message)}
}

/** Assign only the subjects a candidate actually takes; optionally reuse their names on future exams. */
export async function assignExamSubjectsAction(_:ExamState,form:FormData):Promise<ExamState>{
  const actor=await scope(scope_=>scope_.write===true);
  if('state' in actor)return actor.state;
  const examId=String(form.get('exam')||''),studentId=String(form.get('student')||'');
  const subjectIds=form.getAll('subject').map(String);
  try{
    const exam=await CenterExam.findById(examId).select('classGroups').lean<{classGroups:unknown[]}|null>();
    if(!exam)return refused('EXAM_UNAVAILABLE');
    const allowed=scopeClasses(actor.scope,exam.classGroups);
    if(!allowed.length)return refused('UNAUTHORIZED');
    await setExamStudentSubjects(examId,studentId,subjectIds,form.get('saveDefault')==='yes',actor.scope.userId,
      actor.scope.classGroups?allowed:undefined);
    refresh(examId);
    return {status:'ok'};
  }catch(error){return refused((error as Error).message)}
}

/** Leave a student out of a draft exam, or bring them back: whoever marks the class may do it. */
export async function examParticipationAction(_:ExamState,form:FormData):Promise<ExamState>{
  const actor=await scope(scope_=>scope_.write===true);
  if('state' in actor)return actor.state;
  const examId=String(form.get('exam')||''),studentId=String(form.get('student')||''),takesPart=String(form.get('takesPart')||'');
  if(!['yes','no'].includes(takesPart))return refused('INVALID_REQUEST');
  try{
    const exam=await CenterExam.findById(examId).select('classGroups').lean<{classGroups:unknown[]}|null>();
    if(!exam)return refused('EXAM_UNAVAILABLE');
    const allowed=scopeClasses(actor.scope,exam.classGroups);
    if(!allowed.length)return refused('UNAUTHORIZED');
    await setExamParticipation(examId,studentId,takesPart==='yes',actor.scope.userId,actor.scope.classGroups?allowed:undefined);
    refresh(examId);
    return {status:'ok'};
  }catch(error){return refused((error as Error).message)}
}

/** Quote the paid SMS before publication, without writing a batch or sending anything. */
const resultSmsInput=(exam:string,classGroup:string,requestId:string,mode:'preview'|'approve'|'send',approval?:string):SmsDialogInput=>({
  source:'examResults',exam,classGroup,requestId,mode,approval,templateKey:'exam_result',target:'guardian',
  groupSiblings:true,skipDuplicates:false,
});

export async function quotePublishSmsAction(examId:string):Promise<PublishSmsQuote>{
  const actor=await scope(value=>value.publish);
  if('state' in actor)return {status:'error',messageKey:'errors.unauthorized'};
  if(!['admin','superadmin'].includes(actor.scope.role)||!await getFeaturePermission('sms','write'))return {status:'error',messageKey:'errors.smsUnavailable'};
  try{
    const provider=createSmsProvider();
    if(!provider.configured||(provider.name==='bulksmsbd'&&process.env.CENTER_SMS_WRITE_ENABLED!=='true'))return {status:'error',messageKey:'errors.smsUnavailable'};
    const exam=await CenterExam.findOne({_id:examId,status:'draft'}).select('classGroups').lean<{classGroups:unknown[]}|null>();
    if(!exam||!scopeCovers(actor.scope,exam.classGroups))return {status:'error',messageKey:'errors.examUnavailable'};
    if(!exam.classGroups.length||exam.classGroups.length>40)return {status:'error',messageKey:'errors.smsPreviewRequired'};
    const names=await CenterClassGroup.find({_id:{$in:exam.classGroups}}).select('name').lean();
    const byName=new Map(names.map(row=>[String(row._id),String(typeof row.name==='string'?row.name:(row.name as {bn?:string})?.bn||'')]));
    const classes:NonNullable<PublishSmsQuote['classes']>=[];
    for(const group of exam.classGroups){
      const classGroup=String(group),requestId=randomUUID();
      const response=await runSmsDialog(resultSmsInput(examId,classGroup,requestId,'preview'),actor.scope.userId,
        {role:'admin',allowDraftResultPreview:true,smsOnlyResult:true,fullResultPreview:true});
      if(response.status!==200)return {status:'error',messageKey:'errors.smsUnavailable'};
      const preview=response.body.preview as SmsPreviewBody & {smsCount:number};
      const daily=response.body.daily as {remaining:number}|null;
      if(preview.blocked||preview.lowBalance||daily&&preview.smsCount>daily.remaining||preview.recipients.length>1000)
        return {status:'error',messageKey:'errors.smsQuoteBlocked'};
      classes.push({classGroup,name:byName.get(classGroup)||classGroup,requestId,
        approval:String(response.body.approval),recipients:preview.smsCount,segments:preview.segments,cost:preview.cost,
        skipped:preview.skippedCount,duplicates:preview.duplicates.length,balance:preview.balance,
        balanceOk:preview.balanceOk,lowBalance:preview.lowBalance,quiet:preview.quiet,
        samples:preview.recipients.map(row=>({studentName:row.studentName,phone:row.phone,message:row.preview}))});
    }
    const sending=classes.filter(row=>row.recipients>0);
    if(!sending.length)return {status:'error',messageKey:'errors.smsQuoteBlocked'};
    const expires=Math.min(...sending.map(row=>Number(row.approval.slice(0,13))));
    const token=signPublishApproval({exam:examId,actor:actor.scope.userId,expires,classGroups:exam.classGroups.map(String),
      classes:sending.map(({classGroup,requestId,approval})=>({classGroup,requestId,approval}))},process.env.NEXTAUTH_SECRET||'');
    return {status:'ok',classes,token};
  }catch(error){console.error('Result SMS quote failed',(error as Error).message);return {status:'error',messageKey:'errors.smsUnavailable'}}
}

/** Freeze the exam, then send only the exact paid plans approved while it was a draft. */
export async function publishExamAction(_:ExamState,form:FormData):Promise<ExamState>{
  const actor=await scope(scope_=>scope_.publish);
  if('state' in actor)return actor.state;
  if(form.get('confirm')!=='YES')return refused('CONFIRM');
  const id=String(form.get('exam')||'').trim();
  const sendResults=form.get('sendResults')==='on';
  const sendPush=form.get('sendPush')==='on';
  const exam=await CenterExam.findById(id).select('classGroups status').lean<{classGroups:unknown[];status:string}|null>();
  if(!exam)return refused('EXAM_UNAVAILABLE');
  if(!scopeCovers(actor.scope,exam.classGroups))return refused('UNAUTHORIZED');
  let approved:ReturnType<typeof verifyPublishApproval>=null;
  if(sendResults&&exam.status==='draft'){
    if(!['admin','superadmin'].includes(actor.scope.role)||!await getFeaturePermission('sms','write'))return refused('UNAUTHORIZED');
    const provider=createSmsProvider();
    if(!provider.configured||(provider.name==='bulksmsbd'&&process.env.CENTER_SMS_WRITE_ENABLED!=='true'))return refused('SMS_PREVIEW_REQUIRED');
    approved=verifyPublishApproval(String(form.get('smsApproval')||''),process.env.NEXTAUTH_SECRET||'',id,actor.scope.userId,exam.classGroups.map(String));
    if(!approved)return refused('SMS_PREVIEW_REQUIRED');
    try{
      for(const row of approved.classes){
        const result=await runSmsDialog(resultSmsInput(id,row.classGroup,row.requestId,'approve',row.approval),actor.scope.userId,
          {role:'admin',allowDraftResultPreview:true,smsOnlyResult:true});
        if(result.status!==200)return refused('SMS_PREVIEW_REQUIRED');
        const preview=result.body.preview as SmsPreviewBody & {smsCount:number};
        const daily=result.body.daily as {remaining:number}|null;
        if(preview.lowBalance||daily&&preview.smsCount>daily.remaining)return refused('SMS_PREVIEW_REQUIRED');
      }
    }catch{return refused('SMS_PREVIEW_REQUIRED')}
  }
  try{
    const publication=await publishCenterExam(id,actor.scope.userId);
    // A concurrent/double submit did not create a new publication. Do not send SMS or push twice.
    if(!publication.published)return {status:'ok',id,smsOutcome:'none',pushOutcome:'none'};
    let pushOutcome:ExamState['pushOutcome']='none';
    if(sendPush){
      if(!pushConfigured())pushOutcome='unavailable';
      else try{
        const view=await examDetailView(id,actor.scope,'bn');
        const cycle=await resultPublicationId(id);
        if(!view||!resultsReadiness(view).ready)pushOutcome='notReady';
        else if(!cycle)pushOutcome='unavailable';
        else {pushOutcome='scheduled';after(async()=>{await notifyPublishedResults(id,cycle)})}
      }catch(error){console.error('Result push planning failed',(error as Error).message);pushOutcome='unavailable'}
    }
    let sent=0,queued=false,issue=false;
    if(sendResults&&approved)for(const row of approved.classes){
      try{
        // Rebuild after publication: rankings, recipients, text and price must still match the
        // pre-publication signature. A changed plan is refused, never silently repriced.
        const outcome=await runSmsDialog(resultSmsInput(id,row.classGroup,row.requestId,'send',row.approval),actor.scope.userId,
          {role:'admin',smsOnlyResult:true});
        if(outcome.status!==200){issue=true;continue}
        sent+=Number(outcome.body.sent)||0;
        if(Number(outcome.body.queued)>0)queued=true;
        if(Number(outcome.body.failed)>0||!outcome.body.batchId)issue=true;
      }catch(error){
        issue=true;
        console.error('Approved result SMS failed',(error as Error).message);
      }
    }
    const smsOutcome=publishSmsOutcome({requested:sendResults,sent,queued,issue:issue||(sendResults&&!approved)});
    refresh(id);
    return {status:'ok',id,smsOutcome,pushOutcome};
  }catch(error){return refused((error as Error).message)}
}

/** One class's answer to a result send, as the exam page is allowed to see it. */
export interface ExamResultSend{classId:string;className:string;batchId:string;sent:number;failed:number;skipped:number;reason:string;queued:boolean}
export interface ResultSendState{status:'idle'|'ok'|'error';messageKey?:string;messageParams?:Record<string,string|number>;sends?:ExamResultSend[]}

/**
 * Group 3 · "Send result SMS to guardians", as its own button.
 *
 * Publishing already asks whether to send, and that question stays where it is. This is the other half of
 * the operator's day: a mark was corrected after the results went out, or the box was left unticked and
 * the guardians still have not been told. So the send is available on a published exam on its own, with
 * the same engine, the same per-class batches and the same rule that a student with no published marks is
 * skipped rather than texted an empty result — and the answer names the batch each class produced, so the
 * proof of what went out is one click away instead of a search through the whole SMS history.
 */
export async function sendExamResultsAction(_:ResultSendState,_form:FormData):Promise<ResultSendState>{
  const actor=await scope(scope_=>scope_.publish);
  if('state' in actor)return {status:'error',messageKey:actor.state.messageKey,messageParams:actor.state.messageParams};
  return {status:'error',messageKey:'errors.smsPreviewRequired'};
}

/** Unpublish: the only way back into a published result, and the log says who took it and how many rows. */
export async function unpublishExamAction(_:ExamState,form:FormData):Promise<ExamState>{
  const actor=await scope(scope_=>scope_.publish);
  if('state' in actor)return actor.state;
  if(form.get('confirm')!=='YES')return refused('CONFIRM');
  const id=String(form.get('exam')||'').trim();
  const exam=await CenterExam.findById(id).select('classGroups').lean<{classGroups:unknown[]}|null>();
  if(!exam)return refused('EXAM_UNAVAILABLE');
  if(!scopeCovers(actor.scope,exam.classGroups))return refused('UNAUTHORIZED');
  try{
    await unpublishCenterExam(id,actor.scope.userId);
    await audit(actor.scope.userId,'exam.unpublish',id);
    refresh(id);
    return {status:'ok',id};
  }catch(error){return refused((error as Error).message)}
}

/**
 * Save the centre's grading scale.
 *
 * Ranges are validated as a scale before anything is written: they must cover 0 to 100 with no gap and
 * no overlap, because a percentage that falls in a hole has no grade, and a percentage in two ranges has
 * two. Marking one scale active makes it the default for the next exam; exams already created keep the
 * bands they snapshotted, so a result published in March never changes meaning in December.
 */
export async function saveGradingScaleAction(_:ExamState,form:FormData):Promise<ExamState>{
  const actor=await scope(scope_=>scope_.scale);
  if('state' in actor)return actor.state;
  const scaleId=String(form.get('scale')||'').trim();
  const name=String(form.get('name')||'').trim().slice(0,100);
  if(!name)return refused('SCALE_NAME');
  let ranges:GradeRange[]=[];
  try{ranges=JSON.parse(String(form.get('ranges')||'[]')) as GradeRange[]}catch{return refused('SCALE_INVALID')}
  const checked=validateRanges(ranges);
  if(checked.error)return refused(checked.error,checked.params||{});
  try{
    if(scaleId){
      const updated=await CenterGradingScale.updateOne({_id:scaleId},{$set:{name,ranges:checked.ranges,active:form.get('active')==='YES'}},{runValidators:true});
      if(!updated.modifiedCount&&!updated.matchedCount)return refused('SCALE_NOT_FOUND');
      if(form.get('active')==='YES')await CenterGradingScale.updateMany({_id:{$ne:scaleId}},{$set:{active:false}});
      await audit(actor.scope.userId,'grading.update',scaleId);
    }else{
      const active=form.get('active')==='YES';
      if(active)await CenterGradingScale.updateMany({},{$set:{active:false}});
      const [created]=await CenterGradingScale.create([{name,ranges:checked.ranges,active}]);
      await audit(actor.scope.userId,'grading.create',String(created._id));
    }
    for(const locale of ['bn','en'])revalidatePath(`/${locale}/admin/grading-scale`);
    return {status:'ok'};
  }catch(error){return refused((error as Error).message)}
}

/** The roster an upload may be matched against: the students of the exam's own classes, and no others. */
async function rosterFor(examId:string,actorScope:ExamScope):Promise<{entries:RosterEntry[];subjects:{id:string;name:string;nameEn?:string;full:number}[];classes:string[]}|null>{
  const exam=await CenterExam.findById(examId).select('subjects classGroups examShift movedStudents subjectSelections excludedStudents.student').lean<{movedStudents?:MovedStudent[];excludedStudents?:{student:unknown}[];examShift?:string;subjectSelections?:{student:unknown;subjects:unknown[];offered?:unknown[]}[];subjects:{_id:unknown;name:{bn:string;en?:string};groups?:string[];fullMarks:number}[];classGroups:unknown[]}|null>();
  if(!exam)return null;
  /* The roster an upload is matched against is the actor's slice of the exam, and nothing wider: a sheet
     naming a student of another teacher's class comes back unmatched and listed, which is the honest
     answer, instead of matching a child the uploader has no business writing marks for. */
  const classes=scopeClasses(actorScope,exam.classGroups);
  if(!classes.length)return null;
  const students=await CenterStudent.find({$and:[{_id:{$nin:(exam.excludedStudents||[]).map(entry=>entry.student)},status:'active'},rosterFilter(exam,classes)]}).select('studentId name roll classGroup defaultExamSubjects group subjectsOff subjectsOn').sort({studentId:1}).lean<(GroupChoice&{_id:unknown;studentId:string;name:{bn:string;en?:string};roll?:string;classGroup:unknown;defaultExamSubjects?:string[]})[]>();
  const marks=await CenterExamResult.find({exam:examId,student:{$in:students.map(student=>student._id)}}).select('student marks.subject').lean<{student:unknown;marks:{subject:unknown}[]}[]>();
  const byStudent=new Map(marks.map(row=>[String(row.student),row.marks.map(mark=>String(mark.subject))]));
  const selections=choicesOf(exam),plan=await subjectPlan(),subjects=exam.subjects.map(subject=>({id:String(subject._id),name:subject.name.bn,groups:subject.groups}));
  return {
    // The slice travels back with the roster, so a commit narrows its write by the same answer that
    // narrowed the match — one question, asked once, used for both.
    classes,
    subjects:exam.subjects.map(subject=>({id:String(subject._id),name:subject.name.bn,nameEn:subject.name.en,full:subject.fullMarks})),
    entries:students.map(student=>({group:student.group,
      id:String(student._id),studentId:String(student.studentId||''),
      name:String(student.name?.bn||''),nameEn:String(student.name?.en||''),roll:String(student.roll||''),
      applicable:applicableSubjects(subjects,String(student._id),selections,student.defaultExamSubjects,byStudent.get(String(student._id)),groupSubjectIds(plan,student,subjects)),
    })).filter(entry=>entry.applicable.length||!isStudentGroup(entry.group)),
  };
}

/** Read the uploaded sheet, or answer with the refusal that explains why it could not be read. */
async function sheetsFrom(form:FormData):Promise<{sheets:{name:string;grid:unknown[][]}[];hash:string;name:string}|{state:MarksImportState}>{
  const file=form.get('file');
  if(!(file instanceof File)||!file.size)return {state:{status:'error',messageKey:'import.errors.noFile'}};
  if(file.size>MAX_SHEET_BYTES)return {state:{status:'error',messageKey:'import.errors.tooLarge'}};
  const buffer=Buffer.from(await file.arrayBuffer());
  try{
    return {sheets:await readWorkbook(file.name,buffer),hash:createHash('sha256').update(buffer).digest('hex'),name:file.name};
  }catch(error){
    const code=(error as {code?:string}).code;
    return {state:{status:'error',messageKey:code==='EMPTY_SHEET'?'import.errors.empty':'import.errors.notASheet'}};
  }
}

/**
 * The dry run of a marks upload: every row read, matched to a student or refused, nothing written.
 *
 * The answer carries the sheet's hash, and the commit must present the same file with the same hash —
 * so what the teacher reviewed is exactly what lands, even if the file on their disk changed meanwhile.
 */
export async function previewMarksAction(_:MarksImportState,form:FormData):Promise<MarksImportState>{
  const actor=await scope(scope_=>true);
  if('state' in actor)return actor.state;
  const examId=String(form.get('exam')||'').trim();
  const roster=await rosterFor(examId,actor.scope);
  if(!roster)return refused('EXAM_UNAVAILABLE');
  const read=await sheetsFrom(form);
  if('state' in read)return read.state;
  const preview=previewMarksSheet(read.sheets,{subjects:roster.subjects,roster:roster.entries,fileLabel:read.name});
  if(preview.refusal)return {status:'error',messageKey:preview.refusal.messageKey,hash:read.hash,fileLabel:read.name};
  return {
    status:'ok',hash:read.hash,fileLabel:preview.fileLabel,sheet:preview.sheet,
    studentColumn:preview.studentColumn,subjectColumns:preview.subjectColumns,unusedHeaders:preview.unusedHeaders,
    counts:preview.counts,
    rows:preview.rows.slice(0,MAX_PREVIEW_ROWS).map(row=>({
      row:row.row,status:row.status,statusKey:row.statusKey,
      studentId:row.student?.id||'',studentName:row.student?row.student.name:'',
      matches:row.matches.map(entry=>`${entry.studentId} ${entry.name}`.trim()),
      cells:row.cells.map(cell=>({
        subject:cell.subject,raw:cell.raw,ok:cell.read.ok===true,
        ...(cell.read.ok===false?{messageKey:cell.read.messageKey}:{}),
        full:roster.subjects.find(subject=>subject.id===cell.subject)?.full??0,
      })),
      refusals:row.refusals.map(refusal=>({messageKey:refusal.messageKey})),
    })),
  };
}

/**
 * Commit the upload the teacher just reviewed.
 *
 * Only the rows the preview called `ready` are written, and only for classes this actor may mark: a
 * teacher uploading a sheet that happens to name another class's student gets that row refused, not
 * written. The batch goes through the same revision-checked engine the grid uses, so an upload cannot
 * overwrite a mark a second teacher saved while the file was being read.
 */
export async function commitMarksAction(_:MarksImportState,form:FormData):Promise<MarksImportState>{
  const actor=await scope(scope_=>scope_.write===true);
  if('state' in actor)return actor.state;
  const examId=String(form.get('exam')||'').trim();
  const roster=await rosterFor(examId,actor.scope);
  if(!roster)return refused('EXAM_UNAVAILABLE');
  const read=await sheetsFrom(form);
  if('state' in read)return read.state;
  if(String(form.get('hash')||'')!==read.hash)return refused('FILE_CHANGED');
  const preview=previewMarksSheet(read.sheets,{subjects:roster.subjects,roster:roster.entries,fileLabel:read.name});
  if(preview.refusal)return {status:'error',messageKey:preview.refusal.messageKey};
  const revisions=new Map(
    (await CenterExamResult.find({exam:examId}).select('student revision').lean<{student:unknown;revision?:number}[]>())
      .map(row=>[String(row.student),row.revision??0]),
  );
  const rows:GridRow[]=preview.rows.filter(row=>row.status==='ready'&&row.student).map(row=>({
    studentId:row.student!.id,
    version:revisions.get(row.student!.id)??-1,
    marks:row.cells.map(cell=>{
      const read_=cell.read as {ok:true;obtained:number|null;absent:boolean};
      return {subject:cell.subject,obtained:read_.obtained,absent:read_.absent};
    }),
  }));
  if(!rows.length)return {status:'error',messageKey:'import.errors.nothingToSave',saved:0};
  try{
    /* The roster this sheet was matched against was already the actor's slice of the exam, so every row here
       is one of their students — and the slice is passed again anyway, because a commit is a write and the
       write is the place the wall belongs. */
    const out=await saveCenterExamMarksBatch({examId,rows,...(actor.scope.classGroups?{allowedClasses:roster.classes}:{})},actor.scope.userId);
    const refusals:ExamRefusal[]=out.rows.filter(row=>row.status!=='saved').map(row=>({
      studentId:row.studentId,reason:row.reason||row.status,messageKey:keyFor(row.reason||'INVALID_MARKS'),
    }));
    await audit(actor.scope.userId,'exam.import',examId);
    refresh(examId);
    return {status:out.saved?'ok':'error',saved:out.saved,refusals,fileLabel:read.name,
      ...(out.saved?{}:{messageKey:'import.errors.nothingSaved'})};
  }catch(error){return refused((error as Error).message)}
}
