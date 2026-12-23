/**
 * The Recycle Bin engine (R1): soft delete, restore, reference blocking and the 30-day purge.
 *
 * One registry describes every participating record type: how to name a row for dialogs, whether
 * something still references it (so "১৪ জন শিক্ষার্থী এই ক্লাস ব্যবহার করে — মুছে ফেলা যাবে না" is a
 * real count, not a guess), and which Cloudinary assets the purge job must destroy. Actions, the
 * Recycle Bin page and the scheduled job all go through these five functions, so the rules cannot
 * drift between modules.
 *
 * Authorization is NOT decided here: callers must hold requireAdmin() for delete/purge and
 * requireArchiver() for archive-style writes. This file only moves data and writes the audit row.
 */
import {Types,type Model} from 'mongoose';
import {formatNumber,type Digits} from './format';
import bnMessages from '@/messages/bn.json';
import enMessages from '@/messages/en.json';
import {Editorial} from '@/models/Editorial';
import {Lead} from '@/models/Lead';
import {CenterMeeting} from '@/models/CenterMeeting';
import {Alumni} from '@/models/Alumni';
import {ParentVideo} from '@/models/ParentVideo';
import {CenterVoiceNote} from '@/models/CenterVoiceNote';
import {CenterHomework} from '@/models/CenterHomework';
import {LeadTrial} from '@/models/LeadTrial';
import {Course} from '@/models/Course';
import {LearningMaterial} from '@/models/LearningMaterial';
import {MediaFile} from '@/models/MediaFile';
import {PortalNotice} from '@/models/PortalNotice';
import {FAQContent,FacilityContent,SiteSettingsContent} from '@/models/PublicContent';
import {TeacherContent} from '@/models/PublicContent';
import {HeroBanner} from '@/models/HeroBanner';
import {AchievementRecord} from '@/models/AchievementRecord';
import {PracticeTest} from '@/models/PracticeTest';
import {PublicSheet} from '@/models/PublicSheet';
import {CenterClassGroup,CenterExam,CenterExamAdmission,CenterExamParticipant,CenterExamResult,CenterStudent} from '@/models/CenterRecords';
import {OPEN_TRIAL} from '@/lib/leads/trial-program-rules';
import {CenterExamRoutine} from '@/models/CenterExamRoutine';
import {Admission,ContactMessage,Slot,TrialBooking} from '@/models/Intake';
import {User} from '@/models/User';
import {Exam,Result,Student as AcademicStudent} from '@/models/Academic';
import {ModelTest,TestAttempt} from '@/models/ModelTest';
import {TeacherCandidate} from '@/models/TeacherCandidate';
import {DailyRoutine,MasterRoutine,TeachingAssignment} from '@/models/Routine';
import {weekdayName} from '@/lib/routine/time';
import {managedStaffRoles} from '@/schemas/admin-staff';
import {binFilter,liveFilter,purgeAtFor,RECYCLE_RETENTION_DAYS} from '@/models/recycle';
import {audit} from '@/lib/admin/helpers';
import {getCloudinary} from '@/lib/cloudinary';
import {revalidatePath} from 'next/cache';

export {recycleKinds,archivableKinds,canArchiveKind} from './recycle-kinds';
export type RecycleKind=import('./recycle-kinds').RecycleKind;

export interface ReferenceCount{count:number;messageKey:string}
export interface CloudAsset{publicId:string;resource:'image'|'raw'|'video'}
type AnyDoc=Record<string,any>&{_id:Types.ObjectId};

export interface RecycleKindDef{
  kind:RecycleKind;
  /** The kind's name as a catalog key inside `recycleBin` (`kindNames.lead`): the bin page paints it in
      the reader's language and the registry never stores a sentence of its own. */
  labelKey:string;
  model:()=>Model<any>;
  nameOf:(doc:AnyDoc)=>string;
  references?:(id:string)=>Promise<ReferenceCount[]>;
  assets?:(doc:AnyDoc)=>CloudAsset[];
  /** Public routes that render this kind, so delete/restore/purge can revalidate them. */
  publicPaths?:(doc:AnyDoc)=>string[];
  /** Extra fields saved in the same write that bins the record: what a restore needs to put back. */
  keep?:(id:string)=>Promise<Record<string,unknown>>;
  /** Rows that belong to the record and go where it goes. */
  follow?:{bin?:(id:string)=>Promise<unknown>;restore?:(id:string)=>Promise<unknown>;purge?:(id:string)=>Promise<unknown>};
  /** How to archive/hide instead of deleting (the staff floor). Undefined = no archive path. */
  archiveSet?:Record<string,unknown>;
}

