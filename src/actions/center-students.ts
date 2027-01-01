'use server';
import {randomInt} from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {getTranslations} from 'next-intl/server';
import {getFeaturePermission,requireAdmin,requireFeaturePermission} from '@/lib/admin/guard';
import {acquireCenterLocks,identityLock,studentLock,normalizeIdentityName} from '@/lib/center/import-locks';
import {centerStudentSchema,centerStudentEditSchema,optEmail,
  centerStudentFeeSchema,centerStudentHoldSchema,centerStudentTransferSchema} from '@/schemas/center';
import {createPortalAccountRecord} from '@/lib/academic/portal-account-create';
import {audit} from '@/lib/admin/helpers';
import {linkNewParent} from '@/lib/family/links';
import {normalizePhone} from '@/lib/center/phone';
import {CenterActivityLog,CenterClassGroup,CenterPayment,CenterStudent} from '@/models/CenterRecords';
import {User} from '@/models/User';
import {Lead} from '@/models/Lead';
import {LeadTrial} from '@/models/LeadTrial';
import {Batch,Student} from '@/models/Academic';
import {Admission} from '@/models/Intake';
import {OPEN_TRIAL} from '@/lib/leads/trial-program-rules';
import {checkRateLimit} from '@/lib/rate-limit';
import {duplicateAccountField,generateTemporaryPassword,preferredIdentifier,studentLoginId,
  type IssuedStudentCredentials} from '@/lib/center/student-account';
/* S1 · the rules a pause, a move and a price change are made of. They live in a module of their own and
   take plain records, so what a change means is proved without a database and without this door. */
import {monthIndexOf,monthWordOf,planClassTransfer,planFeeChange,planHold,planLift,readMonthWord,
  settledMonthInRange} from '@/lib/center/student-changes';
import {groupFromForm,type GroupChoice} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {isShiftKey,shiftInClass} from '@/lib/classes/class-shared';
import {runShifts} from '@/lib/classes/class-shifts';
import {shiftsOf as examShiftsOf} from '@/lib/exam-routine/rules';
import {dhakaCalendar} from '@/lib/center/month-status';
import {dhakaDay} from '@/lib/admin/today';
import {monthKey} from '@/lib/center/dues';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatNumber} from '@/lib/admin/format';
/* S2 · F-10: a removal is filed with the date it stops being kept, and the nightly job is what drops it. */
import {removalWindow,studentPurgeAt} from '@/lib/center/student-purge';
import {studentDirectoryStatusFilter} from '@/lib/center/student-counts';

export type CenterActionState={
  status:'idle'|'ok'|'invalid'|'duplicate'|'conflict'|'error';
  studentId?:string;
  fields?:string[];
  /** The operator's own sentence for what the write did, in the language they are reading. */
  message?:string;
  /** One-time login credentials, present only on the reply that created or reset the portal account. */
  credentials?:IssuedStudentCredentials;
};
const refresh=(keepSourceForm=false)=>{for(const lang of ['bn','en']){
  // Source admission/trial has just been claimed in this transaction. Refreshing the current
  // /students?new=1&admission=… route would re-read its now-closed source, render 404 and erase
  // the one-time credentials and newly offered ID-card link before staff can use them.
  if(!keepSourceForm)revalidatePath(`/${lang}/admin/students`);
  revalidatePath(`/${lang}/admin/students/dues`);revalidatePath(`/${lang}/admin/students/classes`);revalidatePath(`/${lang}/admin/classes`)}};
/** Group 3: a class has its own page, so a write to a student re-reads the class that student is on. */
const refreshClass=(classId:string)=>{if(!mongoose.isValidObjectId(classId))return;for(const lang of ['bn','en'])revalidatePath(`/${lang}/admin/classes/${classId}`)};

/** The shift a form chose for this class, or null when it has to be asked. Any of the four fits any class. */
type ShiftClass={shift?:string;shifts?:string[]};
function chosenShift(group:ShiftClass,wanted:string|undefined):string|null{
  const runs=examShiftsOf(group);
  if(wanted)return runs.includes(wanted)||isShiftKey(wanted)?wanted:null;
  return runs.length===1?runs[0]:null;
}
/** A class that lists its shifts gets this one too. A class that lists none stays a whole-day class: only the student carries it. */
const startsShift=(group:ShiftClass,shift:string):boolean=>!!group.shifts?.length&&isShiftKey(shift)&&!group.shifts.includes(shift);

/**
 * Enrolling a student now ALSO creates their student login, in the SAME transaction.
 *
 * If account creation fails for any reason (duplicate email, validation, outage), the whole transaction
 * aborts — there is never a half-written `CenterStudent` without its account. Each student gets a unique
 * CSPRNG temporary password hashed with bcrypt(12) and `mustChangePassword:true`. The plaintext password
 * is returned once in this action's reply and is never stored or logged.
 */
