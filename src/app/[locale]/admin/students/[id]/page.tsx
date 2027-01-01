import {shownShift,isShiftKey} from '@/lib/classes/class-shared';
import {splitsIntoGroups} from '@/lib/classes/class-catalog';
import {classChoices,type ClassChoice} from '@/lib/classes/class-choices';
import {isStudentGroup} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {getTranslations} from 'next-intl/server';
import {BookOpen, CalendarDays, ChevronLeft, ChevronRight, GraduationCap, History, Pencil, Phone, UserRound, Wallet} from 'lucide-react';
import {notFound} from 'next/navigation';
import mongoose from 'mongoose';
import {history as progressHistory} from '@/lib/progress/data';
import {liveMonths,monthsUpTo} from '@/lib/progress/live';
import {ProgressLive} from '@/components/progress/live';
import {ProgressReports} from '@/components/progress/report';
import {OldYears} from '@/components/admin/classes/old-year';
import {Link} from '@/i18n/navigation';
import {FormBox} from '@/components/admin/form-box';
import {SectionTabTrack} from '@/components/admin/section-tab-track';
import {phoneContactLinks} from '@/lib/center/phone';
import {studentGlance} from '@/lib/center/student-glance';
import {getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatDigits,formatNumber} from '@/lib/admin/format';
import {dhakaCalendar} from '@/lib/center/month-status';
import {CenterStudentForm} from '@/components/admin/center-forms';
import {StudentRemoveButton,StudentStatusChip} from '@/components/admin/students/student-profile-actions';import {StudentAccountDoor} from '@/components/admin/students/student-credentials';
import {StudentFeeButton,StudentTransferButton} from '@/components/admin/money/student-money-doors';import {AdminStudentResults} from '@/components/exams/admin-student-results';import SmsDialogHost from '@/components/admin/sms/sms-dialog-host';import {loadCashStudent} from '@/actions/center-daily';import {PaymentHistory} from '@/components/admin/money/center-payment-history';
export const dynamic='force-dynamic';

/** Keep each fact as a real definition pair, not an orphaned dt in a generic div. */
function ProfileFact({label,value,wide=false}:{label:string;value:string;wide?:boolean}){
  return <div className={`student-detail-fact${wide?' student-detail-fact-wide':''}`}>
    <dt>{label}</dt><dd>{value}</dd>
  </div>;
}