const localized=(doc:AnyDoc,field:string):string=>{
  const value=doc?.[field];
  if(!value)return '';
  if(typeof value==='string')return value;
  return value.bn||value.en||'';
};

export const recycleRegistry:RecycleKindDef[]=[
  {kind:'editorial',labelKey:'kindNames.editorial',model:()=>Editorial,nameOf:d=>localized(d,'title')||d.slug,
   publicPaths:d=>{const root=d.kind==='notice'?'/notices':d.kind==='gallery'?'/gallery':'/blog';return d.slug?[root,`${root}/${d.slug}`]:[root]},archiveSet:{published:false}},
  {kind:'course',labelKey:'kindNames.course',model:()=>Course,nameOf:d=>localized(d,'title')||d.slug,publicPaths:()=>['/courses'],archiveSet:{published:false}},
  {kind:'material',labelKey:'kindNames.material',model:()=>LearningMaterial,nameOf:d=>localized(d,'title'),archiveSet:{published:false}},
  {kind:'media',labelKey:'kindNames.media',model:()=>MediaFile,nameOf:d=>String(d.publicId||d.url).split('/').pop()||'media',
   references:async id=>{
     const url=(await MediaFile.findById(id).select('url').lean<AnyDoc>())?.url;
     if(!url)return [];
     const [editorial,teacher,settings,hero]=await Promise.all([
       Editorial.countDocuments({$or:[{imageUrl:url},{extraImages:url}]}),
       TeacherContent.countDocuments({photoUrl:url}),
       SiteSettingsContent.countDocuments({logoUrl:url}),
       HeroBanner.countDocuments({imageUrl:url}),
     ]);
     const total=editorial+teacher+settings+hero;
     return total?[{count:total,messageKey:'recycleBin.kinds.imageInUse'}]:[];
   },
   assets:d=>d.storage==='mongo'||!d.publicId?[]:[{publicId:String(d.publicId),resource:'image'}]},
  {kind:'portalNotice',labelKey:'kindNames.portalNotice',model:()=>PortalNotice,nameOf:d=>localized(d,'title'),archiveSet:{published:false}},
  {kind:'faq',labelKey:'kindNames.faq',model:()=>FAQContent,nameOf:d=>localized(d,'question')||d.key,publicPaths:()=>['','/about'],archiveSet:{published:false}},
  {kind:'facility',labelKey:'kindNames.facility',model:()=>FacilityContent,nameOf:d=>localized(d,'title')||d.key,publicPaths:()=>['','/facilities'],archiveSet:{published:false}},
  {kind:'achievementRecord',labelKey:'kindNames.achievementRecord',model:()=>AchievementRecord,nameOf:d=>d?.card?.name||d.slug,publicPaths:()=>[''],archiveSet:{status:'draft'}},
  {kind:'practiceTest',labelKey:'kindNames.practiceTest',model:()=>PracticeTest,nameOf:d=>d.title||d.slug,
   publicPaths:d=>d.slug?['/practice-tests',`/practice-tests/${d.slug}`]:['/practice-tests'],archiveSet:{published:false}},
  {kind:'publicSheet',labelKey:'kindNames.publicSheet',model:()=>PublicSheet,nameOf:d=>localized(d,'title')||d.slug,
   publicPaths:d=>d.slug?['/lecture-sheets',`/lecture-sheets/${d.slug}`]:['/lecture-sheets'],archiveSet:{published:false}},
  {kind:'classGroup',labelKey:'kindNames.classGroup',model:()=>CenterClassGroup,nameOf:d=>`${localized(d,'name')||'class'} ${d.academicYear||''}`.trim(),
   archiveSet:{active:false},
   /* Only people hold a class. Its old exams stay, and carry the class's name from here on. */
   references:async id=>{
     const [students,examOnly,trials]=await Promise.all([
       CenterStudent.countDocuments({classGroup:id,status:{$ne:'removed'}}),
       CenterExamAdmission.countDocuments({classGroup:id,status:'active'}),
       LeadTrial.countDocuments({classGroup:id,status:{$in:OPEN_TRIAL}}),
     ]);
     const refs:ReferenceCount[]=[];
     if(students)refs.push({count:students,messageKey:'recycleBin.kinds.classStudents'});
     if(examOnly)refs.push({count:examOnly,messageKey:'recycleBin.kinds.classExamOnly'});
     if(trials)refs.push({count:trials,messageKey:'recycleBin.kinds.classTrials'});
     return refs;
   },
   follow:{bin:async id=>{
     const past=await CenterClassGroup.findOne({_id:id,...binFilter}).select('name shift academicYear').lean<AnyDoc>();
     if(!past)return;
     const every={classGroups:id,deletedAt:{$nin:[]}};
     await CenterExam.updateMany(every,{$pull:{pastClasses:{_id:past._id}}});
     await CenterExam.updateMany(every,{$push:{pastClasses:{_id:past._id,name:past.name,shift:past.shift||'',academicYear:past.academicYear}}});
   }}},
  {kind:'centerExam',labelKey:'kindNames.centerExam',model:()=>CenterExam,nameOf:d=>localized(d,'name'),
   /* The marks stay where they are: every reader asks for a live exam first, so a binned exam shows no
      result anywhere, and a restore brings all of them back. Its line in the monthly routine would send
      students to an exam that is gone, so it waits inside the exam. */
   keep:async id=>({routineLine:await CenterExamRoutine.findOne({exam:id}).lean()}),
   follow:{
     bin:id=>CenterExamRoutine.deleteMany({exam:id}),
     restore:async id=>{
       const line=(await CenterExam.findById(id).select('routineLine').lean<AnyDoc>())?.routineLine;
       if(!line)return;
       // The same day and subject may have been given to another exam meanwhile; the exam itself still returns.
       await CenterExamRoutine.create(line).catch(error=>{if(error?.code!==11000)throw error});
       await CenterExam.updateOne({_id:id},{$unset:{routineLine:1}});
     },
     purge:id=>Promise.all([CenterExamResult.deleteMany({exam:id}),CenterExamParticipant.deleteMany({exam:id})]),
   }},
  // ── second wave (§E6): the record types that had no destructive control at all ────────────
  {kind:'slot',labelKey:'kindNames.slot',model:()=>Slot,
   nameOf:d=>[d.grade,d.subject,d.startAt?new Date(d.startAt).toISOString().slice(0,10):''].filter(Boolean).join(' · '),
   publicPaths:()=>['/trial-class'],archiveSet:{enabled:false},
   references:async id=>{
     const bookings=await TrialBooking.countDocuments({slot:id,status:'booked'});
     return bookings?[{count:bookings,messageKey:'recycleBin.kinds.slotBookings'}]:[];
   }},
  {kind:'trialBooking',labelKey:'kindNames.trialBooking',model:()=>TrialBooking,nameOf:d=>d.studentName||d.reference},
  {kind:'admission',labelKey:'kindNames.admission',model:()=>Admission,nameOf:d=>d.studentName||d.reference,
   references:async id=>{
     const doc=await Admission.findById(id).select('status').lean<AnyDoc>();
     return doc&&doc.status==='enrolled'?[{count:1,messageKey:'recycleBin.kinds.admissionConverted'}]:[];
   }},
  {kind:'contactMessage',labelKey:'kindNames.contactMessage',model:()=>ContactMessage,nameOf:d=>d.name||d.reference},
  {kind:'heroBanner',labelKey:'kindNames.heroBanner',model:()=>HeroBanner,nameOf:d=>d.key||'home',
   publicPaths:()=>[''],archiveSet:{published:false}},
  {kind:'teacher',labelKey:'kindNames.teacher',model:()=>TeacherContent,nameOf:d=>localized(d,'name')||d.slug,
   publicPaths:()=>['/teacher'],archiveSet:{published:false}},
  {kind:'portalAccount',labelKey:'kindNames.portalAccount',model:()=>User,nameOf:d=>d.email||d.phone||d.name,
   archiveSet:{active:false},
   references:async id=>{
     const doc=await User.findById(id).select('role').lean<AnyDoc>();
     if(!doc)return [];
     const refs:ReferenceCount[]=[];
     if((managedStaffRoles as readonly string[]).includes(doc.role))refs.push({count:1,messageKey:'recycleBin.kinds.accountStaffRole'});
     const profiles=await AcademicStudent.countDocuments({user:id});
     if(profiles)refs.push({count:profiles,messageKey:'recycleBin.kinds.accountStudentProfiles'});
     return refs;
   }},
  {kind:'exam',labelKey:'kindNames.exam',model:()=>Exam,nameOf:d=>d.titleBn||d.titleEn,
   archiveSet:{published:false},
   references:async id=>{
     const results=await Result.countDocuments({exam:id});
     return results?[{count:results,messageKey:'recycleBin.kinds.legacyExamResults'}]:[];
   }},
  {kind:'modelTest',labelKey:'kindNames.modelTest',model:()=>ModelTest,nameOf:d=>d.titleBn||d.titleEn,
   archiveSet:{published:false},
   references:async id=>{
     const attempts=await TestAttempt.countDocuments({test:id});
     return attempts?[{count:attempts,messageKey:'recycleBin.kinds.modelTestAttempts'}]:[];
   }},
  // ── R3: visitor leads. Archiving is deliberately NOT offered here — a lead has no "unpublished"
  // state, and the brief's 18-month rule is a suggestion on the list, not a field write.
  {kind:'lead',labelKey:'kindNames.lead',model:()=>Lead,nameOf:d=>d.studentName||d.leadId,
   references:async id=>{
     const doc=await Lead.findById(id).select('admission trialBooking student').lean<AnyDoc>();
     if(!doc)return [];
     if(doc.admission||doc.student||doc.trialBooking)return [{count:1,messageKey:'recycleBin.kinds.leadConverted'}];
     return await LeadTrial.exists({lead:id})?[{count:1,messageKey:'recycleBin.kinds.leadTrial'}]:[];
   }},
  /* R4 · A CV is a private record with no public route to revalidate and no archive state, so this
     entry carries only a name, the reference block (a CV that already made a Teacher profile is a
     hiring record, and binning it would leave the profile claiming an origin the bin is hiding) and
     the Cloudinary assets the purge job has to destroy: the CV file is a `raw` upload, the photo an
     image, and neither is stored as bytes in Mongo. */
  {kind:'teacherCandidate',labelKey:'kindNames.teacherCandidate',model:()=>TeacherCandidate,nameOf:d=>d.name||d.candidateId,
   references:async id=>{
     const doc=await TeacherCandidate.findById(id).select('hiredAsTeacherId').lean<AnyDoc>();
     return doc?.hiredAsTeacherId?[{count:1,messageKey:'recycleBin.kinds.teacherCandidateHired'}]:[];
   },
   assets:d=>[
     ...(d.cvPublicId?[{publicId:String(d.cvPublicId),resource:'raw' as const}]:[]),
     ...(d.photoPublicId?[{publicId:String(d.photoPublicId),resource:'image' as const}]:[]),
   ]},
  /* R9 · the class routine. None of these three has a public route — a timetable is the centre's own
     paper, not a page on the website — and none of them is referenced by anything the bin counts: a
     working sheet holds a COPY of the week's periods rather than a pointer to them, so binning a day of
     the master routine leaves every sheet that was written from it intact and readable. That is also
     why a delete here is never blocked, which is what the owner's "nothing is locked" asks for.

     The name is read off the labels the engine wrote when the record was saved (`classLabel`,
     `teacherLabel`), because `nameOf` is synchronous and the bin page has no language to ask for: a
     deleted record says what it was called, in the words it was written in. */
  {kind:'masterRoutine',labelKey:'kindNames.masterRoutine',model:()=>MasterRoutine,
   nameOf:d=>[localized(d,'classLabel'),d.shift,
     Number.isFinite(Number(d.weekday))?weekdayName(Number(d.weekday),'bn'):''].filter(Boolean).join(' · '),
   archiveSet:{active:false}},
  {kind:'dailyRoutine',labelKey:'kindNames.dailyRoutine',model:()=>DailyRoutine,
   nameOf:d=>[localized(d,'classLabel'),d.date,d.shift].filter(Boolean).join(' · ')},
  {kind:'teachingAssignment',labelKey:'kindNames.teachingAssignment',model:()=>TeachingAssignment,
   nameOf:d=>[d.teacherLabel,localized(d,'subject'),localized(d,'classLabel')].filter(Boolean).join(' · '),
   archiveSet:{active:false}},
  /* #13 · homework is a class's own paper: no public route, nothing references it. */
  {kind:'homework',labelKey:'kindNames.homework',model:()=>CenterHomework,
   nameOf:d=>[d.title,d.dueDate].filter(Boolean).join(' · ')},
  /* #21 · a teacher's meeting time: portal only, nothing references it. */
  {kind:'meeting',labelKey:'kindNames.meeting',model:()=>CenterMeeting,
   nameOf:d=>[d.teacherName,d.startAt instanceof Date?d.startAt.toISOString().slice(0,16).replace('T',' '):''].filter(Boolean).join(' · ')},
  /* #34 · an alumni wall entry: public at /alumni. */
  {kind:'alumni',labelKey:'kindNames.alumni',model:()=>Alumni,nameOf:d=>[d.name,d.batchYear].filter(Boolean).join(' · '),publicPaths:()=>['/alumni']},
  /* #52 · a parent's-corner video: portal only. */
  {kind:'parentVideo',labelKey:'kindNames.parentVideo',model:()=>ParentVideo,nameOf:d=>d.title||d.youtubeId},
  /* #48 · a teacher's voice note: portal only; the purge destroys the Cloudinary audio (resource `video`). */
  {kind:'voiceNote',labelKey:'kindNames.voiceNote',model:()=>CenterVoiceNote,nameOf:d=>[d.teacherName,d.createdAt instanceof Date?d.createdAt.toISOString().slice(0,10):''].filter(Boolean).join(' · '),
   assets:d=>d.publicId?[{publicId:String(d.publicId),resource:'video' as const}]:[]},
];

