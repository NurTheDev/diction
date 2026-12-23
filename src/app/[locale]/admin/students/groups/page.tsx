import type mongoose from 'mongoose';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {StudentGroupsTable,SubjectPlanForm,type GroupRow} from '@/components/admin/student-groups';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatNumber} from '@/lib/admin/format';
import {getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {runningYearFirst,splitsIntoGroups} from '@/lib/classes/class-catalog';
import {getExamScope} from '@/lib/exams/exam-actor';
import {compareRoster} from '@/lib/exams/exam-view';
import {STUDENT_GROUPS,isStudentGroup,type GroupChoice} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {CenterClassGroup,CenterExamAdmission,CenterStudent} from '@/models/CenterRecords';
import {Lead} from '@/models/Lead';

export const dynamic='force-dynamic';
type Id=mongoose.Types.ObjectId;
type Group={_id:Id;name:{bn:string;en?:string};level?:string;academicYear:number};

/** Science, Commerce or Arts for a whole class at once, and the one list of what each group sits. */
export default async function StudentGroups({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{class?:string}>}){
  const admin=await requireFeaturePage('students'),{locale}=await params,query=await searchParams;
  const [t,digits,scope,canWrite,plan]=await Promise.all([getTranslations('exams.groups'),dashboardDigits(admin.id),getExamScope(),getFeaturePermission('students','write'),subjectPlan()]);
  const groups=runningYearFirst(await CenterClassGroup.find({active:true}).select('name level academicYear').sort({academicYear:-1,order:1,'name.bn':1}).limit(200).lean<Group[]>())
    .filter(group=>splitsIntoGroups({id:String(group._id),name:group.name,level:group.level,year:group.academicYear})!==false);
  const examOnlyToo=!!scope?.publish,ids=groups.map(group=>group._id),missing={group:{$nin:STUDENT_GROUPS}};
  const count=(rows:{_id:Id;count:number}[])=>new Map(rows.map(row=>[String(row._id),row.count]));
  const [all,without,guests,guestsWithout]=await Promise.all([
    CenterStudent.aggregate<{_id:Id;count:number}>([{$match:{classGroup:{$in:ids},status:{$ne:'removed'}}},{$group:{_id:'$classGroup',count:{$sum:1}}}]),
    CenterStudent.aggregate<{_id:Id;count:number}>([{$match:{classGroup:{$in:ids},status:{$ne:'removed'},...missing}},{$group:{_id:'$classGroup',count:{$sum:1}}}]),
    examOnlyToo?CenterExamAdmission.aggregate<{_id:Id;count:number}>([{$match:{classGroup:{$in:ids},status:'active'}},{$group:{_id:'$classGroup',count:{$sum:1}}}]):[],
    examOnlyToo?CenterExamAdmission.aggregate<{_id:Id;count:number}>([{$match:{classGroup:{$in:ids},status:'active',...missing}},{$group:{_id:'$classGroup',count:{$sum:1}}}]):[],
  ]);
  const [allOf,withoutOf,guestsOf,guestsWithoutOf]=[count(all),count(without),count(guests),count(guestsWithout)];
  const classes=groups.map(group=>{const id=String(group._id);return {id,name:`${(locale==='en'&&group.name.en)||group.name.bn} · ${formatNumber(group.academicYear,digits)}`,
    students:(allOf.get(id)||0)+(guestsOf.get(id)||0),missing:(withoutOf.get(id)||0)+(guestsWithoutOf.get(id)||0)}}).filter(group=>group.students||group.id===query.class);
  const current=classes.find(group=>group.id===query.class)||classes.find(group=>group.missing)||classes[0];
  let rows:GroupRow[]=[],fromVisitors=0;
  if(current){
    const [students,admissions]=await Promise.all([
      CenterStudent.find({classGroup:current.id,status:{$ne:'removed'}}).select('studentId name roll group subjectsOff subjectsOn').limit(500).lean<(GroupChoice&{_id:Id;studentId:string;name:{bn:string;en?:string};roll?:string})[]>(),
      examOnlyToo?CenterExamAdmission.find({classGroup:current.id,status:'active'}).select('name group subjectsOff subjectsOn').limit(500).lean<(GroupChoice&{_id:Id;name:string})[]>():[],
    ]);
    const row=(person:GroupChoice&{_id:Id},name:string,code:string,roll:string,examOnly:boolean):GroupRow=>({id:String(person._id),name,code,roll,examOnly,group:person.group||'',off:person.subjectsOff||[],on:person.subjectsOn||[]});
    // Those still without a group come first: they are the work on this page.
    rows=[...students.map(student=>row(student,(locale==='en'&&student.name.en)||student.name.bn,student.studentId,student.roll||'',false)),...admissions.map(guest=>row(guest,guest.name,'','',true))]
      .sort((a,b)=>Number(isStudentGroup(a.group))-Number(isStudentGroup(b.group))||compareRoster(a,b));
    fromVisitors=await Lead.countDocuments({student:{$in:students.filter(student=>!isStudentGroup(student.group)).map(student=>student._id)},group:{$in:STUDENT_GROUPS}});
  }
  return <>
    <div className="admin-heading"><div>
      <Link href="/admin/students" className="text-link">← {t('back')}</Link>
      <h1>{t('title')}</h1><p>{t('desc')}</p>
    </div></div>
    <section className="admin-panel"><div className="admin-panel-body" key={current?.id}>
      {classes.length>0&&<nav className="student-groups-classes" aria-label={t('classes')}>{classes.map(group=>
        <Link key={group.id} href={`/admin/students/groups?class=${group.id}`} className="admin-mini-button" aria-current={group.id===current?.id?'page':undefined} data-groups-class={group.id}>
          {group.name}{group.missing>0&&<> <small className="group-missing">{t('classMissing',{count:formatNumber(group.missing,digits)})}</small></>}</Link>)}</nav>}
      {current&&rows.length?<StudentGroupsTable classId={current.id} rows={rows} fromVisitors={fromVisitors} canWrite={!!canWrite} digits={digits}/>:<p className="admin-empty">{t('empty')}</p>}
    </div></section>
    {scope?.scale&&<section className="admin-panel" id="subjects"><div className="admin-panel-head"><h2>{t('planTitle')}</h2></div>
      <div className="admin-panel-body"><SubjectPlanForm plan={plan}/></div></section>}
  </>;
}