/** "Class 9 or Class 10 in 2027?", asked in the admission form from November. */
const newYearOf=(form:FormData)=>{
  const answer=String(form.get('newYearStays')||''),{year,month}=dhakaCalendar(new Date());
  return month>10&&/^[01]$/.test(answer)?{newYear:{year:year+1,stays:answer==='1'}}:{};
};
export async function createCenterStudent(_:CenterActionState,form:FormData):Promise<CenterActionState>{
  const sourceLead=String(form.get('sourceLead')||'');
  // An admission form becoming a student: admin-only (the generic path below), and claimed in the same transaction.
  const sourceAdmission=sourceLead?'':String(form.get('sourceAdmission')||'');
  // Generic enrollment stays admin-only. A staff member explicitly granted Students write access
  // may admit ONLY from an open trial; the transaction below rechecks that link before any write.
  const admin=sourceLead?await getFeaturePermission('students','write'):await requireAdmin();
  if(!admin||!['admin','superadmin','staff'].includes(admin.role))throw Error('UNAUTHORIZED');
  const v=centerStudentSchema.safeParse(Object.fromEntries(form));
  if(!v.success)return {status:'invalid',fields:v.error.issues.map(i=>String(i.path[0]))};
  const p=v.data;
  const admits=admin.role==='admin'||admin.role==='superadmin';
  const leadText=sourceLead?await getTranslations('trialProgram'):null;
  if(sourceLead&&!mongoose.isValidObjectId(sourceLead))return {status:'invalid',fields:['sourceLead']};
  if(sourceAdmission&&!mongoose.isValidObjectId(sourceAdmission))return {status:'invalid',fields:['sourceAdmission']};
  await CenterStudent.init();
  await User.init();
  const shiftClass=await CenterClassGroup.findOne({_id:p.classGroup,active:true}).select('shift shifts').lean<{shift?:string;shifts?:string[]}|null>();
  if(!shiftClass)return {status:'invalid',fields:['classGroup']};
  const shift=chosenShift(shiftClass,p.examShift);
  if(!shift)return {status:'invalid',fields:['examShift']};
  if(form.get('acceptDuplicate')!=='on'&&await CenterStudent.exists({'name.bn':p.nameBn,classGroup:p.classGroup,guardianPhone:p.guardianPhone,status:{$ne:'removed'}}))return {status:'duplicate'};
  /* Fast pre-check for a friendly field error; re-checked inside the transaction for races. */
  if(p.email&&await User.exists({email:p.email}))return {status:'conflict',fields:['email']};
  /* Hashing outside the transaction keeps the write window short; a retry reuses the same issued secret
     unless a student-ID collision forced a new code (in which case the new code is what's returned). */
  const temporaryPassword=generateTemporaryPassword();
  const passwordHash=await bcrypt.hash(temporaryPassword,12),groupFields=groupFromForm(form,await subjectPlan());
  for(let attempt=0;attempt<3;attempt++){
    const code=`DC-${randomInt(10000000,100000000)}`,session=await mongoose.startSession();
    try{
      let id='',phoneShared=false;
      const pref=preferredIdentifier({email:p.email,studentPhone:p.studentPhone,phoneUsable:true,studentId:code});
      await session.withTransaction(async()=>{
        await acquireCenterLocks([`class:${p.classGroup.toLowerCase()}`,identityLock(p.classGroup,p.nameBn,p.guardianPhone)],session);
        const current=await CenterClassGroup.findOne({_id:p.classGroup,active:true}).select('name').session(session).lean<{name:{bn:string;en:string}}|null>();
        if(!current)throw new Error('Class unavailable');
        let trialId:unknown=null,batch:{_id:unknown;grade:string}|null=null;
        /* Without a trial the visitor must still be untouched: no admission form, no booked slot, no trial. */
        const free={_id:sourceLead,student:null,admission:null,trialBooking:null,trialProgram:null};
        if(sourceLead){
          const lead=await Lead.findOne({_id:sourceLead,student:null}).select('phones admission trialBooking trialProgram').session(session).lean<{phones?:{normalized:string}[];admission:unknown;trialBooking:unknown;trialProgram:unknown}|null>();
          const trial=await LeadTrial.findOne({lead:sourceLead,status:{$in:OPEN_TRIAL},student:null}).select('batch').session(session).lean<{_id:unknown;batch:unknown}|null>();
          // Any saved number of this visitor will do; a stranger's number means the wrong visitor is open.
          if(!lead||!lead.phones?.some(phone=>phone.normalized===p.guardianPhone))throw new Error('TRIAL_CHANGED');
          if(trial?String(lead.trialProgram)!==String(trial._id):!admits||!!(lead.admission||lead.trialBooking||lead.trialProgram))throw new Error('TRIAL_CHANGED');
          trialId=trial?._id??null;
          /* The trial's batch when it still runs in the class staff chose, else the class's only batch.
             No batch, or several, must never stop an admission. */
          const running=await Batch.find({classGroup:p.classGroup,active:true}).select('grade').session(session).lean<{_id:unknown;grade:string}[]>();
          batch=running.find(row=>String(row._id)===String(trial?.batch))||(running.length===1?running[0]:null);
        }
        if(form.get('acceptDuplicate')!=='on'){
          const candidates=await CenterStudent.find({classGroup:p.classGroup,guardianPhone:p.guardianPhone,status:{$ne:'removed'}}).select('name.bn').session(session).lean<{name:{bn:string}}[]>();
          if(candidates.some(c=>normalizeIdentityName(c.name.bn)===normalizeIdentityName(p.nameBn)))throw new Error('DUPLICATE');
        }
        if(p.email&&await User.exists({email:p.email}).session(session))throw new Error('EMAIL_TAKEN');
        /* Siblings often share a family number. A phone already on another login is left off `User.phone`
           rather than blocking the admission: the student signs in with email or their DC code, and the
           direct `centerStudent` ref still links their results. */
        // The guardian's own number is kept for the guardian's login: one number opens one login.
        const phoneTaken=p.studentPhone?p.studentPhone===p.guardianPhone||Boolean(await User.exists({phone:p.studentPhone}).session(session)):false;
        phoneShared=Boolean(p.studentPhone&&phoneTaken);
        const resolved=preferredIdentifier({email:p.email,studentPhone:p.studentPhone,phoneUsable:!phoneShared,studentId:code});
        pref.kind=resolved.kind;pref.value=resolved.value;
        const start={year:p.startYear,month:p.startMonth};
        const [created]=await CenterStudent.create([{studentId:code,name:{bn:p.nameBn,en:p.nameEn},email:p.email,classGroup:p.classGroup,examShift:shift,roll:p.roll,school:p.school,dob:p.dob||'',guardianName:p.guardianName,guardianPhone:p.guardianPhone,studentPhone:p.studentPhone,altPhone:p.altPhone,address:p.address,admissionDate:p.admissionDate,startMonth:start,...newYearOf(form),feeHistory:[{effectiveFrom:start,amount:p.monthlyFee}],classHistory:[{classGroup:p.classGroup,name:{bn:current.name.bn,en:current.name.en||''},effectiveFrom:start,changedBy:admin.id,changedAt:new Date()}],status:'active',notes:p.notes,...groupFields}],{session});
        if(startsShift(shiftClass,shift))await runShifts(p.classGroup,[shift],session);
        const [account]=await User.create([{
          name:(p.nameEn||p.nameBn).slice(0,120),
          role:'student',
          active:true,
          passwordHash,
          mustChangePassword:true,
          centerStudent:created._id,
          loginId:studentLoginId(code),
          ...(p.email?{email:p.email}:{}),
          ...(p.studentPhone&&!phoneShared?{phone:p.studentPhone}:{}),
        }],{session});
        if(batch)await Student.create([{user:account._id,grade:batch.grade,school:p.school||'',batches:[batch._id]}],{session});
        created.portalAccount=account._id as typeof created.portalAccount;
        await created.save({session});
        id=String(created._id);
        if(sourceLead){
          const moved=await Lead.updateOne(trialId?{_id:sourceLead,student:null,trialProgram:trialId}:free,{$set:{student:created._id,status:'admitted',convertedAt:new Date()},$push:{notes:{at:new Date(),by:admin.id,text:`${leadText!(trialId?'enrolledNote':'directNote')} ${code}`,outcome:'interested'}}},{session,runValidators:true});
          if(moved.matchedCount!==1)throw new Error('TRIAL_CHANGED');
          if(trialId){
            const finished=await LeadTrial.updateOne({_id:trialId,lead:sourceLead,student:null,status:{$in:OPEN_TRIAL}},
              {$set:{student:created._id,status:'enrolled',classGroup:p.classGroup,batch:batch?._id??null,feedbackTokenHash:'',feedbackExpiresAt:null}},{session});
            if(finished.matchedCount!==1)throw new Error('TRIAL_CHANGED');
          }
        }
        if(sourceAdmission){
          /* Claim the admission in the same transaction: a second enrolment of it (another tab, a double
             click) finds it already enrolled and writes nothing, so one form never becomes two students. */
          const claimed=await Admission.updateOne({_id:sourceAdmission,status:{$in:['pending','contacted','approved']}},{$set:{status:'enrolled'}},{session});
          if(claimed.matchedCount!==1)throw new Error('ADMISSION_CHANGED');
          await CenterActivityLog.create([{actor:admin.id,action:'admission.enrol',target:sourceAdmission,after:{student:created._id,studentId:code}}],{session});
        }
        await CenterActivityLog.create([{actor:admin.id,action:'student.create',target:created._id,after:created.toObject()}],{session});
        await CenterActivityLog.create([{actor:admin.id,action:'student.account.create',target:account._id,
          after:{student:created._id,studentId:code,identifierKind:pref.kind,phoneShared,mustChangePassword:true}}],{session});
      });
      refresh(!!sourceAdmission||!!sourceLead);refreshClass(p.classGroup);
      if(sourceAdmission)for(const lang of ['bn','en']){revalidatePath(`/${lang}/admin/admissions`);revalidatePath(`/${lang}/admin/admissions/${sourceAdmission}`)}
      if(sourceLead)for(const lang of ['bn','en']){revalidatePath(`/${lang}/admin/leads`);revalidatePath(`/${lang}/admin/leads/${sourceLead}`);revalidatePath(`/${lang}/admin/leads/${sourceLead}/trial`)}
      return {status:'ok',studentId:id,credentials:{...pref,studentCode:code,temporaryPassword,phoneShared}};
    }catch(e){
      const message=(e as Error).message;
      if(message==='DUPLICATE')return {status:'duplicate'};
      if(message==='TRIAL_CHANGED')return {status:'conflict',fields:['sourceLead']};
      if(message==='ADMISSION_CHANGED')return {status:'conflict',fields:['sourceAdmission']};
      if(message==='EMAIL_TAKEN')return {status:'conflict',fields:['email']};
      const dupField=duplicateAccountField(e);
      if(dupField&&dupField!=='portalAccount')return {status:'conflict',fields:[dupField]};
      if((e as {code?:number}).code!==11000){
        if(process.env.CENTER_DATA_MODE==='test')console.error('Create student error:',e);
        return {status:'error'};
      }
    }finally{await session.endSession()}
  }
  return {status:'error'};
}