/**
 * Refresh the public routes that render a kind, so a delete, restore or purge is visible on the
 * website immediately instead of at the next ISR expiry. Outside a request context (unit tests,
 * scripts) there is no cache to invalidate and revalidatePath throws — that is expected and safe
 * to ignore, because those callers never served a cached page.
 */
export function revalidateKind(kind:RecycleKind,doc:AnyDoc|null):void{
  const def=kindDef(kind);
  const paths=def.publicPaths?def.publicPaths(doc||({} as AnyDoc)):[];
  for(const locale of ['bn','en'])for(const route of paths){
    try{revalidatePath(`/${locale}${route}`)}catch{/* no request context: nothing cached to refresh */}
  }
}

export function kindDef(kind:RecycleKind):RecycleKindDef{
  const def=recycleRegistry.find(entry=>entry.kind===kind);
  if(!def)throw new Error('UNKNOWN_RECYCLE_KIND');
  return def;
}

/** One recycleBin sentence in either language, straight from the catalogs. */
function recycleText(language:'bn'|'en',key:string,params:Record<string,unknown>={}):string{
  const catalog=(language==='bn'?bnMessages.recycleBin:enMessages.recycleBin) as unknown as Record<string,string>;
  const template=String(key.split('.').reduce<unknown>((node,part)=>((node||{}) as Record<string,unknown>)[part],catalog)??key);
  return template.replace(/\{(\w+)\}/g,(whole,name)=>(name in params?String(params[name]):whole));
}

