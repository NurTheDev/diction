import mongoose from 'mongoose';
import {getTranslations} from 'next-intl/server';
import {CalendarCheck2,DoorOpen,GraduationCap,MessageCircle,Plus} from 'lucide-react';
import {Link} from '@/i18n/navigation';
import {getArchiver,getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {listHref} from '@/lib/admin/form-box-href';
import {pageNumber} from '@/lib/admin/helpers';
import {CenterAttendance} from '@/models/CenterAttendance';
import {FormBox} from '@/components/admin/form-box';
import {SectionTabTrack} from '@/components/admin/section-tab-track';
import {ClassEditButton} from '@/components/admin/class-management';
import {ClassExams,ClassOwing,ClassWeek} from '@/components/admin/class-sections';
import {RollPage} from '@/components/attendance/roll-page';
import {NoticeLibrary} from '@/components/portal-notices/notice-library';
import {MaterialLibrary} from '@/components/materials/material-library';
import {classBoard} from '@/lib/classes/class-view';
import {classChoices} from '@/lib/classes/class-choices';
import {shiftText} from '@/lib/classes/class-list';
import {shiftLabelsOf} from '@/lib/classes/class-shared';
import {shiftsRun} from '@/lib/classes/class-shifts';
import {getExamScope} from '@/lib/exams/exam-actor';
import {progressScope} from '@/lib/progress/data';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterStudentForm,type ClassChoice} from '@/components/admin/center-forms';
import {CenterStudentList} from '@/components/admin/center-student-list';
import {ClassShiftPanel} from '@/components/admin/class-shift-panel';
import {ClassFeeChange} from '@/components/admin/class-fee-change';
import {ClassWhatsapp} from '@/components/admin/class-whatsapp';
import {classWhatsappNumbers} from '@/lib/classes/class-whatsapp';
import {contactPrefix} from '@/lib/classes/whatsapp-rules';
import {searchCenterStudents} from '@/actions/center-students';
import {smsDialogData} from '@/lib/center/sms-dialog-data';
import {dashboardDigits} from '@/lib/admin/digits';
import {dhakaCalendar} from '@/lib/center/month-status';
import {liveClassDues,type DueRow} from '@/lib/center/dues-query';
import {feeInMonth} from '@/lib/center/student-changes';
import {formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import {classBadge,placeOf,splitsIntoGroups} from '@/lib/classes/class-catalog';
import {subjectPlan} from '@/lib/exams/subject-plan';
export const dynamic='force-dynamic';
type Group={_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};level?:string;academicYear:number;shift?:string;shifts?:string[];
  active:boolean;monthlyFee?:number;feeFree?:boolean;whatsappLink?:string;updatedAt:Date};
type RollRow={feeHistory:{amount:number;effectiveFrom:{year:number;month:number}}[]};

const TABS=['students','attendance','routine','exams','notices','files','fees'] as const;
type Tab=typeof TABS[number];

/**
 * One class, one page. "How is Class Nine going?" is answered here: who is on it, who came today, what a
 * month costs and who owes, then a tab for each thing the class has: students, attendance, routine, exams,
 * notices, PDFs and fees. The tiles beside the title move to another class and stay on the same tab.
 *
 * Every tab is the component its own screen uses, scoped to this class, so a fix to one fixes both. The
 * numbers are read live: the fee comes from the class when it has one and from the roll when it does not,
 * and the dues come from the same engine the dues screen reads.
 */