export async function updateCenterStudent(_:CenterActionState,form:FormData):Promise<CenterActionState>{
  const admin=await requireFeaturePermission('students');
  const id=String(form.get('id')||''),revision=String(form.get('revision')||''),versionRaw=String(form.get('version')||'');
  const version=Number(versionRaw);
  if(!mongoose.isValidObjectId(id)||!/^\d{4}-\d{2}-\d{2}T/.test(revision)||!/^\d+$/.test(versionRaw)||!Number.isSafeInteger(version))return {status:'invalid'};
  const parsed=centerStudentEditSchema.safeParse(Object.fromEntries(form));
  if(!parsed.success)return {status:'invalid',fields:parsed.error.issues.map(i=>String(i.path[0]))};
  const p=parsed.data;
  const savedMessage=(await getTranslations('center'))('editSaved'),plan=await subjectPlan();
  /* The class this student is on, lifted out of the transaction so the class's own page can be
     re-read after the write commits. */
  let classGroup='';
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      const before=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}}).session(session)
        .lean<{_id:mongoose.Types.ObjectId;updatedAt:Date;revision?:number;classGroup:mongoose.Types.ObjectId;portalAccount?:mongoose.Types.ObjectId;[key:string]:unknown}|null>();
      if(!before||before.updatedAt.toISOString()!==revision||(before.revision??0)!==version)throw new Error('STALE');
      classGroup=String(before.classGroup);
      await acquireCenterLocks([studentLock(id),identityLock(String(before.classGroup),p.nameBn,p.guardianPhone)],session);
      if(form.get('acceptDuplicate')!=='on'){
        const candidates=await CenterStudent.find({_id:{$ne:id},classGroup:before.classGroup,guardianPhone:p.guardianPhone,status:{$ne:'removed'}}).select('name.bn').session(session).lean<{name:{bn:string}}[]>();
        if(candidates.some(c=>normalizeIdentityName(c.name.bn)===normalizeIdentityName(p.nameBn)))throw new Error('DUPLICATE');
      }
      if(before.portalAccount){
        /* Keep an already-issued login's contact fields in step with the record, without stealing an
           email or phone that belongs to somebody else. */
        if(p.email&&await User.exists({email:p.email,_id:{$ne:before.portalAccount}}).session(session))throw new Error('EMAIL_TAKEN');
        const phoneTaken=p.studentPhone?await User.exists({phone:p.studentPhone,_id:{$ne:before.portalAccount}}).session(session):null;
        await User.updateOne({_id:before.portalAccount,role:'student'},{
          $set:{name:(p.nameEn||p.nameBn).slice(0,120),...(p.email?{email:p.email}:{}),...(p.studentPhone&&!phoneTaken?{phone:p.studentPhone}:{})},
          ...((!p.email||!p.studentPhone||phoneTaken)?{$unset:{...(!p.email?{email:1}:{}),...(!p.studentPhone||phoneTaken?{phone:1}:{})}}:{}),
        },{session});
      }else if(p.email&&await User.exists({email:p.email}).session(session)){
        throw new Error('EMAIL_TAKEN');
      }
      const groupShift=await CenterClassGroup.findById(before.classGroup).select('shift shifts').session(session).lean<{shift?:string;shifts?:string[]}|null>();
      const selectedShift=groupShift?chosenShift(groupShift,p.examShift):null;
      if(!groupShift||!selectedShift)throw new Error('INVALID_SHIFT');
      if(startsShift(groupShift,selectedShift))await runShifts(before.classGroup,[selectedShift],session);
      const result=await CenterStudent.findOneAndUpdate(
        {_id:id,updatedAt:before.updatedAt,...(version===0?{$or:[{revision:0},{revision:{$exists:false}}]}:{revision:version})},
        /* `dob` is written only when the form carried it, so an edit that never showed the field cannot clear it. */
        {$set:{name:{bn:p.nameBn,en:p.nameEn},email:p.email,examShift:selectedShift,roll:p.roll,school:p.school,...(p.dob===undefined?{}:{dob:p.dob}),guardianName:p.guardianName,guardianPhone:p.guardianPhone,studentPhone:p.studentPhone,altPhone:p.altPhone,address:p.address,admissionDate:p.admissionDate,notes:p.notes,...groupFromForm(form,plan,before as GroupChoice)},$inc:{revision:1}},
        {new:true,runValidators:true,session},
      ).lean();
      if(!result)throw new Error('STALE');
      await CenterActivityLog.create([{actor:admin.id,action:'student.update',target:before._id,before,after:result}],{session});
    });
    refresh();refreshClass(classGroup);
    for(const lang of ['bn','en'])revalidatePath(`/${lang}/admin/students/${id}`);
    return {status:'ok',studentId:id,message:savedMessage};
  }catch(e){
    const message=(e as Error).message;
    const dupField=duplicateAccountField(e);
    if(message==='EMAIL_TAKEN'||dupField==='email')return {status:'conflict',fields:['email']};
    return {status:message==='STALE'?'conflict':message==='DUPLICATE'?'duplicate':'error'};
  }finally{await session.endSession()}
}

/**
 * For students enrolled before automatic accounts existed — and for an explicit password reset.
 *
 * Creating a missing account happens in one transaction with linking it onto the student. Resetting an
 * existing account requires `reset=1`, issues a fresh temporary password, sets `mustChangePassword:true`
 * and bumps `sessionVersion` so every previous session and reset link dies immediately.
 */
export async function provisionStudentAccount(_:CenterActionState,form:FormData):Promise<CenterActionState>{
  const admin=await requireAdmin();
  const id=String(form.get('id')||''),reset=form.get('renewPassword')==='1';
  if(!mongoose.isValidObjectId(id))return {status:'invalid'};
  if(!await checkRateLimit(`student-account-provision:${admin.id}`,20))return {status:'error'};
  const emailParsed=optEmail.safeParse(form.get('email'));
  if(!emailParsed.success)return {status:'invalid',fields:['email']};
  const result=await issueStudentLogin(admin.id,id,emailParsed.data,reset);
  if(result.status==='ok'){refresh();for(const lang of ['bn','en'])revalidatePath(`/${lang}/admin/students/${id}`)}
  return result;
}