/** The blocked-delete sentence, in one language, with the counts in that language's digits. */
export function blockedMessage(refs:ReferenceCount[],language:'bn'|'en'='bn',archivable=true):string{
  const digits:Digits=language==='bn'?'bn':'en';
  const parts=refs.map(ref=>{
    const count=formatNumber(ref.count,digits),key=ref.messageKey.replace('recycleBin.',''),text=recycleText(language,key,{count});
    // A sentence that places its own {count} is left alone; the others start with it.
    return text===recycleText(language,key)?`${count} ${text}`:text;
  }).join('; ');
  // "Archive it instead" is said only where an archive exists.
  return recycleText(language,archivable?'blocked':'blockedOnly',{parts});
}

/** Both languages at once: a caller that stores or forwards the refusal keeps the pair. */
export function blockedMessagePair(refs:ReferenceCount[],archivable=true):{messageBn:string;messageEn:string}{
  return {messageBn:blockedMessage(refs,'bn',archivable),messageEn:blockedMessage(refs,'en',archivable)};
}

export type SoftDeleteResult=
  |{status:'ok';purgeAt:Date;name:string}
  |{status:'blocked';refs:ReferenceCount[];message:string;messageBn:string;messageEn:string}
  |{status:'missing'};

/** Moves a live record into the bin for RECYCLE_RETENTION_DAYS. Refuses, with counts, when referenced. */
export async function softDelete(kind:RecycleKind,id:string,actor:string,now:Date=new Date(),language:'bn'|'en'='bn'):Promise<SoftDeleteResult>{
  const def=kindDef(kind);
  const refs=def.references?await def.references(id):[];
  const blocking=refs.filter(ref=>ref.count>0);
  if(blocking.length)return {status:'blocked',refs:blocking,message:blockedMessage(blocking,language,!!def.archiveSet),...blockedMessagePair(blocking,!!def.archiveSet)};
  const purgeAt=purgeAtFor(now);
  const doc=await def.model().findById(id).lean<AnyDoc>();
  // Achievement records forbid query updates: their consent and draft lifecycle must pass
  // document validation. Recycle them by saving a validated document instead of bypassing
  // the model's write guard. All other registry types retain the generic atomic update.
  if(kind==='achievementRecord'){
    const record=await AchievementRecord.findById(id).select('+photo +png +draftConsentReference +consent.evidenceReference +consentHistory');
    if(!record)return {status:'missing'};
    record.set({deletedAt:now,deletedBy:new Types.ObjectId(actor),purgeAt});
    await record.save();
  }else{
    const updated=await def.model().updateOne({_id:id,...liveFilter},{$set:{...await def.keep?.(id),deletedAt:now,deletedBy:actor,purgeAt}});
    if(!updated.matchedCount)return {status:'missing'};
  }
  await def.follow?.bin?.(id);
  await audit(actor,`recycle.delete:${kind}`,id);
  revalidateKind(kind,doc);
  return {status:'ok',purgeAt,name:def.nameOf(doc||({} as AnyDoc))};
}

