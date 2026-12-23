import mongoose from 'mongoose';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {requireArchiverPage,getFeaturePermission} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {dhakaDay} from '@/lib/admin/today';
import {formatNumber} from '@/lib/admin/format';
import {Link} from '@/i18n/navigation';
import {Lead} from '@/models/Lead';
import {LeadTrial} from '@/models/LeadTrial';
import {CenterClassGroup} from '@/models/CenterRecords';
import {Batch} from '@/models/Academic';
import {matchClasses,runningYearFirst} from '@/lib/classes/class-catalog';
import {classNameYear,classShiftText} from '@/lib/classes/class-shared';
import {classDaysOff} from '@/lib/exam-routine/clash-data';
import {isOpenTrial} from '@/lib/leads/trial-program-rules';
import {whatsappHref} from '@/lib/leads/lead-phone';
import {shortDate} from '@/components/admin/list-dates';
import {validWeeklySchedule} from '@/lib/leads/trial-batch-rules';
import {LeadTrialProgram} from '@/components/admin/lead-trial-program';
import {TrialStart} from '@/components/admin/trial-start';
export const dynamic='force-dynamic';

type Feedback={liked:boolean;comment:string;respondent:string;at:Date}|null;
type TrialRow={status:string;student:unknown;classGroup:unknown;batch:unknown;trialStart:string;trialEnd:string;
  days:{date:string;present:boolean|null;staffFeedback:Feedback;selfFeedback:Feedback}[]};
type Group={_id:unknown;name:{bn:string;en:string};level?:string;academicYear:number;shift?:string;shifts?:string[]};
const feedback=(row:Feedback)=>row?{liked:row.liked,comment:row.comment,respondent:row.respondent}:null;

export default async function TrialPage({params}:{params:Promise<{id:string;locale:string}>}){
  const user=await requireArchiverPage();const {id,locale}=await params;
  if(!mongoose.isValidObjectId(id))notFound();
  const lead=await Lead.findById(id).select('studentName leadId student admission classGroup classLabel phones status doNotContact').lean<{phones?:{normalized:string}[];status?:string;doNotContact?:boolean;studentName:string;leadId:string;student:unknown;admission:unknown;classGroup:number|null;classLabel:string}|null>();
  if(!lead)notFound();
  const [t,ta,digits,trial,access]=await Promise.all([getTranslations('trialProgram'),getTranslations('classAdmin'),dashboardDigits(user.id),
    LeadTrial.findOne({lead:id}).select('status days student classGroup batch trialStart trialEnd').lean<TrialRow|null>(),
    getFeaturePermission('students','write')]);
  const language=locale==='en'?'en' as const:'bn' as const,today=dhakaDay();
  const title=(row:{bn:string;en:string})=>(language==='en'?row.en:row.bn)||row.bn;
  // "Class 8 - 2026 - Evening": in December this year's and next year's class can both fit one visitor.
  const className=(group:Group)=>[classNameYear(title(group.name),group.academicYear,formatNumber(group.academicYear,language==='en'?'en':digits)),
    classShiftText(group,{morning:ta('shiftMorning'),day:ta('shiftDay'),evening:ta('shiftEvening')})].filter(Boolean).join(' - ');
  const batchName=(row:{titleBn:string;titleEn:string})=>title({bn:row.titleBn,en:row.titleEn});
  const canEnroll=!!access&&['admin','superadmin','staff'].includes(access.role);

  async function start(){
    const groups=runningYearFirst(await CenterClassGroup.find({active:true}).select('name level academicYear shift shifts').sort({academicYear:-1,order:1,'name.bn':1}).limit(200).lean<Group[]>());
    const ids=groups.map(group=>String(group._id));
    const [batches,off]=await Promise.all([
      Batch.find({active:true,classGroup:{$in:ids}}).select('titleBn titleEn classGroup trialWeekdays trialStart trialEnd').limit(500).lean(),
      classDaysOff(ids,today)]);
    const said=lead!.classLabel||String(lead!.classGroup??'');
    const suggested=matchClasses(said,groups.map(group=>({id:String(group._id),name:group.name,level:group.level,year:group.academicYear}))).map(group=>group.id);
    return <TrialStart lead={id} suggested={suggested} today={today} digits={digits} language={language}
      classLabel={said}
      classes={groups.map(group=>({id:String(group._id),name:className(group),offDays:off.get(String(group._id))!.offDays,holidays:off.get(String(group._id))!.holidays}))}
      batches={batches.map(batch=>{const timed=validWeeklySchedule(batch.trialWeekdays,batch.trialStart,batch.trialEnd);
        return {id:String(batch._id),classGroup:String(batch.classGroup),name:batchName(batch),days:timed?batch.trialWeekdays||[]:[],start:timed?batch.trialStart||'':'',end:timed?batch.trialEnd||'':''}})}/>;
  }
  async function program(row:TrialRow){
    const [group,batch]=await Promise.all([
      CenterClassGroup.findById(row.classGroup).select('name academicYear shift shifts room').lean<(Group&{room?:string})|null>(),
      row.batch?Batch.findById(row.batch).select('titleBn titleEn').lean<{titleBn:string;titleEn:string}|null>():null]);
    const left=row.days.filter(day=>day.date>=today).map(day=>shortDate(day.date,digits,language));
    const phone=lead!.phones?.[0]?.normalized,silent=lead!.doNotContact||lead!.status==='do_not_contact';
    const message=[t('whatsappText',{name:lead!.studentName,class:group?className(group):t('archivedClass'),dates:left.join(', ')}),
      row.trialStart&&t('whatsappTime',{time:`${row.trialStart}–${row.trialEnd}`}),group?.room&&t('whatsappRoom',{room:group.room})].filter(Boolean).join('\n');
    const whatsapp=isOpenTrial(row.status)&&left.length&&phone&&!silent?`${whatsappHref(phone)}?text=${encodeURIComponent(message)}`:'';
    return <LeadTrialProgram lead={id} whatsapp={whatsapp} today={today} digits={digits} language={language} canEnroll={canEnroll} className={group?className(group):t('archivedClass')} batchName={batch?batchName(batch):''}
      trial={{status:row.status,student:row.student?String(row.student):null,time:row.trialStart?`${row.trialStart}–${row.trialEnd}`:'',
        days:row.days.map(day=>({date:day.date,present:day.present??null,staffFeedback:feedback(day.staffFeedback),selfFeedback:feedback(day.selfFeedback)}))}}/>;
  }
  return <div className="data-exports"><header className="admin-heading"><div><h1>{t('title')}</h1><p>{lead.studentName} · {lead.leadId}</p></div><Link href={`/admin/leads/${id}`} className="admin-mini-button">{t('back')}</Link></header>
    {trial?await program(trial):lead.student?<p className="notice-box">{t('alreadyEnrolled')}</p>:lead.admission?<p className="notice-box">{t('existingAdmission')}</p>:await start()}
  </div>;
}