/** One student's login, new or (with `reset`) a fresh first password. The caller has checked who is asking. */
async function issueStudentLogin(actor:string,id:string,email:string,reset:boolean):Promise<CenterActionState>{
  await User.init();
  const temporaryPassword=generateTemporaryPassword();
  const passwordHash=await bcrypt.hash(temporaryPassword,12);
  let credentials:IssuedStudentCredentials|undefined;
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([studentLock(id)],session);
      const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}}).session(session);
      if(!student)throw new Error('NOT_FOUND');
      const code=String(student.studentId);
      const effectiveEmail=email||String(student.email||'').trim().toLowerCase();
      const existing=student.portalAccount
        ?await User.findOne({_id:student.portalAccount,role:'student'}).select('_id').session(session).lean<{_id:mongoose.Types.ObjectId}|null>()
        :await User.findOne({centerStudent:student._id,role:'student'}).select('_id').session(session).lean<{_id:mongoose.Types.ObjectId}|null>();
      if(existing&&!reset)throw new Error('ACCOUNT_EXISTS');
      if(effectiveEmail&&await User.exists({email:effectiveEmail,...(existing?{_id:{$ne:existing._id}}:{})}).session(session))
        throw new Error('EMAIL_TAKEN');
      const phone=String(student.studentPhone||'');
      const phoneTaken=phone?phone===student.guardianPhone||await User.exists({phone,...(existing?{_id:{$ne:existing._id}}:{})}).session(session):null;
      const phoneShared=Boolean(phone&&phoneTaken);
      const pref=preferredIdentifier({email:effectiveEmail,studentPhone:phone,phoneUsable:!phoneShared,studentId:code});
      let accountId:mongoose.Types.ObjectId;
      if(existing){
        accountId=existing._id;
        await User.updateOne({_id:existing._id,role:'student'},{
          $set:{
            name:(student.name.en||student.name.bn).slice(0,120),
            active:true,
            passwordHash,
            mustChangePassword:true,
            centerStudent:student._id,
            ...(effectiveEmail?{email:effectiveEmail}:{}),
            ...(phone&&!phoneShared?{phone}:{}),
          },
          $unset:{resetTokenHash:1,resetExpiresAt:1,...(!effectiveEmail?{email:1}:{}),...(!phone||phoneShared?{phone:1}:{})},
          $inc:{sessionVersion:1},
        },{session});
      }else{
        const [created]=await User.create([{
          name:(student.name.en||student.name.bn).slice(0,120),
          role:'student',
          active:true,
          passwordHash,
          mustChangePassword:true,
          centerStudent:student._id,
          loginId:studentLoginId(code),
          ...(effectiveEmail?{email:effectiveEmail}:{}),
          ...(phone&&!phoneShared?{phone}:{}),
        }],{session});
        accountId=created._id as mongoose.Types.ObjectId;
      }
      student.portalAccount=accountId as typeof student.portalAccount;
      if(effectiveEmail)student.email=effectiveEmail;
      await student.save({session});
      await CenterActivityLog.create([{actor,action:existing?'student.account.reset':'student.account.create',
        target:accountId,after:{student:student._id,studentId:code,identifierKind:pref.kind,phoneShared,mustChangePassword:true}}],{session});
      credentials={...pref,studentCode:code,temporaryPassword,phoneShared};
    });
    return {status:'ok',studentId:id,credentials};
  }catch(e){
    const message=(e as Error).message;
    if(process.env.CENTER_DATA_MODE==='test'&&!['ACCOUNT_EXISTS','EMAIL_TAKEN'].includes(message))
      console.error('Provision account error:',e);
    if(message==='ACCOUNT_EXISTS')return {status:'conflict',fields:['portalAccount']};
    if(message==='EMAIL_TAKEN')return {status:'conflict',fields:['email']};
    const dupField=duplicateAccountField(e);
    if(dupField)return {status:'conflict',fields:[dupField]};
    return {status:'error'};
  }finally{await session.endSession()}
}

export type FamilyLogin={id:string;status:'ok'|'has'|'phone'|'error';login?:{value:string;password:string}};
/**
 * First logins for several students of a list, or for their guardians. Few at a time: each password takes a
 * moment to lock, so the screen asks again for the next ones. The passwords are in this answer and nowhere else.
 */
export async function makeFamilyLogins(ids:unknown,who:unknown):Promise<FamilyLogin[]>{
  const admin=await requireAdmin();
  if(!Array.isArray(ids)||ids.length>5||!ids.every(id=>typeof id==='string'&&mongoose.isValidObjectId(id))||(who!=='student'&&who!=='guardian'))return [];
  if(!await checkRateLimit(`family-logins:${admin.id}`,200))return ids.map(id=>({id,status:'error'}));
  const answers:FamilyLogin[]=[];
  for(const id of ids as string[]){
    if(who==='student'){
      const made=await issueStudentLogin(admin.id,id,'',false);
      answers.push(made.credentials?{id,status:'ok',login:{value:made.credentials.value,password:made.credentials.temporaryPassword}}
        :{id,status:made.fields?.includes('portalAccount')?'has':'error'});
      continue;
    }
    const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}}).select('name guardianName guardianPhone').lean<{name:{bn:string};guardianName?:string;guardianPhone?:string}|null>();
    const phone=normalizePhone(student?.guardianPhone||'');
    if(!student||!phone){answers.push({id,status:student?'phone':'error'});continue}
    // One guardian of two children has one login, which shows both.
    const holder=await User.findOne({phone}).select('role').lean<{role:string}|null>();
    if(holder){answers.push({id,status:holder.role==='parent'?'has':'phone'});continue}
    const password=generateTemporaryPassword(),name=(student.guardianName||'').trim()||(await getTranslations({locale:'bn',namespace:'accounts.families'}))('guardianOf',{name:student.name.bn});
    const made=await createPortalAccountRecord({name:name.slice(0,120),email:'',phone,role:'parent',passwordHash:await bcrypt.hash(password,12)});
    if(made.status==='ok'){await linkNewParent(String(made.userId),phone);await audit(admin.id,'portal.user.create',made.userId)}
    answers.push(made.status==='ok'?{id,status:'ok',login:{value:phone,password}}:{id,status:made.status==='error'&&made.message==='errPhoneTaken'?'phone':'error'});
  }
  return answers;
}

export type CenterSearchItem={id:string;studentId:string;nameBn:string;nameEn:string;classId:string;classBn:string;classEn:string;
  guardianPhone:string;guardianName:string;studentPhone:string;altPhone:string;roll:string;school:string;notes:string;address:string;admissionDate:string;
  status:'active'|'on_hold'|'removed';fee:number|null;
  /** The two numbers an inline edit carries back, or the write is refused as somebody else's. */
  revision:string;version:number;
  /** What a removed row is described by, and the reason behind the hold a held row is inside. */
  leaveMonth:string;removalReason:string;holdReason:string;
  /** What the student owes now. `null` is "not counted" — a removed student is outside the dues engine,
      and a class too big to read costs the row its total rather than reporting a wrong one. A paused
      student IS counted, because S1 stopped a pause from forgiving the months before it: the chip reads
      the arrears the student arrived with, and the months inside the pause are not in it. */
  dues:number|null;dueMonths:{year:number;month:number;due:number}[];
  /** The month the pause the row is inside took effect, as `YYYY-MM`, or empty when there is none. */
  holdFrom:string;
  /** F-12 · whether the class this row sits on is one the centre is running. Restoring a student whose
      class is closed or gone offers the classes that are running instead of putting them back on it. */
  classActive:boolean};