export type RestoreResult={status:'ok'}|{status:'missing'}|{status:'not-in-bin'};

export async function restoreRecord(kind:RecycleKind,id:string,actor:string):Promise<RestoreResult>{
  const def=kindDef(kind);
  if(kind==='achievementRecord'){
    const record=await AchievementRecord.findOne({_id:id,...binFilter}).select('+photo +png +draftConsentReference +consent.evidenceReference +consentHistory');
    if(record){
      record.set({deletedAt:null,deletedBy:null,purgeAt:null});
      await record.save();
      await audit(actor,`recycle.restore:${kind}`,id);
      revalidateKind(kind,await def.model().findById(id).lean<AnyDoc>());
      return {status:'ok'};
    }
  }
  const updated=kind==='achievementRecord'?null:await def.model().updateOne({_id:id,...binFilter},{$set:{deletedAt:null,deletedBy:null,purgeAt:null}});
  if(!updated?.matchedCount){
    const live=await def.model().exists({_id:id,...liveFilter});
    return live?{status:'not-in-bin'}:{status:'missing'};
  }
  await def.follow?.restore?.(id);
  await audit(actor,`recycle.restore:${kind}`,id);
  revalidateKind(kind,await def.model().findById(id).lean<AnyDoc>());
  return {status:'ok'};
}

