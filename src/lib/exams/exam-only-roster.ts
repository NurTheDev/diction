import {runningYearFirst,splitsIntoGroups} from '@/lib/classes/class-catalog';
import mongoose from 'mongoose';
import {CenterClassGroup,CenterExam,CenterExamParticipant,CenterExamResult,CenterExamAdmission,CenterActivityLog} from '@/models/CenterRecords';
import {classShiftWords} from '@/lib/classes/shift-words';
import {routineShiftWords} from '@/lib/classes/class-shared';
import {historicalExamOnlyCohortMatches} from './exam-only-cohort';

export type ExamOnlyClassChoice={id:string;name:string;shifts:string[];splits?:boolean};
type Group={_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};academicYear:number;level?:string;shift?:string;shifts?:string[]};

/** Use the same canonical shift words as the routine and its shift-specific exams. */
export async function examOnlyClasses(locale:string):Promise<ExamOnlyClassChoice[]>{
  const labels=await classShiftWords();
  const groups=await CenterClassGroup.find({active:true}).select('name level academicYear shift shifts')
    .sort({academicYear:-1,order:1,'name.bn':1}).limit(200).lean<Group[]>();
  return runningYearFirst(groups).map(group=>({id:String(group._id),name:`${(locale==='en'?group.name.en:group.name.bn)||group.name.bn} · ${group.academicYear}`,
    splits:splitsIntoGroups({id:String(group._id),name:group.name,level:group.level,year:group.academicYear})!==false,
    shifts:routineShiftWords({shifts:group.shifts||[],shift:group.shift||''},labels)}));
}

export async function validExamOnlyClass(classGroup:string,examShift:string,session:mongoose.ClientSession){
  const group=await CenterClassGroup.findOne({_id:classGroup,active:true}).select('shift shifts').session(session)
    .lean<{shift?:string;shifts?:string[]}|null>();
  if(!group)throw Error('CLASS_UNAVAILABLE');
  const labels=await classShiftWords();
  const shifts=routineShiftWords({shifts:group.shifts||[],shift:group.shift||''},labels);
  if(shifts.length?!shifts.includes(examShift):examShift!=='')throw Error('SHIFT_UNAVAILABLE');
}

/** Missing examShift on older exams means class-wide, just like an explicit empty shift. */
export function examOnlyDraftShiftFilter(shift:string){
  return {$in:shift?['',null,shift]:['',null]};
}

/** Materialize eligible exam-only registrations. A published exam is frozen; a class-wide draft
 * includes every shift, while a shift-specific draft admits only that exact shift. */
export async function registerExamOnlyDrafts(admission:{_id:mongoose.Types.ObjectId;classGroup?:mongoose.Types.ObjectId;examShift?:string;name:string;guardianPhone:string;startMonth:string},actor:string,session:mongoose.ClientSession){
  if(!admission.classGroup)return;
  const shift=admission.examShift||'';
  const exams=await CenterExam.find({status:'draft',classGroups:admission.classGroup,date:{$gte:`${admission.startMonth}-01`},
    examShift:examOnlyDraftShiftFilter(shift)}).select('_id').limit(201).session(session).lean<{_id:mongoose.Types.ObjectId}[]>();
  if(exams.length>200)throw Error('LIMIT');
  for(const exam of exams){
    const existing=await CenterExamParticipant.findOne({exam:exam._id,classGroup:admission.classGroup,name:admission.name,
      guardianPhone:admission.guardianPhone,admission:{$exists:false}}).session(session).select('_id').lean<{_id:mongoose.Types.ObjectId}|null>();
    if(existing){
      await CenterExamParticipant.updateOne({_id:existing._id,admission:{$exists:false}},{$set:{admission:admission._id}},{session,runValidators:true});
      continue;
    }
    const result=await CenterExamParticipant.updateOne({exam:exam._id,admission:admission._id},
      {$setOnInsert:{exam:exam._id,admission:admission._id,classGroup:admission.classGroup,name:admission.name,guardianPhone:admission.guardianPhone,roll:''}},
      {upsert:true,session,runValidators:true});
    if(result.upsertedCount)await CenterActivityLog.create([{actor,action:'exam-only.register',target:admission._id,
      after:{exam:String(exam._id),classGroup:String(admission.classGroup),automatic:true}}],{session});
  }
}