export type CenterSearchResult={items:CenterSearchItem[];total:number;page:number;error?:boolean;removed?:boolean};
/** Search uses a server-action POST rather than putting names or phone numbers in the URL. */
/** What each student on the page owes, read from the same engine the dues list reads, one pass per class. */
async function duesForStudents(classIds:string[],now:Date):Promise<{byStudent:Map<string,{total:number;months:{year:number;month:number;due:number}[]}>;failed:Set<string>}>{
  const byStudent=new Map<string,{total:number;months:{year:number;month:number;due:number}[]}>(),failed=new Set<string>();
  const {liveClassDues}=await import('@/lib/center/dues-query');
  for(const classId of [...new Set(classIds)]){
    try{
      const {rows}=await liveClassDues(classId,now);
      for(const row of rows)byStudent.set(String(row.student._id),{total:row.total,months:row.months.map(m=>({year:m.year,month:m.month,due:m.due}))});
    }catch{failed.add(classId)}
  }
  return {byStudent,failed};
}
/**
 * The class a search is scoped to, or an empty string for "all classes" (F-15).
 *
 * An empty string is the honest answer for an id that names nothing: the search is not scoped, and the
 * list the operator gets is the whole centre rather than an error page about one class.
 */
async function classScopeOf(classId:string):Promise<string>{
  const id=String(classId||'').trim();
  if(!id||!mongoose.isValidObjectId(id))return '';
  return await CenterClassGroup.exists({_id:id})?id:'';
}

export async function searchCenterStudents(input:{q:string;classId:string;status:string;page:number;removed?:boolean;shift?:string}):Promise<CenterSearchResult>{
  await requireFeaturePermission('students','read');
  const paymentAccess=!!await getFeaturePermission('payments','read');
  const {literalSearch}=await import('@/lib/admin/literal-search');
  const {formatDigits}=await import('@/lib/admin/format');
  const {dhakaCalendar}=await import('@/lib/center/month-status');
  const page=Number.isSafeInteger(input.page)?Math.max(1,Math.min(10000,input.page)):1;
  const q=typeof input.q==='string'?input.q.trim().slice(0,80):'';
  const classId=typeof input.classId==='string'?input.classId:'';
  const status=['active','on_hold','removed'].includes(input.status)?input.status:'';
  /* A removed student is filed away rather than deleted: the list the centre works from holds the
     students it is running, and the show-removed tick is where the ones it stopped running went — the
     same shape as the visitors list's show-closed tick. An explicit status wins over the tick, so
     asking for the removed ones by name needs no tick at all. */
  const removed=input.removed===true;
  /* F-15 · a class the search cannot name is not a broken screen. An id that is not an id, or one that
     names a class the centre no longer has — a stale link, a row filed in the Recycle Bin, a number typed
     into a picker — used to answer with a failure the operator could do nothing about, on a page whose
     only job was to list children. It now answers with every class, which is the list they were reaching
     for, and says nothing was wrong with the question. */
  const scoped=await classScopeOf(classId);
  const filter:Record<string,unknown>=studentDirectoryStatusFilter(status,removed);
  if(scoped)filter.classGroup=scoped;
  if(scoped&&typeof input.shift==='string'&&isShiftKey(input.shift))filter.examShift=input.shift;
  if(q){
    const re=literalSearch(q),digits=literalSearch(formatDigits(q,'en'));
    const matches=[{'name.bn':re},{'name.en':re},{guardianPhone:digits},{studentId:digits}];
    // The all-records view already has a status $or. Keep that condition when
    // searching instead of replacing it with the name/number $or.
    if(filter.$or){
      filter.$and=[{$or:filter.$or},{$or:matches}];
      delete filter.$or;
    }else filter.$or=matches;
  }
  try{
    type Row={_id:mongoose.Types.ObjectId;studentId:string;name:{bn:string;en:string};classGroup:mongoose.Types.ObjectId;
      guardianPhone:string;guardianName:string;studentPhone:string;altPhone:string;roll:string;school:string;notes:string;address:string;
      admissionDate:string;status:'active'|'on_hold'|'removed';revision?:number;updatedAt:Date;
      feeHistory:{effectiveFrom:{year:number;month:number};amount:number}[];
      holds:{start:{year:number;month:number};end?:{year:number;month:number};reason:string}[];
      removal?:{leaveDate?:string;reason?:string}};
    type Group={_id:mongoose.Types.ObjectId;name:{bn:string;en:string};active?:boolean};
    const [total,students]=await Promise.all([
      CenterStudent.countDocuments(filter),
      CenterStudent.find(filter)
        .select('studentId name classGroup guardianPhone guardianName studentPhone altPhone roll school notes address admissionDate status revision updatedAt feeHistory holds removal')
        .sort({'name.bn':1,_id:1}).skip((page-1)*20).limit(20).lean<Row[]>(),
    ]);
    const groups=await CenterClassGroup.find({_id:{$in:students.map(s=>s.classGroup)}}).select('name active').lean<Group[]>();
    const byId=new Map(groups.map(g=>[String(g._id),g]));
    const now=new Date(),today=dhakaCalendar(now),current=today.year*12+today.month;
    const owed=paymentAccess?await duesForStudents(students.map(s=>String(s.classGroup)),now):null;
    return {page,total,removed,items:students.map(s=>{
      const group=byId.get(String(s.classGroup));
      const history=[...s.feeHistory].sort((a,b)=>(b.effectiveFrom.year*12+b.effectiveFrom.month)-(a.effectiveFrom.year*12+a.effectiveFrom.month));
      const due=owed?.byStudent.get(String(s._id));
      /* The hold a student is inside is the one with no end, or the last one written: its reason is what
         the row owes the operator, because a held student looks idle and is not. */
      const holds=[...(s.holds||[])].reverse();
      const hold=holds.find(h=>!h.end)||holds[0];
      const holdFrom=hold&&hold.start?`${hold.start.year}-${String(hold.start.month).padStart(2,'0')}`:'';
      /* A pause with no month on it is a pause the fee run cannot place, so the row reads "not counted"
         rather than "no dues": the first names a gap somebody can close by giving the pause its month,
         the second reads as an account that is settled. */
      const heldNoMonth=s.status==='on_hold'&&!(s.holds||[]).some(h=>h.start);
      return {id:String(s._id),studentId:s.studentId,nameBn:s.name.bn,nameEn:s.name.en||'',
        classId:String(s.classGroup),classBn:group?.name.bn||'',classEn:group?.name.en||'',
        /* F-12 · a student whose class has been closed, or filed away, has nowhere to be put back to, and
           the sheet that restores them has to know that before it opens rather than on the write. */
        classActive:!!group&&group.active!==false,
        guardianPhone:s.guardianPhone,guardianName:s.guardianName||'',studentPhone:s.studentPhone||'',altPhone:s.altPhone||'',
        roll:s.roll||'',school:s.school||'',notes:s.notes||'',address:s.address||'',admissionDate:s.admissionDate||'',
        status:s.status,
        fee:paymentAccess?(history.find(f=>f.effectiveFrom.year*12+f.effectiveFrom.month<=current)?.amount??history[history.length-1]?.amount??null):null,
        revision:s.updatedAt.toISOString(),version:s.revision??0,
        leaveMonth:s.removal?.leaveDate||'',removalReason:s.removal?.reason||'',holdReason:hold?.reason||'',
        dues:!paymentAccess||s.status==='removed'||heldNoMonth||owed?.failed.has(String(s.classGroup))?null:(due?.total??0),
        dueMonths:paymentAccess?(due?.months??[]):[],holdFrom};
    })};
  }catch{return {items:[],total:0,page,error:true,removed}}
}