export interface BinEntry{kind:RecycleKind;labelKey:string;id:string;name:string;deletedAt:Date;purgeAt:Date|null}

export async function binList(kind:RecycleKind|undefined,limit=200):Promise<BinEntry[]>{
  const defs=kind?[kindDef(kind)]:recycleRegistry;
  const perKind=await Promise.all(defs.map(async def=>{
    const docs=await def.model().find(binFilter).sort({purgeAt:1}).limit(limit).lean<AnyDoc[]>();
    return docs.map(doc=>({kind:def.kind,labelKey:def.labelKey,id:String(doc._id),name:def.nameOf(doc),deletedAt:doc.deletedAt,purgeAt:doc.purgeAt??null}));
  }));
  return perKind.flat().sort((a,b)=>(a.purgeAt?.getTime()??0)-(b.purgeAt?.getTime()??0)).slice(0,limit);
}

export async function binCounts():Promise<Record<string,number>>{
  const counts=await Promise.all(recycleRegistry.map(async def=>[def.kind,await def.model().countDocuments(binFilter)] as const));
  return Object.fromEntries(counts);
}

export type PurgeOneResult={status:'ok';name:string}|{status:'missing'};

/** Super Admin "delete forever": assets destroyed first, then the document, then the audit row. */
export async function purgeOne(kind:RecycleKind,id:string,actor:string):Promise<PurgeOneResult>{
  const def=kindDef(kind);
  const doc=await def.model().findOne({_id:id,...binFilter}).lean<AnyDoc>();
  if(!doc)return {status:'missing'};
  for(const asset of def.assets?def.assets(doc):[]){
    try{
      const result=await getCloudinary().uploader.destroy(asset.publicId,{resource_type:asset.resource});
      if(result.result!=='ok'&&result.result!=='not found')console.error(`Cloudinary destroy failed for ${asset.publicId}`);
    }catch(error){console.error(`Cloudinary destroy unavailable for ${asset.publicId}: ${(error as Error).message}`)}
  }
  revalidateKind(kind,doc);
  await def.follow?.purge?.(id);
  await def.model().deleteOne({_id:doc._id},{recycleAny:true} as never);
  await audit(actor,`recycle.purge:${kind}`,id);
  return {status:'ok',name:def.nameOf(doc)};
}