export default async function StudentProfile({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<{edit?:string;tab?:string;year?:string;report?:string;old?:string}>}){const ts=await getTranslations('sms');const progress=await getTranslations('progress');const schedule=await getTranslations('examRoutine');const admin=await requireFeaturePage('students'),{locale,id}=await params;if(!mongoose.isValidObjectId(id))notFound();const t=await getTranslations('center'),common=await getTranslations('common'),exams=await getTranslations('exams'),currency=common('currency'),digits=await dashboardDigits(admin.id),language=locale==='bn'?'bn':'en',q=await searchParams;const x=await CenterStudent.findOne({_id:id}).lean<Record<string,any>>();if(!x)notFound();if(x.status==='removed')return <section className="admin-panel" data-student-removed><div className="admin-panel-body"><h1>{(locale==='en'?x.name?.en:x.name?.bn)||x.name?.bn}</h1><p role="status">{t('removedProfile')}</p>{['admin','superadmin'].includes(admin.role)&&<Link className="admin-mini-button" href="/admin/students/removed">{t('openRemovedList')}</Link>}</div></section>;const canManage=!!await getFeaturePermission('students','write');const canPay=!!await getFeaturePermission('payments','read'),canPayWrite=!!await getFeaturePermission('payments','write'),canSms=!!await getFeaturePermission('sms','write');const g=await CenterClassGroup.findById(x.classGroup).select('name level shift shifts academicYear').lean<Record<string,any>>();const today=dhakaCalendar(new Date()),date=`${today.year}-${String(today.month).padStart(2,'0')}-${String(today.day).padStart(2,'0')}`;const name=(locale==='en'?x.name.en:x.name.bn)||x.name.bn;const item={id,revision:x.updatedAt.toISOString(),version:x.revision??0,nameBn:x.name.bn,nameEn:x.name.en||'',email:x.email||'',roll:x.roll||'',school:x.school||'',dob:x.dob||'',guardianName:x.guardianName,guardianPhone:x.guardianPhone,studentPhone:x.studentPhone||'',altPhone:x.altPhone||'',address:x.address||'',admissionDate:x.admissionDate,notes:x.notes||'',examShift:x.examShift||'',groups:{group:x.group||'',subjectsOff:x.subjectsOff||[],subjectsOn:x.subjectsOn||[]}};if(q.edit==='1'&&!canManage)notFound();
 const tab=q.tab==='payments'||q.tab==='progress'||q.tab==='results'?q.tab:'profile';
 if(tab==='payments'&&!canPay)notFound();
 const months=t.raw('monthNames') as string[];const fees=(x.feeHistory as {effectiveFrom:{year:number;month:number};amount:number;reason?:string}[]).slice().sort((a,b)=>b.effectiveFrom.year-a.effectiveFrom.year||b.effectiveFrom.month-a.effectiveFrom.month);
 /* S1 · what the three doors write and what the two histories read. The classes offered are the ones
    the centre runs, in the page's own language; the price on the form is the one this month is billed
    at; the pause the sheet may not offer a resume inside is the open one. */
 /* F-07 · the price each class advertises travels with the class, so the move door and the fee door can
    quote it and an enrolment can start from it rather than from an empty box. */
 const choices=(await classChoices<ClassChoice&{monthlyFee?:number;feeFree?:boolean}>('monthlyFee feeFree',
   // A student already admitted for next year moves between next year's classes.
   g&&g.academicYear>today.year?{academicYear:g.academicYear}:{},{everyYear:!!g&&g.academicYear>today.year,keep:String(x.classGroup||'')}))
   .map(group=>({id:String(group._id),name:(locale==='en'?group.name.en:group.name.bn)||group.name.bn,year:group.academicYear,shift:group.shift||'',
     monthlyFee:canPay?Number(group.monthlyFee)||0:0,feeFree:canPay&&group.feeFree===true}));
 const kit={id,digits,language:locale==='en'?'en' as const:'bn' as const};
 const todayIndex=today.year*12+today.month;
 const effectiveFee=fees.find(fee=>fee.effectiveFrom.year*12+fee.effectiveFrom.month<=todayIndex);
 const currentFee=effectiveFee?.amount??fees[0]?.amount??null;
 const holds=(x.holds as {start:{year:number;month:number};end?:{year:number;month:number}|null;reason?:string}[]||[])
   .map(hold=>({start:hold.start,end:hold.end||null,reason:hold.reason||''}));
 const openHold=[...holds].reverse().find(hold=>!hold.end);
 const holdFrom=openHold?`${openHold.start.year}-${String(openHold.start.month).padStart(2,'0')}`:'';
 const steps=(x.classHistory as {classGroup:unknown;name?:{bn?:string;en?:string}|null;effectiveFrom:{year:number;month:number};reason?:string}[]||[])
   .map(step=>({
      /* A line an older write left nameless is named from the class the student is in today, which is
         the only name the record can offer for it: the timeline reads instead of printing a blank. */
      name:(locale==='en'?step.name?.en:step.name?.bn)||step.name?.bn
        ||(String(step.classGroup)===String(x.classGroup)&&g?(locale==='en'?g.name.en:g.name.bn)||g.name.bn:''),
      from:step.effectiveFrom,reason:step.reason||''}));
 const monthLabel=(value:{year:number;month:number}):string=>`${months[value.month-1]||''} ${formatNumber(value.year,digits)}`;
 const classLabel=g?`${(locale==='en'?g.name.en:g.name.bn)||g.name.bn}${g.shift?' · '+shownShift(g.shift):''}`:'—';
 const optionalInfo=[
   [t('school'),x.school||''],[t('roll'),formatDigits(x.roll||'',digits)],
   [t('address'),x.address||''],[t('notes'),x.notes||''],
 ] as [string,string][];
 const visibleInfo=optionalInfo.filter(([,value])=>value.trim());
 const shiftName=(value:string)=>isShiftKey(value)?schedule(`shift.${value}`):shownShift(value);
 const home=`/admin/students/${id}`,thisMonth=`${today.year}-${String(today.month).padStart(2,'0')}`;
 const [glance,reports,payment,live]=await Promise.all([studentGlance({id,classId:String(x.classGroup||''),month:thisMonth,locale,withDues:canPay}),
   tab==='progress'?progressHistory(id):[],tab==='payments'?loadCashStudent(id,Number(q.year)||g?.academicYear||today.year):null,
   tab==='progress'?liveMonths([id],monthsUpTo(thisMonth,6),date,true):null]);
 const phone=phoneContactLinks(x.guardianPhone||''),year=Number(q.year)||g?.academicYear||today.year;
 const door=(key:string,href:string,label:string,mark:Record<string,string>={})=><Link href={href} scroll={false} className={`sec-tab${tab===key?' is-active':''}`} aria-current={tab===key?'page':undefined} {...mark}>{label}</Link>;
 return <div className="student-detail" data-student-detail>
   <div className="ch-top"><Link href="/admin/students" className="text-link">← {t('hub.allStudents')}</Link></div>
   <header className="ch-head">
     <span className="ch-badge" aria-hidden="true">{[...name][0]||'•'}</span>
     <div className="ch-title">
       <h1>{name}</h1>
       <div className="student-detail-meta">
         <span className="profile-id-badge">{formatDigits(x.studentId,digits)}</span>
         {g?<Link href={`/admin/classes/${String(g._id)}`} data-profile-class>{classLabel}</Link>:<span>—</span>}
         <span data-profile-status>{canManage
           ? <StudentStatusChip kit={kit} status={x.status==='on_hold'?'on_hold':'active'} holdFrom={holdFrom}/>
           : <span className="student-detail-status-readonly">{t(x.status==='on_hold'?'onHold':'active')}</span>}</span>
       </div>
     </div>
     <div className="ch-actions" data-profile-actions>
       {canPayWrite&&<Link href={`/admin/students/${id}/collect`} className="button button-navy" data-profile-payment><Wallet size={16} aria-hidden="true"/>{t('hub.collectFee')}</Link>}
       {phone&&<a className="admin-mini-button" href={phone.tel}><Phone size={15} aria-hidden="true"/>{t('row.call')}</a>}
       {canSms&&<SmsDialogHost request={{source:'student',id}} title={ts('titles.student')} label={ts('labels.sms')} defaultTemplateKey="due_reminder"/>}
       {canManage&&<Link href={`${home}?edit=1`} scroll={false} className="admin-mini-button" data-profile-edit><Pencil size={15} aria-hidden="true"/>{t('row.edit')}</Link>}
       {canManage&&<details className="admin-more" data-profile-more-menu>
         <summary>{t('glance.more')}</summary>
         <div className="ch-menu">
           <StudentTransferButton kit={kit} classes={choices} currentClassId={String(x.classGroup||'')}/>
           {canPayWrite&&<StudentFeeButton kit={kit} fee={currentFee} currency={currency}/>}
           {canManage&&<Link href={`/admin/students/${id}/id-card`} data-profile-id-card>{t('idCard.open')}</Link>}
           {canManage&&<Link href={`/admin/students/${id}/certificate`} data-profile-certificate>{t('certificate.open')}</Link>}
           <StudentRemoveButton id={id} digits={digits} language={language}/>
         </div>
       </details>}
     </div>
   </header>
   <dl className="ch-facts" data-student-glance>
     {canPay&&<div data-tone={glance.due?'due':undefined}><dt>{t('glance.due')}</dt><dd data-glance-due={glance.due??''}>{glance.due===null?t('hub.duesUnknown'):glance.due?<>{currency}{formatNumber(glance.due,digits)}</>:t('row.duesClear')}</dd></div>}
     {canPay&&<div><dt>{t('fee')}</dt><dd>{currentFee===null?'—':<>{currency}{formatNumber(currentFee,digits)}</>}</dd></div>}
     <div><dt>{t('glance.attendance')}</dt><dd data-glance-roll>{glance.held?t('glance.days',{came:formatNumber(glance.came,digits),held:formatNumber(glance.held,digits)}):<small>{t('glance.noRoll')}</small>}</dd></div>
     <div><dt>{t('glance.exam')}</dt><dd data-glance-exam>{glance.exam
       ?<Link href={`${home}?tab=results`} scroll={false}>{glance.exam.absent?t('glance.absent'):`${formatNumber(Math.round(glance.exam.percentage),digits)}% · ${glance.exam.grade}`}</Link>:<small>{t('glance.noExam')}</small>}</dd></div>
   </dl>

   <nav className="sec-tabs" data-student-tabs aria-label={t('profile')}><SectionTabTrack>
     {door('profile',home,t('profileTab'))}
     {canPay&&door('payments',`${home}?tab=payments`,t('paymentHistory'))}
     {door('results',`${home}?tab=results`,exams('results.tab'),{'data-tab-results':''})}
     {door('progress',`${home}?tab=progress`,progress('title'))}
   </SectionTabTrack></nav>

   {tab==='payments'&&payment&&<>
     <nav className="year-step" data-year-step aria-label={t('yearWord')}><Link className="admin-mini-button" href={`/admin/students/${id}?tab=payments&year=${year-1}`} aria-label={`${t('previousYear')} ${formatNumber(year-1,digits)}`}><ChevronLeft size={16} aria-hidden="true"/>{formatNumber(year-1,digits)}</Link><strong aria-current="true">{t('yearWord')} {formatNumber(year,digits)}</strong><Link className="admin-mini-button" href={`/admin/students/${id}?tab=payments&year=${year+1}`} aria-label={`${t('nextYear')} ${formatNumber(year+1,digits)}`}>{formatNumber(year+1,digits)}<ChevronRight size={16} aria-hidden="true"/></Link></nav>
     <PaymentHistory student={payment} canWrite={canPayWrite} digits={digits} language={language}/>
   </>}
   {tab==='results'&&<AdminStudentResults studentId={id} report={q.report} locale={locale} digits={digits}/>}
   {tab==='progress'&&<>
     <div className="admin-heading"><p>{progress('subtitle')}</p><div className="admin-heading-actions"><Link href={`/admin/students/progress?class=${x.classGroup||''}&month=${thisMonth}&student=${id}#student-${id}`} className="admin-mini-button" data-student-evaluate>{progress('entry')}</Link>{reports.some(report=>!!report.published)&&<Link className="admin-mini-button" href={`/admin/students/${id}/progress/print`}>{progress('meeting')}</Link>}</div></div>
     <ProgressLive months={live?.get(id)||[]} locale={locale} digits={digits} staff/>
     <ProgressReports reports={reports} name={name} locale={locale} digits={digits}/>
     <OldYears student={id} chosen={Number(q.old)} digits={digits} language={language}/>
   </>}
   {q.edit==='1'&&<FormBox size="lg" title={t('edit')} help={name} closeHref={home}>
     <CenterStudentForm item={item} classes={[]} shiftChoices={g?.shifts?.length?g.shifts:[g?.shift||'general']} plan={!g||splitsIntoGroups({id:String(g._id),name:g.name,level:g.level,year:g.academicYear})!==false?await subjectPlan():undefined} year={today.year} month={today.month} today={date} digits={digits}/>
   </FormBox>}

   {tab==='profile'&&<div className="student-detail-layout">
     <div className="student-detail-main">
       <section className="admin-panel profile-panel student-detail-card" data-profile-overview>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><GraduationCap size={20} aria-hidden="true"/></span><div><h2>{t('profileOverviewTitle')}</h2><p>{t('profileOverviewHint')}</p></div></div>
         <div className="admin-panel-body">
           <dl className="student-detail-facts">
             {isStudentGroup(x.group)&&<ProfileFact label={exams('groups.label')} value={[exams(`groups.${x.group}`),x.subjectsOff?.length?exams('groups.without',{subjects:x.subjectsOff.join(', ')}):'',x.subjectsOn?.length?exams('groups.also',{subjects:x.subjectsOn.join(', ')}):''].filter(Boolean).join(' · ')}/>}
             <ProfileFact label={t('admissionDate')} value={formatDate(x.admissionDate,digits,language)}/>
             <ProfileFact label={t('start')} value={monthLabel(x.startMonth)}/>
             {(x.examShift||(g?.shifts?.length||0)>1)&&<ProfileFact label={schedule('assignShift')} value={x.examShift?shiftName(x.examShift):schedule('assignRequired')}/>}
           </dl>
         </div>
       </section>

       <section className="admin-panel profile-panel student-detail-card" data-profile-contact>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><UserRound size={19} aria-hidden="true"/></span><div><h2>{t('profileContactTitle')}</h2><p>{t('profileContactHint')}</p></div></div>
         <div className="admin-panel-body">
           <dl className="student-detail-facts">
             <ProfileFact label={t('guardian')} value={x.guardianName||'—'}/>
             <ProfileFact label={t('guardianPhone')} value={formatDigits(x.guardianPhone,digits)||'—'}/>
             {x.studentPhone&&<ProfileFact label={t('studentPhone')} value={formatDigits(x.studentPhone,digits)}/>}
             {x.altPhone&&<ProfileFact label={t('altPhone')} value={formatDigits(x.altPhone,digits)}/>}
             {x.email&&<ProfileFact label={t('account.emailLabel')} value={x.email} wide/>}
           </dl>
         </div>
       </section>

       {visibleInfo.length>0&&<section className="admin-panel profile-panel student-detail-card" data-profile-more>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><BookOpen size={19} aria-hidden="true"/></span><div><h2>{t('profileOtherTitle')}</h2><p>{t('profileOtherHint')}</p></div></div>
         <div className="admin-panel-body"><dl className="student-detail-facts">
           {visibleInfo.map(([label,value])=><ProfileFact key={label} label={label} value={value} wide={label===t('notes')||label===t('address')}/>)}
         </dl></div>
       </section>}

       {/* One class since the first day says nothing the heading does not: the timeline starts with a move. */}
       {steps.length>1&&<section className="admin-panel profile-panel student-detail-card" data-class-history>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><History size={19} aria-hidden="true"/></span><div><h2>{t('history.classTitle')}</h2><p>{t('profileClassHint')}</p></div></div>
         <div className="admin-panel-body"><ol className="profile-timeline">
           {steps.map((step,i)=><li key={i} className="profile-timeline-item" data-class-step={i}>
             <span className="profile-timeline-month">{monthLabel(step.from)}</span>
             <span className="profile-timeline-name">{step.name||'—'}</span>
             {step.reason&&<span className="profile-timeline-reason">{step.reason}</span>}
           </li>)}
         </ol></div>
       </section>}
     </div>

     <aside className="student-detail-side" aria-label={t('profileSideTitle')}>
       {(admin.role==='admin'||admin.role==='superadmin')&&<StudentAccountDoor id={id} email={x.email||''} hasAccount={Boolean(x.portalAccount)}/>}

       {canPay&&<section className="admin-panel profile-panel student-detail-card student-detail-fees" data-profile-fees>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><Wallet size={19} aria-hidden="true"/></span><div><h2>{t('fee')}</h2><p>{t('profileFeeHint')}</p></div></div>
         <div className="admin-panel-body">
           {fees.length===0?<div className="profile-empty">{t('summary.none')}</div>
             :<ul className="profile-fee-list">{fees.map((f,i)=><li key={i} className="profile-fee-item">
               <span className="profile-fee-month">{monthLabel(f.effectiveFrom)}</span>
               <span className="profile-fee-amount">{formatNumber(f.amount,digits)} {currency}</span>
               {f.reason&&<span className="profile-fee-reason">{f.reason}</span>}
             </li>)}</ul>}
         </div>
       </section>}

       {!!holds.length&&<section className="admin-panel profile-panel student-detail-card" data-student-holds>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><CalendarDays size={19} aria-hidden="true"/></span><div><h2>{t('history.holdTitle')}</h2></div></div>
         <div className="admin-panel-body">
           <ul className="profile-timeline">{holds.map((hold,i)=><li key={i} className="profile-timeline-item" data-hold-step={i}>
             <span className="profile-timeline-month">{monthLabel(hold.start)}</span>
             <span className="profile-timeline-range">{hold.end?monthLabel(hold.end):t('history.open')}</span>
             {hold.reason&&<span className="profile-timeline-reason">{hold.reason}</span>}
           </li>)}</ul>
           <p className="admin-help">{t('history.holdHelp')}</p>
         </div>
       </section>}
     </aside>
   </div>}
 </div>;
}