/** Restore a deliberately removed student, without silently billing the absence interval. */
/**
 * The profile header's two status doors (R8): Hold lifts a student out of the monthly run without
 * losing them, and Remove is the deliberate door to the removed list — a leave month and a reason
 * are required, only admin and super admin may walk it, and both write the activity log.
 */
/* The three histories a student carries, read as plain records. The model infers `any` for a subdocument
   array, and a planner that receives `any` is a planner nobody can prove: each is named here, and the
   door hands its planners these shapes and nothing else. */
/* An actor's id read off a stored row: the record holds an ObjectId where a planner's row declares the
   string it plans with. */
const stampOf=(value:unknown):string|undefined=>value?String(value):undefined;
type HoldLike={start:{year:number;month:number};end?:{year:number;month:number}|null;reason?:string;
  recordedBy?:unknown;endedBy?:unknown;createdAt?:Date;closedAt?:Date};
type ClassStepLike={classGroup:unknown;name?:{bn?:string;en?:string}|null;reason?:string;
  changedBy?:unknown;changedAt?:Date;effectiveFrom:{year:number;month:number}};
type FeeStepLike={amount?:number;reason?:string;changedBy?:unknown;changedAt?:Date;effectiveFrom:{year:number;month:number}};

/* S1 · F-01: a pause is a range of months, not a flag. The badge and the ⋯ menu both arrive here with
   the month the operator picked — `fromMonth` for a pause, `resume` for lifting one — and the record
   keeps one open range at a time: a pause appends it, a lift closes it at the month BEFORE the one the
   student resumes in, so the resume month is billed and every month inside the range stays unbilled for
   good. Nothing here touches what the student owed before the pause, which is why a paused student's
   arrears are still on the class's due list: a pause stops the meter, it does not forgive the run. */
export async function setStudentHold(_:CenterActionState,form:FormData):Promise<CenterActionState>{
  const admin=await requireFeaturePermission('students'),v=centerStudentHoldSchema.safeParse(Object.fromEntries(form));
  if(!v.success)return {status:'invalid',fields:v.error.issues.map(issue=>String(issue.path[0]||''))};
  const {id,reason}=v.data,hold=v.data.hold==='1',month=readMonthWord(hold?v.data.fromMonth:v.data.resume);
  if(!month)return {status:'invalid',fields:[hold?'fromMonth':'resume']};
  const t=await getTranslations('center');
  /* Every sentence this action can answer with is fetched BEFORE the write, the way the class door does
     it: a throw after a committed transaction must never turn an `ok` into an `error` and leave the
     operator with a write they were told had failed. */
  const words={ok:t(hold?'row.holdOk':'row.unholdOk'),already:t('holdDoor.already'),notHeld:t('holdDoor.notHeld'),
    tooEarly:t('holdDoor.tooEarly'),removed:t('holdDoor.removed'),failed:t('failure')};
  let classGroup='';
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([studentLock(id)],session);
      const student=await CenterStudent.findById(id).session(session);
      if(!student||student.status==='removed')throw Error('NOT_HOLDABLE');
      classGroup=String(student.classGroup||'');
      // A lift can add an active student to the class-wide fee roll; serialize with its roster read.
      if(mongoose.isValidObjectId(classGroup))await acquireCenterLocks([`class:${classGroup.toLowerCase()}`],session);
      /* Read as plain months, not spread out of Mongoose: a subdocument carries its fields behind
         getters, so spreading one copies its internals and the planner would read an empty record.
         Whole rows all the same. A pause the record already holds carries the name of whoever wrote it,
         and the schema requires that name, so a lift that handed the planner a picked-over copy was
         refused by the very record it was closing: the door answered "not saved" and no lift of a stored
         pause could ever be written. The stamps of an older move or an older price travel for the same
         reason — a timeline that forgets who made its earlier lines is a timeline nobody can trust. */
      const holds=((student.holds||[]) as HoldLike[]).map(entry=>({start:{year:entry.start.year,month:entry.start.month},
        end:entry.end?{year:entry.end.year,month:entry.end.month}:undefined,reason:entry.reason||'',
        recordedBy:stampOf(entry.recordedBy),endedBy:stampOf(entry.endedBy),createdAt:entry.createdAt,closedAt:entry.closedAt}));
      const now=new Date();
      let heldUntil='';
      if(hold){
        const planned=planHold({status:student.status,holds},{fromMonth:month,reason,actorId:admin.id,now});
        student.set('status',planned.status);student.set('holds',planned.holds);
      }else{
        const planned=planLift({status:student.status,holds},{resumeMonth:month,actorId:admin.id,now});
        student.set('status',planned.status);student.set('holds',planned.holds);
        heldUntil=planned.closed&&planned.closed.end?monthWordOf(planned.closed.end):'';
      }
      student.revision+=1;
      await student.save({session});
      await CenterActivityLog.create([{actor:admin.id,action:hold?'student.hold':'student.unhold',target:student._id,
        after:hold?{status:'on_hold',fromMonth:monthWordOf(month),reason:reason||''}
          :{status:'active',resumeMonth:monthWordOf(month),heldUntil}}],{session});
    });
    refresh();refreshClass(classGroup);
    return {status:'ok',message:words.ok};
  }catch(error){
    const code=(error as Error).message;
    if(process.env.CENTER_DATA_MODE==='test')console.error('Hold test error:',error);
    /* Each refusal is the planner's own rule, named: a second open pause, a lift with nothing to lift,
       and a resume month that would close the range backwards. */
    return code==='ALREADY_HELD'?{status:'invalid',fields:['fromMonth'],message:words.already}
      :code==='NOT_HELD'?{status:'invalid',fields:['resume'],message:words.notHeld}
      :code==='RESUME_TOO_EARLY'?{status:'invalid',fields:['resume'],message:words.tooEarly}
      :code==='NOT_HOLDABLE'?{status:'error',message:words.removed}
      :{status:'error',message:words.failed};
  }finally{await session.endSession()}
}

/* S1 · F-02: a student moves to another class from a month, and the classes they sat in before it stay
   on the record. `classGroup` is the class they are in — the roll, the dues and the routine all read it
   — and `classHistory` is the timeline behind it, one line per move, so a month's class context is a
   fact somebody can print rather than a memory. Both class pages are re-read: the one the student left
   loses a row and the one they arrived on gains one. */