export type ArchiveResult={status:'ok'}|{status:'missing'}|{status:'no-archive'};

/** The staff floor: hide without deleting. Writes the kind's archive fields and revalidates. */
export async function archiveRecord(kind:RecycleKind,id:string,actor:string):Promise<ArchiveResult>{
  const def=kindDef(kind);
  if(!def.archiveSet)return {status:'no-archive'};
  const updated=await def.model().updateOne({_id:id,...liveFilter},{$set:def.archiveSet});
  if(!updated.matchedCount)return {status:'missing'};
  await audit(actor,`recycle.archive:${kind}`,id);
  revalidateKind(kind,await def.model().findById(id).lean<AnyDoc>());
  return {status:'ok'};
}

export interface PurgeReport{kind:RecycleKind;purged:number;assetFailures:number}

/**
 * The daily job's worker: everything whose 30 days are up is destroyed for good, Cloudinary assets
 * first. Asset failures are counted, not swallowed silently, so the job can report them.
 */
export async function purgeExpired(now:Date=new Date(),actor?:string):Promise<PurgeReport[]>{
  const reports:PurgeReport[]=[];
  for(const def of recycleRegistry){
    const due=await def.model().find({...binFilter,purgeAt:{$lte:now}}).limit(500).lean<AnyDoc[]>();
    let purged=0,assetFailures=0;
    for(const doc of due){
      const assets=def.assets?def.assets(doc):[];
      for(const asset of assets){
        try{
          const result=await getCloudinary().uploader.destroy(asset.publicId,{resource_type:asset.resource});
          if(result.result!=='ok'&&result.result!=='not found')assetFailures++;
        }catch{assetFailures++}
      }
      revalidateKind(def.kind,doc);
      await def.follow?.purge?.(String(doc._id));
      await def.model().deleteOne({_id:doc._id},{recycleAny:true} as never);
      // AdminAudit.actor is a required User ref, so the unattended daily job records its totals in
      // its own report/log; a human-triggered purge (Super Admin "delete forever") names the actor.
      if(actor)await audit(actor,`recycle.purge:${def.kind}`,String(doc._id));
      purged++;
    }
    reports.push({kind:def.kind,purged,assetFailures});
  }
  return reports;
}