export default async function ClassHub({params,searchParams}:{params:Promise<{locale:string;id:string}>;
  searchParams:Promise<{tab?:string;new?:string;whatsapp?:string;page?:string;day?:string;shift?:string}>}){
  const query=await searchParams;
  const admin=await requireFeaturePage('classes'),{locale,id}=await params,bn=locale==='bn',digits=await dashboardDigits(admin.id);
  await requireFeaturePage('students');
  await requireFeaturePage('payments'); // This hub includes per-student dues and fee histories.
  const canPayWrite=!!await getFeaturePermission('payments','write');
  const canChangeClassFee=canPayWrite&&!!await getFeaturePermission('students','write')&&!!await getFeaturePermission('classes','write');
  const examScope=await getFeaturePermission('centerExams','read')?await getExamScope():null,canExams=!!examScope;
  const t=await getTranslations('center');
  const tx=await getTranslations('dataExports');
  const te=await getTranslations('exams');
  const tc=await getTranslations('classAdmin');
  const tw=await getTranslations('classWhatsapp');
  /* F-15 · an address that names no class is a wrong turn, not a dead end. A hard 404 tells an operator
     who followed a stale link — or typed an id from a printed list — that the centre has nothing, when
     what it has is every other class. So the page falls back to the roll it can always read, says which
     class it could not find, and leaves the list unscoped: all classes, one sentence of explanation. */
  const group=mongoose.isValidObjectId(id)?await CenterClassGroup.findById(id).lean<Group|null>():null;
  if(!group){
    const canManage=admin.role==='admin'||admin.role==='superadmin';
    const [list,sms]=await Promise.all([
      searchCenterStudents({q:'',classId:'',status:'',page:1}),smsDialogData(),
    ]);
    return <>
      <div className="admin-heading">
        <div>
          <Link href="/admin/classes" className="text-link">← {t('hub.crumb')}</Link>
          <h1 data-class-unknown>{t('hub.unknownClass')}</h1>
          <p className="admin-help" data-class-unknown-note>{t('hub.unknownNote')}</p>
        </div>
      </div>
      <CenterStudentList initial={list} classes={[]} digits={digits} sms={sms}
        canManage={canManage} maySendSms={canManage}/>
    </>;
  }
  const {year,month,day}=dhakaCalendar(new Date());
  const today=`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  const canManage=admin.role==='admin'||admin.role==='superadmin';
  const canEdit=!!await getFeaturePermission('classes','write');
  const [archiver,routineRead,routineWrite,rollScope]=await Promise.all([getArchiver(),getFeaturePermission('schedule','read'),
    getFeaturePermission('schedule','write'),progressScope()]);
  const canRoll=!!archiver&&!!rollScope&&rollScope.role!=='teacher';
  const open:Record<Tab,boolean>={students:true,attendance:canRoll&&group.active,routine:!!routineRead,exams:canExams,notices:canManage,files:canManage,fees:true};
  const tabs=TABS.filter(key=>open[key]),tab:Tab=tabs.find(key=>key===query.tab)||'students';
  const home=`/admin/classes/${id}`,here=(key:Tab)=>key==='students'?home:`${home}?tab=${key}`;
  const adding=query.new==='1'&&group.active;
  const [active,onHold,roll,board,others,rollToday,pupils]=await Promise.all([
    CenterStudent.countDocuments({classGroup:id,status:'active'}),
    CenterStudent.countDocuments({classGroup:id,status:'on_hold'}),
    CenterStudent.find({classGroup:id,status:'active'}).select('feeHistory').limit(500).lean<RollRow[]>(),
    classBoard(locale).catch(()=>null),
    classChoices('',{},{keep:id}),
    CenterAttendance.findOne({classGroup:id,day:today}).select('marks.status').lean<{marks:{status:string}[]}|null>(),
    tab==='students'&&group.active?CenterStudent.find({classGroup:id,status:{$in:['active','on_hold']}}).select('name roll examShift').sort({'name.bn':1,_id:1}).limit(500)
      .lean<{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};roll?:string;examShift?:string}[]>():[],
  ]);
  const runs=shiftsRun(group),shift=runs.length>1&&runs.includes(query.shift||'')?query.shift!:'';
  const card=board?.cards.find(item=>item.id===id);
  const came=rollToday?.marks.filter(mark=>mark.status!=='absent').length??0;
  /* What a month of this class costs: the class's own amount when the owner has set one, otherwise the
     amount most of the roll is already on — the number a phone call about this class would quote. */
  const counted=new Map<number,number>();
  for(const student of roll){
    /* S1 · the price the roll is on TODAY: a line written for a month nobody has reached is a price
       this class will run at, not one it runs at, and quoting it would quote a number no receipt has
       been checked against yet. */
    const amount=feeInMonth(student.feeHistory,{year,month});
    if(amount>0)counted.set(amount,(counted.get(amount)||0)+1);
  }
  /* A class the centre runs for free quotes no price of its own and borrows none from its roll: zero is
     the answer, not a gap to fill in (F-16). */
  let fee=Number(group.monthlyFee)||0,best=0;
  if(!fee&&!group.feeFree)for(const [amount,count] of counted)if(count>best){fee=amount;best=count}
  let owed=0,owing:DueRow[]=[],duesFailed=false;
  try{const live=await liveClassDues(id);owed=live.total;owing=live.rows}catch{duesFailed=true}
  const name=(bn?group.name.bn:group.name.en)||group.name.bn;
  /* F-07 · the enrolment form standing in this class opens with this class's own price in the fee box,
     so the operator confirms a number rather than remembering one. A class the centre runs for free
     starts its students at zero; a class nobody has priced leaves the box to the operator. */
  const splits=splitsIntoGroups({id:String(group._id),name:group.name,level:group.level,year:group.academicYear})!==false;
  const place=placeOf({id:String(group._id),name:group.name,level:group.level,year:group.academicYear});
  const examOver=(place==='ssc'||place==='hsc')&&(group.academicYear<year||(group.academicYear===year&&month>=9));
  const choice={id:String(group._id),name,year:group.academicYear,shift:group.shift||'',
    monthlyFee:Number(group.monthlyFee)||0,feeFree:group.feeFree===true,splits};
  const shifts=shiftText(group,shiftLabelsOf(key=>tc(key)));
  return <>
    <div className="ch-top">
      <Link href="/admin/classes" className="text-link">← {t('hub.crumb')}</Link>
      <nav className="ch-switch" aria-label={t('hub.switch')} data-class-switch><SectionTabTrack>
        {others.map(other=>{const key=String(other._id),on=key===id;return <Link key={key} href={`/admin/classes/${key}${tab==='students'?'':`?tab=${tab}`}`}
          className="ch-switch-item" aria-current={on?'page':undefined} title={(bn?other.name.bn:other.name.en)||other.name.bn}
          aria-label={(bn?other.name.bn:other.name.en)||other.name.bn}>
          {formatDigits(classBadge({id:key,name:other.name,level:other.level,year:other.academicYear}),digits)}</Link>})}
      </SectionTabTrack></nav>
    </div>
    <header className="ch-head" data-class-hub={id}>
      <span className="ch-badge" aria-hidden="true">{formatDigits(classBadge({id,name:group.name,level:group.level,year:group.academicYear}),digits)}</span>
      <div className="ch-title">
        <h1 data-class-name>{name}</h1>
        <p data-class-meta>{shifts||t('hub.noShift')} · {formatNumber(group.academicYear,digits)} · {group.active?t('hub.active'):t('hub.archived')}</p>
        <p className="ch-people">
          <span data-class-teachers><GraduationCap size={15} aria-hidden="true"/>{card?.teachers.length?card.teachers.join(', '):tc('teacherNone')}</span>
          {card?.room&&<span><DoorOpen size={15} aria-hidden="true"/>{card.room}</span>}
        </p>
      </div>
      <div className="ch-actions">
        {group.active&&canManage&&<Link href={`${home}?new=1`} className="button button-navy" data-class-enroll><Plus size={16} aria-hidden="true"/>{t('hub.newStudent')}</Link>}
        {canPayWrite&&<Link href="/admin/students/collect" className="admin-mini-button" data-class-collect>{t('hub.collectFee')}</Link>}
        {group.active&&<Link href={`${home}?whatsapp=1`} scroll={false} className="admin-mini-button" data-class-whatsapp-open><MessageCircle size={16} aria-hidden="true"/>{tw('open')}</Link>}
        {canEdit&&card&&board&&<ClassEditButton card={card} batchOptions={board.batchOptions} teacherOptions={board.teacherOptions} year={year} digits={digits}/>}
        <details className="admin-more admin-page-more" data-class-more>
          <summary>{t('hub.more')}</summary>
          <div className="admin-more-body">
            <Link href={`/admin/students/dues?class=${id}`}>{t('hub.dueList')}</Link>
            {canExams&&<Link href={`/admin/center-exams/marksheet?class=${id}`}>{t('hub.marksheet')}</Link>}
            {splits&&<Link href={`/admin/students/groups?class=${id}`}>{te('groups.title')}</Link>}
            {canManage&&<a href={`/${locale}/admin/exports/students?class=${id}`} data-class-export="">{tx('download')}</a>}
            <Link href="/admin/students">{t('hub.allStudents')}</Link>
          </div>
        </details>
      </div>
    </header>

    <dl className="ch-facts" data-class-kpis>
      <div><dt>{t('hub.enrolled')}</dt><dd data-class-enrolled>{formatNumber(active,digits)}</dd>
        {onHold>0&&<small>{t('hub.onHold')}: <span data-class-held>{formatNumber(onHold,digits)}</span></small>}</div>
      {open.attendance&&<div><dt>{t('hub.cameToday')}</dt><dd data-class-today={rollToday?'taken':'none'}>
        {rollToday?<>{formatNumber(came,digits)}<small> / {formatNumber(rollToday.marks.length,digits)}</small></>
          :<Link href={here('attendance')}><CalendarCheck2 size={17} aria-hidden="true"/>{t('hub.takeRoll')}</Link>}</dd></div>}
      <div><dt>{t('hub.monthlyFee')}</dt><dd data-class-fee={fee>0?'set':group.feeFree?'free':'unset'}>
        {fee>0?formatNumber(fee,digits):group.feeFree?t('hub.feeFree'):t('hub.feeUnknown')}</dd></div>
      <div><dt>{t('hub.owing')}</dt><dd data-class-owing>{duesFailed?t('hub.duesUnknown'):formatNumber(owing.length,digits)}</dd></div>
      <div data-tone={owed>0?'due':undefined}><dt>{t('hub.totalDue')}</dt><dd data-class-due>{duesFailed?t('hub.duesUnknown'):formatNumber(owed,digits)}</dd></div>
    </dl>
    {duesFailed&&<p className="admin-help" data-class-dues-note>{t('hub.duesNote')}</p>}

    {group.active&&examOver&&active+onHold>0&&<p className="notice-box" data-class-finished>{t('hub.examOver',{name})}</p>}

    {/* F-06 · a closed class is a record, not a door. The enrolment form is what put students on a class
        nobody is running — and a student enrolled onto it lands on a roll no operator opens, owing fees
        on a class the centre has stopped counting. So an archived class says what it is, what is still
        readable here, and the two ways out: open the class again from the list, or read the history the
        class already has. */}
    {!group.active&&<section className="admin-panel" data-class-archived>
          <div className="admin-panel-head"><h2 data-class-archived-title>{t('hub.archivedBanner')}</h2></div>
          <div className="admin-panel-body">
            <p className="admin-help" data-class-archived-note>{t('hub.archivedNote')}</p>
            <div className="center-student-actions">
              <Link className="admin-mini-button" href="/admin/classes" data-class-archived-open>
                {t('hub.archivedEdit')}</Link>
              <Link className="admin-mini-button" href={`/admin/students/dues?class=${String(group._id)}`}
                data-class-archived-records>{t('hub.archivedRecords')}</Link>
            </div>
          </div>
        </section>}

    <nav className="sec-tabs" aria-label={t('hub.tabsLabel',{name})} data-class-tabs><SectionTabTrack>
      {tabs.map(key=><Link key={key} href={here(key)} scroll={false} className={`sec-tab${key===tab?' is-active':''}`}
        aria-current={key===tab?'page':undefined} data-class-tab={key}>{t(`hub.tabs.${key}`)}</Link>)}
    </SectionTabTrack></nav>

    {tab==='students'&&group.active&&<ClassShiftPanel classId={id} runs={runs} chosen={shift} home={home} digits={digits} canEdit={canEdit}
      canMove={canEdit&&!!await getFeaturePermission('students','write')}
      pupils={pupils.map(row=>({id:String(row._id),name:(!bn&&row.name.en)||row.name.bn,roll:row.roll||'',shift:row.examShift||''}))}/>}
    {tab==='students'&&<ClassRoll key={shift} id={id} shift={shift} choice={choice} digits={digits} canManage={canManage}/>}
    {tab==='attendance'&&rollScope&&<RollPage scope={rollScope} section="admin" locale={locale} canCall query={{class:id,day:query.day}} home={here('attendance')}/>}
    {tab==='routine'&&<ClassWeek classId={id} language={bn?'bn':'en'} digits={digits} canWrite={!!routineWrite}/>}
    {tab==='exams'&&examScope&&<ClassExams classId={id} scope={examScope} page={pageNumber(query.page)} language={bn?'bn':'en'} digits={digits}/>}
    {tab==='notices'&&<NoticeLibrary user={{id:admin.id,role:admin.role as 'admin'}} locale={locale} page={pageNumber(query.page)} adding={adding} classId={id} closed={!group.active}/>}
    {tab==='files'&&<MaterialLibrary user={{id:admin.id,role:admin.role as 'admin'}} locale={locale} page={pageNumber(query.page)} adding={adding} classId={id} closed={!group.active}/>}
    {tab==='fees'&&<>
      {group.active&&canChangeClassFee&&<ClassFeeChange classId={id}
        currentMonth={`${year}-${String(month).padStart(2,'0')}`} digits={digits}/>}
      {!duesFailed&&<ClassOwing rows={owing} classId={id} language={bn?'bn':'en'} digits={digits} canPay={canPayWrite}/>}
    </>}

    {tab==='students'&&adding&&canManage&&<FormBox size="lg" closeOnSave={false} title={t('hub.addStudent')} help={t('hub.addStudentHelp',{name})} closeHref={listHref(home,{})}>
      <CenterStudentForm classes={[choice]} presetClassId={id} year={year} month={month} today={today} digits={digits} plan={await subjectPlan()}/>
    </FormBox>}
    {group.active&&query.whatsapp==='1'&&<FormBox size="lg" closeOnSave={false} title={tw('title',{className:name})} help={tw('help')} closeHref={home}>
      <ClassWhatsapp classId={id} className={name} groupName={tw('defaultName',{className:name,year:formatNumber(group.academicYear,digits)})}
        prefix={contactPrefix(classBadge({id,name:group.name,level:group.level,year:group.academicYear}),group.academicYear)}
        numbers={await classWhatsappNumbers(id,locale)} link={group.whatsappLink||''} digits={digits} canLink={canEdit} canMark={!!await getFeaturePermission('students','write')}/>
    </FormBox>}
  </>;
}

/** The Students screen's own list, scoped to this class: the same row, the same edit, hold, payment and remove. */
async function ClassRoll({id,shift,choice,digits,canManage}:{id:string;shift:string;choice:ClassChoice;digits:Digits;canManage:boolean}){
  const [sms,list]=await Promise.all([smsDialogData(),searchCenterStudents({q:'',classId:id,status:'',page:1,shift})]);
  return <CenterStudentList initial={list} classes={[choice]} digits={digits} sms={sms}
    canManage={canManage} maySendSms={canManage} lockClassId={id} lockShift={shift}/>;
}