export async function transferStudentClass(_:CenterActionState,form:FormData):Promise<CenterActionState>{
  const admin=await requireFeaturePermission('students'),v=centerStudentTransferSchema.safeParse(Object.fromEntries(form));
  if(!v.success)return {status:'invalid',fields:v.error.issues.map(issue=>String(issue.path[0]||''))};
  const {id,classGroup:targetId,reason}=v.data,month=readMonthWord(v.data.month);
  if(!month)return {status:'invalid',fields:['month']};
  const t=await getTranslations('center');
  const words={ok:t('transferDoor.ok'),same:t('transferDoor.same'),noClass:t('transferDoor.noClass'),
    before:t('transferDoor.beforeStart'),removed:t('transferDoor.removed'),failed:t('failure')};
  let from='',to='';
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`class:${targetId.toLowerCase()}`,studentLock(id)],session);
      const student=await CenterStudent.findById(id).session(session);
      if(!student||student.status==='removed')throw Error('NOT_TRANSFERABLE');
      /* Only a class the centre runs takes a student: an archived class is a history line, not a roll. */
      const target=await CenterClassGroup.findOne({_id:targetId,active:true}).select('name shifts').session(session)
        .lean<{name:{bn:string;en?:string};shifts?:string[]}|null>();
      if(!target)throw Error('NO_CLASS');
      from=String(student.classGroup||'');to=targetId;
      const current=mongoose.isValidObjectId(from)
        ?await CenterClassGroup.findById(from).select('name').session(session).lean<{name:{bn:string;en?:string}}|null>()
        :null;
      const planned=planClassTransfer(
        {classGroup:from,startMonth:{year:student.startMonth.year,month:student.startMonth.month},
          classHistory:((student.classHistory||[]) as ClassStepLike[]).map(entry=>({classGroup:String(entry.classGroup),
            name:{bn:entry.name?.bn||'',en:entry.name?.en||''},reason:entry.reason||'',
            changedBy:stampOf(entry.changedBy),changedAt:entry.changedAt,
            effectiveFrom:{year:entry.effectiveFrom.year,month:entry.effectiveFrom.month}}))},
        {targetClassId:targetId,targetClassName:{bn:target.name.bn,en:target.name.en||''},
          from:{id:from,name:{bn:current?.name.bn||'',en:current?.name.en||''}},
          effectiveMonth:month,reason,actorId:admin.id,now:new Date()});
      student.classGroup=new mongoose.Types.ObjectId(targetId);student.examShift=shiftInClass(student.examShift,target);
      student.set('classHistory',planned.classHistory);
      student.revision+=1;
      await student.save({session});
      await CenterActivityLog.create([{actor:admin.id,action:'student.transfer',target:student._id,
        before:{classGroup:from},after:{classGroup:to,effectiveMonth:monthWordOf(month),reason:reason||''}}],{session});
    });
    refresh();refreshClass(from);refreshClass(to);
    return {status:'ok',message:words.ok};
  }catch(error){
    const code=(error as Error).message;
    if(process.env.CENTER_DATA_MODE==='test')console.error('Transfer test error:',error);
    return code==='SAME_CLASS'?{status:'invalid',fields:['classGroup'],message:words.same}
      :code==='NO_CLASS'?{status:'invalid',fields:['classGroup'],message:words.noClass}
      :code==='BEFORE_START'?{status:'invalid',fields:['month'],message:words.before}
      :code==='NOT_TRANSFERABLE'?{status:'error',message:words.removed}
      :{status:'error',message:words.failed};
  }finally{await session.endSession()}
}

/* S1 · F-03: the price moves from a month, and the months before it keep the price they were billed at.
   The dues engine already reads `feeHistory` that way — each month takes the newest line whose
   `effectiveFrom` has arrived — so this door adds a line and changes nothing else. The one thing it
   refuses is reaching back over money the centre has taken: a month that was settled at a price was
   settled at that price, and the refusal names the month that stopped it. */
export async function updateStudentMonthlyFee(_:CenterActionState,form:FormData):Promise<CenterActionState>{
  await requireFeaturePermission('payments');
  const admin=await requireFeaturePermission('students'),v=centerStudentFeeSchema.safeParse(Object.fromEntries(form));
  if(!v.success)return {status:'invalid',fields:v.error.issues.map(issue=>String(issue.path[0]||''))};
  const {id,fee,reason}=v.data,month=readMonthWord(v.data.month);
  if(!month)return {status:'invalid',fields:['month']};
  const t=await getTranslations('center');
  /* The month a refusal is about is printed in the operator's own words and digits: a Bangla screen that
     answers "2026-02" is an answer nobody can read against the receipt in their hand. */
  const digits=await dashboardDigits(admin.id),months=t.raw('monthNames') as string[];
  const monthLabel=(value:{year:number;month:number}):string=>
    `${months[value.month-1]||''} ${formatNumber(value.year,digits)}`;
  const words={ok:t('feeDoor.ok'),before:t('feeDoor.beforeStart'),removed:t('feeDoor.removed'),failed:t('failure'),
    settled:t('feeDoor.settled')};
  let classGroup='',settledLabel='';
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([studentLock(id)],session);
      const student=await CenterStudent.findById(id).session(session);
      if(!student||student.status==='removed')throw Error('NOT_BILLABLE');
      classGroup=String(student.classGroup||'');
      /* What the centre has already taken, month by month — the same sum the dues engine reads. */
      const paid=await CenterPayment.aggregate<{_id:{year:number;month:number};paid:number}>([
        {$match:{student:new mongoose.Types.ObjectId(id),type:'monthly',status:'valid'}},
        {$group:{_id:{year:'$academicYear',month:'$month'},paid:{$sum:'$amount'}}},
      ]).session(session);
      const payments:Record<string,number>={};
      for(const row of paid)payments[monthKey(row._id.year,row._id.month)]=row.paid;
      const today=dhakaCalendar(new Date()),now=new Date();
      const settled=settledMonthInRange(payments,month,today);
      if(settled)settledLabel=monthLabel(settled);
      const history=((student.feeHistory||[]) as FeeStepLike[]).map(entry=>({amount:Number(entry.amount)||0,
        reason:entry.reason||'',changedBy:stampOf(entry.changedBy),changedAt:entry.changedAt,
        effectiveFrom:{year:entry.effectiveFrom.year,month:entry.effectiveFrom.month}}));
      const was=history.filter(entry=>monthIndexOf(entry.effectiveFrom)<=monthIndexOf(today))
        .sort((a,b)=>monthIndexOf(b.effectiveFrom)-monthIndexOf(a.effectiveFrom))[0]?.amount??0;
      const planned=planFeeChange(
        {startMonth:{year:student.startMonth.year,month:student.startMonth.month},feeHistory:history},
        {amount:fee,effectiveMonth:month,today,payments,reason,actorId:admin.id,now});
      student.set('feeHistory',planned.feeHistory);
      student.revision+=1;
      await student.save({session});
      await CenterActivityLog.create([{actor:admin.id,action:'student.fee',target:student._id,
        before:{amount:was},after:{amount:fee,effectiveMonth:monthWordOf(month),reason:reason||''}}],{session});
    });
    refresh();refreshClass(classGroup);
    return {status:'ok',message:words.ok};
  }catch(error){
    const code=(error as Error).message;
    if(process.env.CENTER_DATA_MODE==='test')console.error('Fee test error:',error);
    return code==='SETTLED_MONTH'
      ?{status:'invalid',fields:['month'],message:settledLabel?t('feeDoor.settledMonth',{month:settledLabel}):words.settled}
      :code==='BEFORE_START'?{status:'invalid',fields:['month'],message:words.before}
      :code==='NOT_BILLABLE'?{status:'error',message:words.removed}
      :{status:'error',message:words.failed};
  }finally{await session.endSession()}
}
export async function removeCenterStudent(_:CenterActionState,form:FormData):Promise<CenterActionState>{const admin=await requireFeaturePermission('students');if(admin.role!=='admin'&&admin.role!=='superadmin')return {status:'error'};const id=String(form.get('id')||''),leave=String(form.get('leave')||''),reason=String(form.get('reason')||'').trim();if(!mongoose.isValidObjectId(id)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(leave)||reason.length<3||reason.length>500)return {status:'invalid'};
  const removeMessage=(await getTranslations('center'))('row.removeOk');
  /* F-10 · read before the write, the way every sentence this action answers with is: a removal is filed
     with the date it stops being kept, so the nightly job can drop it without guessing what the centre
     meant by "removed". The window is the centre's own setting, and thirty days when it has chosen none. */
  const purgeAt=studentPurgeAt(new Date(),await removalWindow());
  let classGroup='';
  const session=await mongoose.startSession();try{await session.withTransaction(async()=>{await acquireCenterLocks([studentLock(id)],session);const student=await CenterStudent.findById(id).session(session);if(!student||student.status==='removed')throw Error('NOT_REMOVABLE');classGroup=String(student.classGroup);student.status='removed';student.removal={removedAt:new Date(),removedBy:new mongoose.Types.ObjectId(admin.id),reason,leaveDate:leave,purgeAt};student.revision+=1;await student.save({session});if(student.portalAccount)await User.updateOne({_id:student.portalAccount,role:'student'},{$set:{active:false},$unset:{resetTokenHash:1,resetExpiresAt:1},$inc:{sessionVersion:1}},{session});await CenterActivityLog.create([{actor:admin.id,action:'student.remove',target:student._id,after:{leaveDate:leave,reason,purgeAt:purgeAt.toISOString()}}],{session})});refresh();refreshClass(classGroup);for(const lang of ['bn','en'])revalidatePath(`/${lang}/admin/students/removed`);
  return {status:'ok',message:removeMessage}}catch(error){if(process.env.CENTER_DATA_MODE==='test')console.error('Remove test error:',error);return {status:'error'}}finally{await session.endSession()}}