/** Called in the transaction which creates a draft exam, so future exams inherit current admissions. */
export async function registerExamAdmissionsForNewDraft(exam:{_id:mongoose.Types.ObjectId;date:string;classGroups:mongoose.Types.ObjectId[];examShift?:string},actor:string,session:mongoose.ClientSession):Promise<number>{
  const admissions=await CenterExamAdmission.find({status:'active',classGroup:{$in:exam.classGroups},startMonth:{$lte:exam.date.slice(0,7)},
    ...(exam.examShift?{examShift:exam.examShift}:{})}).select('_id classGroup examShift name guardianPhone startMonth').limit(501).session(session)
    .lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId;examShift?:string;name:string;guardianPhone:string;startMonth:string}[]>();
  if(admissions.length>500)throw Error('LIMIT');
  let added=0;
  for(const admission of admissions){
    // A pre-program exam-only row already appears in the grid. Link it rather than creating a
    // duplicate name/phone (and preserve any marks entered against that row's original ID).
    const legacy=await CenterExamParticipant.findOne({exam:exam._id,classGroup:admission.classGroup,name:admission.name,
      guardianPhone:admission.guardianPhone,admission:{$exists:false}}).session(session).select('_id').lean<{_id:mongoose.Types.ObjectId}|null>();
    if(legacy){
      const linked=await CenterExamParticipant.updateOne({_id:legacy._id,admission:{$exists:false}},{$set:{admission:admission._id}},{session,runValidators:true});
      if(linked.matchedCount)await CenterActivityLog.create([{actor,action:'exam-only.register',target:admission._id,
        after:{exam:String(exam._id),classGroup:String(admission.classGroup),automatic:true,linkedExisting:true}}],{session});
      continue;
    }
    const result=await CenterExamParticipant.updateOne({exam:exam._id,admission:admission._id},
      {$setOnInsert:{exam:exam._id,admission:admission._id,classGroup:admission.classGroup,name:admission.name,guardianPhone:admission.guardianPhone,roll:''}},
      {upsert:true,session,runValidators:true});
    if(result.upsertedCount){
      added++;
      await CenterActivityLog.create([{actor,action:'exam-only.register',target:admission._id,
        after:{exam:String(exam._id),classGroup:String(admission.classGroup),automatic:true}}],{session});
    }
  }
  return added;
}

/** Check existing registrations before assigning a previously classless admission. An old
 * published exam may already have marks, so never delete/recreate its participant merely to
 * attach the same class and shift to the admission. */
export async function linkedExamOnlyCohortMatches(
  registrations:{exam:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}[],
  classGroup:string,examShift:string,session:mongoose.ClientSession,
):Promise<boolean>{
  if(!registrations.length)return true;
  const exams=await CenterExam.find({_id:{$in:registrations.map(row=>row.exam)}})
    .select('_id classGroups examShift').session(session)
    .lean<{_id:mongoose.Types.ObjectId;classGroups:mongoose.Types.ObjectId[];examShift?:string}[]>();
  return historicalExamOnlyCohortMatches(registrations,exams,classGroup,examShift);
}

/** Existing cohort changes still require no marks and no published exams. The exception is
 * setting a class on a legacy classless admission whose linked exam rows already match it. */
export async function replaceExamOnlyClass(admission:{_id:mongoose.Types.ObjectId;classGroup?:mongoose.Types.ObjectId;examShift?:string;name:string;guardianPhone:string;startMonth:string},
  classGroup:string,examShift:string,actor:string,session:mongoose.ClientSession){
  await validExamOnlyClass(classGroup,examShift,session);
  const registrations=await CenterExamParticipant.find({admission:admission._id}).select('_id exam classGroup').limit(501).session(session)
    .lean<{_id:mongoose.Types.ObjectId;exam:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}[]>();
  if(registrations.length>500)throw Error('LIMIT');
  if(!admission.classGroup&&await linkedExamOnlyCohortMatches(registrations,classGroup,examShift,session)){
    // Same historical cohort: retain participant IDs, rolls, marks and published results verbatim.
    const saved=await CenterExamAdmission.updateOne({_id:admission._id,classGroup:null},{$set:{classGroup,examShift}},{session,runValidators:true});
    if(!saved.matchedCount)throw Error('CONFLICT');
    await CenterActivityLog.create([{actor,action:'exam-only.class',target:admission._id,
      before:{classGroup:'',examShift:admission.examShift||''},after:{classGroup,examShift,linkedExisting:true}}],{session});
    await registerExamOnlyDrafts({...admission,classGroup:new mongoose.Types.ObjectId(classGroup),examShift},actor,session);
    return;
  }
  if(registrations.length){
    // A classless legacy admission never discards a mismatching registration: moving it would
    // silently rewrite the historical cohort, so the mismatch is refused even without marks.
    if(!admission.classGroup||
       await CenterExamResult.exists({student:{$in:registrations.map(row=>row._id)}}).session(session)||
       await CenterExam.exists({_id:{$in:registrations.map(row=>row.exam)},status:'published'}).session(session))
      throw Error(!admission.classGroup?'COHORT_CONFLICT':'RESULTS_LOCKED');
    await CenterExamParticipant.deleteMany({_id:{$in:registrations.map(row=>row._id)}},{session});
  }
  await CenterExamAdmission.updateOne({_id:admission._id},{$set:{classGroup,examShift}},{session,runValidators:true});
  await CenterActivityLog.create([{actor,action:'exam-only.class',target:admission._id,
    before:{classGroup:String(admission.classGroup||''),examShift:admission.examShift||''},after:{classGroup,examShift}}],{session});
  await registerExamOnlyDrafts({...admission,classGroup:new mongoose.Types.ObjectId(classGroup),examShift},actor,session);
}
