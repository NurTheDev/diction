import mongoose from 'mongoose';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {requireArchiverPage,getFeaturePermission} from '@/lib/admin/guard';
import {Link} from '@/i18n/navigation';
import {Lead} from '@/models/Lead';
import {LeadTrial} from '@/models/LeadTrial';
import {CenterClassGroup} from '@/models/CenterRecords';
import {Batch} from '@/models/Academic';
import {validWeeklySchedule} from '@/lib/leads/trial-batch-rules';
import {LeadTrialProgram} from '@/components/admin/lead-trial-program';
import {matchingTrialClasses,trialGroupGrade} from '@/lib/leads/trial-program-rules';
import {formatNumber} from '@/lib/admin/format';
export const dynamic='force-dynamic';
export default async function TrialPage({params}:{params:Promise<{id:string;locale:string}>}){
  await requireArchiverPage();const {id,locale}=await params;
  if(!mongoose.isValidObjectId(id))notFound();
  const lead=await Lead.findById(id).select('studentName leadId student admission classGroup classLabel').lean<{studentName:string;leadId:string;student:unknown;admission:unknown;classGroup:number|null;classLabel:string}|null>();
  if(!lead)notFound();
  const groups=await CenterClassGroup.find({active:true}).select('name academicYear').sort({academicYear:-1,'name.bn':1}).limit(200).lean<{_id:unknown;name:{bn:string;en:string};academicYear:number}[]>();
  const batches=await Batch.find({active:true}).select('titleBn titleEn classGroup grade trialWeekdays trialStart trialEnd').limit(500).lean();
  const trial=await LeadTrial.findOne({lead:id}).select('status days student classGroup batch trialStart trialEnd').lean<{status:string;student:unknown;classGroup:unknown;batch:unknown;trialStart:string;trialEnd:string;days:{date:string;present:boolean|null;staffFeedback:{liked:boolean;comment:string;respondent:string;at:Date}|null;selfFeedback:{liked:boolean;comment:string;respondent:string;at:Date}|null}[]}|null>();
  const t=await getTranslations('trialProgram');
  const options=groups.map(group=>({id:String(group._id),name:group.name,year:group.academicYear}));
  const grade=lead.classGroup??trialGroupGrade({bn:lead.classLabel||'',en:''});
  const matching=matchingTrialClasses(grade,options);
  const available=matching.length?matching:options;
  const classLabel=grade?t('gradeLabel',{grade:formatNumber(grade,locale==='en'?'en':'bn')}):lead.classLabel||t('unknownClass');
  const enrollmentAccess=await getFeaturePermission('students','write');
  const canEnroll=!!enrollmentAccess&&['admin','superadmin','staff'].includes(enrollmentAccess.role);
  return <div className="data-exports"><header className="admin-heading"><div><h1>{t('title')}</h1><p>{lead.studentName} · {lead.leadId}</p></div><Link href={`/admin/leads/${id}`} className="admin-mini-button">{t('back')}</Link></header>
    {lead.student&&!trial?<p className="notice-box">{t('alreadyEnrolled')}</p>:lead.admission&&!trial?<p className="notice-box">{t('existingAdmission')}</p>:
      <LeadTrialProgram lead={id} canEnroll={canEnroll} classLabel={classLabel} hasClassMatch={matching.length>0} classes={available.map(group=>({id:group.id,name:(locale==='en'?group.name.en:group.name.bn)||group.name.bn,year:group.year}))} batches={batches.filter(batch=>batch.classGroup&&validWeeklySchedule(batch.trialWeekdays,batch.trialStart,batch.trialEnd)&&available.some(group=>group.id===String(batch.classGroup))&&(!grade||Number(batch.grade)===grade)).map(batch=>({id:String(batch._id),classGroup:String(batch.classGroup),name:(locale==='en'?batch.titleEn:batch.titleBn)||batch.titleBn,days:batch.trialWeekdays||[],start:batch.trialStart||'',end:batch.trialEnd||''}))} trial={trial?{status:trial.status,batch:trial.batch?String(trial.batch):null,trialStart:trial.trialStart||'',trialEnd:trial.trialEnd||'',student:trial.student?String(trial.student):null,classGroup:String(trial.classGroup),days:trial.days.map(day=>({date:day.date,present:day.present??null,staffFeedback:day.staffFeedback?{liked:day.staffFeedback.liked,comment:day.staffFeedback.comment,respondent:day.staffFeedback.respondent,at:new Date(day.staffFeedback.at).toISOString()}:null,selfFeedback:day.selfFeedback?{liked:day.selfFeedback.liked,comment:day.selfFeedback.comment,respondent:day.selfFeedback.respondent,at:new Date(day.selfFeedback.at).toISOString()}:null}))}:null}/>}
  </div>;
}