export async function restoreCenterStudent(_:CenterActionState,form:FormData):Promise<CenterActionState>{const admin=await requireFeaturePermission('students'),id=String(form.get('id')||''),resume=String(form.get('resume')||''),reason=String(form.get('reason')||'').trim();if(!mongoose.isValidObjectId(id)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(resume)||reason.length<3||reason.length>500)return {status:'invalid'};
  /* F-12 · a student whose class has been closed, or filed in the Recycle Bin, has nowhere to be put
     back to: restoring them onto it would seat a child on a roll nobody opens and bill them on a class
     the centre has stopped running. So the sheet that restores such a student offers the classes that
     ARE running and posts the one the operator picked, and the restore carries the move with it — one
     write, one timeline line, the same planner the move door uses. */
  const targetId=String(form.get('classGroup')||'').trim();
  if(targetId&&!mongoose.isValidObjectId(targetId))return {status:'invalid',fields:['classGroup']};
  const tRestore=await getTranslations('center');
  const words={ok:tRestore('restore.ok'),noClass:tRestore('transferDoor.noClass'),
    before:tRestore('transferDoor.beforeStart'),duplicate:tRestore('restore.duplicate'),
    failed:tRestore('failure')};
  let classGroup='',movedTo='';
  const session=await mongoose.startSession();try{await session.withTransaction(async()=>{await acquireCenterLocks([studentLock(id)],session);const student=await CenterStudent.findById(id).session(session);if(!student||student.status!=='removed'||!student.removal?.leaveDate||/^(?:Workbook import undo:|Import undo:)/.test(student.removal?.reason||''))throw Error('NOT_RESTORABLE');const leave=String(student.removal.leaveDate).slice(0,7),leaveN=Number(leave.slice(0,4))*12+Number(leave.slice(5,7)),resumeN=Number(resume.slice(0,4))*12+Number(resume.slice(5,7));if(resumeN<=leaveN)throw Error('INVALID_RESUME');
      /* Only a class the centre runs takes a student back — the same rule the move door has always had.
         A class that has come back to life between the sheet opening and the write landing needs no move
         at all, so the target is dropped rather than written as a line that says the student moved. */
      let target=targetId,targetName={bn:'',en:''},targetShifts:string[]=[];
      if(target){const found=await CenterClassGroup.findOne({_id:target,active:true}).select('name shifts').session(session).lean<{name:{bn:string;en?:string};shifts?:string[]}|null>();if(!found)throw Error('NO_CLASS');if(String(student.classGroup)===target)target='';else{targetName={bn:found.name.bn,en:found.name.en||''};targetShifts=found.shifts||[]}}
      const onto=target||String(student.classGroup);
      await acquireCenterLocks([`class:${onto.toLowerCase()}`,identityLock(onto,student.name.bn,student.guardianPhone)],session);const same=await CenterStudent.find({classGroup:onto,guardianPhone:student.guardianPhone,status:{$ne:'removed'},_id:{$ne:student._id}}).select('name.bn').session(session).lean<{name:{bn:string}}[]>();if(same.some(x=>normalizeIdentityName(x.name.bn)===normalizeIdentityName(student.name.bn)))throw Error('DUPLICATE');classGroup=String(student.classGroup);
      if(target){
        const from=mongoose.isValidObjectId(classGroup)?await CenterClassGroup.findById(classGroup).select('name').session(session).lean<{name:{bn:string;en?:string}}|null>():null;
        const planned=planClassTransfer(
          {classGroup,startMonth:{year:student.startMonth.year,month:student.startMonth.month},
            classHistory:((student.classHistory||[]) as ClassStepLike[]).map(entry=>({classGroup:String(entry.classGroup),
              name:{bn:entry.name?.bn||'',en:entry.name?.en||''},reason:entry.reason||'',
              changedBy:stampOf(entry.changedBy),changedAt:entry.changedAt,
              effectiveFrom:{year:entry.effectiveFrom.year,month:entry.effectiveFrom.month}}))},
          {targetClassId:target,targetClassName:targetName,
            from:{id:classGroup,name:{bn:from?.name.bn||'',en:from?.name.en||''}},
            effectiveMonth:{year:Number(resume.slice(0,4)),month:Number(resume.slice(5,7))},
            reason,actorId:admin.id,now:new Date()});
        student.classGroup=new mongoose.Types.ObjectId(target);student.examShift=shiftInClass(student.examShift,{shifts:targetShifts});
        student.set('classHistory',planned.classHistory);
        movedTo=target;
      }const history=student.removal.toObject?student.removal.toObject():student.removal;student.removalHistory.push({...history,restoredAt:new Date(),restoredBy:admin.id,restoreReason:reason,resumeMonth:resume});if(resumeN>leaveN+1){const start=leaveN+1,end=resumeN-1;student.holds.push({start:{year:Math.floor((start-1)/12),month:(start-1)%12+1},end:{year:Math.floor((end-1)/12),month:(end-1)%12+1},reason:`Removed interval: ${reason}`,recordedBy:admin.id})}student.status='active';student.removal=undefined;student.revision+=1;await student.save({session});if(student.portalAccount)await User.updateOne({_id:student.portalAccount,role:'student'},{$set:{active:true}},{session});await CenterActivityLog.create([{actor:admin.id,action:'student.restore',target:student._id,before:history,after:{resumeMonth:resume,reason,...(movedTo?{classGroup:movedTo}:{})}}],{session})});refresh();refreshClass(classGroup);refreshClass(movedTo);for(const l of ['bn','en'])revalidatePath(`/${l}/admin/students/removed`);
  return {status:'ok',message:words.ok}}catch(e){const code=(e as Error).message;
  if(process.env.CENTER_DATA_MODE==='test')console.error('Restore test error:',e);
  return code==='DUPLICATE'?{status:'duplicate',message:words.duplicate}
    :code==='NO_CLASS'?{status:'invalid',fields:['classGroup'],message:words.noClass}
    :code==='BEFORE_START'?{status:'invalid',fields:['resume'],message:words.before}
    :code==='INVALID_RESUME'?{status:'invalid',fields:['resume'],message:words.failed}
    :{status:'error',message:words.failed}}finally{await session.endSession()}}
