import {runningYearFirst,splitsIntoGroups} from '@/lib/classes/class-catalog';
import {isStudentGroup} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {getTranslations} from 'next-intl/server';
import {BookOpen, CalendarDays, GraduationCap, History, UserRound, Wallet, Clock3} from 'lucide-react';
import {notFound} from 'next/navigation';
import mongoose from 'mongoose';
import {history as progressHistory} from '@/lib/progress/data';
import {ProgressReports} from '@/components/progress/report';
import {Link} from '@/i18n/navigation';
import {getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatDigits,formatNumber} from '@/lib/admin/format';
import {dhakaCalendar} from '@/lib/center/month-status';
import {CenterStudentForm} from '@/components/admin/center-forms';
import {StudentRemoveButton,StudentStatusChip} from '@/components/admin/student-profile-actions';import {StudentAccountDoor} from '@/components/admin/student-credentials';
import {StudentFeeButton,StudentTransferButton} from '@/components/admin/student-money-doors';import {AdminStudentResults} from '@/components/exams/admin-student-results';import SmsDialogHost from '@/components/admin/sms-dialog-host';import {loadCashStudent} from '@/actions/center-daily';import {PaymentHistory} from '@/components/admin/center-payment-history';
import {assignStudentExamShift} from '@/actions/exam-routine';
export const dynamic='force-dynamic';

/** Keep each fact as a real definition pair, not an orphaned dt in a generic div. */
function ProfileFact({label,value,wide=false}:{label:string;value:string;wide?:boolean}){
  return <div className={`student-detail-fact${wide?' student-detail-fact-wide':''}`}>
    <dt>{label}</dt><dd>{value}</dd>
  </div>;
}

export default async function StudentProfile({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<{edit?:string;tab?:string;year?:string;report?:string;examShiftError?:string;examShiftSaved?:string}>}){const ts=await getTranslations('sms');const progress=await getTranslations('progress');const schedule=await getTranslations('examRoutine');const admin=await requireFeaturePage('students'),{locale,id}=await params;if(!mongoose.isValidObjectId(id))notFound();const t=await getTranslations('center'),common=await getTranslations('common'),exams=await getTranslations('exams'),currency=common('currency'),digits=await dashboardDigits(admin.id),language=locale==='bn'?'bn':'en',q=await searchParams;const x=await CenterStudent.findOne({_id:id}).lean<Record<string,any>>();if(!x)notFound();if(x.status==='removed')return <section className="admin-panel" data-student-removed><div className="admin-panel-body"><h1>{(locale==='en'?x.name?.en:x.name?.bn)||x.name?.bn}</h1><p role="status">{t('removedProfile')}</p>{['admin','superadmin'].includes(admin.role)&&<Link className="admin-mini-button" href="/admin/students/removed">{t('openRemovedList')}</Link>}</div></section>;const canManage=!!await getFeaturePermission('students','write');const canPay=!!await getFeaturePermission('payments','read'),canPayWrite=!!await getFeaturePermission('payments','write'),canSms=!!await getFeaturePermission('sms','write');const g=await CenterClassGroup.findById(x.classGroup).select('name level shift shifts academicYear').lean<Record<string,any>>();const today=dhakaCalendar(new Date()),date=`${today.year}-${String(today.month).padStart(2,'0')}-${String(today.day).padStart(2,'0')}`;const name=(locale==='en'?x.name.en:x.name.bn)||x.name.bn;const item={id,revision:x.updatedAt.toISOString(),version:x.revision??0,nameBn:x.name.bn,nameEn:x.name.en||'',email:x.email||'',roll:x.roll||'',school:x.school||'',dob:x.dob||'',guardianName:x.guardianName,guardianPhone:x.guardianPhone,studentPhone:x.studentPhone||'',altPhone:x.altPhone||'',address:x.address||'',admissionDate:x.admissionDate,notes:x.notes||'',examShift:x.examShift||'',groups:{group:x.group||'',subjectsOff:x.subjectsOff||[],subjectsOn:x.subjectsOn||[]}};if(q.edit==='1'&&!canManage)notFound();if(q.edit==='1')return <><div className="admin-heading"><div><h1>{t('edit')}</h1><p>{name}</p></div><Link className="admin-mini-button" href={`/admin/students/${id}`}>{t('back')}</Link></div><section className="admin-panel"><div className="admin-panel-body"><CenterStudentForm item={item} classes={[]} shiftChoices={g?.shifts?.length?g.shifts:[g?.shift||'general']} plan={!g||splitsIntoGroups({id:String(g._id),name:g.name,level:g.level,year:g.academicYear})!==false?await subjectPlan():undefined} year={today.year} month={today.month} today={date} digits={digits}/></div></section></>;
 if(q.tab==='payments'){if(!canPay)notFound();const year=Number(q.year)||g?.academicYear||today.year;const payment=await loadCashStudent(id,year);return <><div className="admin-heading"><div><Link href={`/admin/students/${id}`} className="text-link">← {t('profile')}</Link><h1>{name}</h1></div>{canPayWrite&&<Link href={`/admin/students/${id}/collect`} className="admin-mini-button">{t('cashFees')}</Link>}</div><nav className="profile-tabs" data-student-tabs><Link href={`/admin/students/${id}`} >{t('profileTab')}</Link><Link href={`/admin/students/${id}?tab=payments`} aria-current="page">{t('paymentHistory')}</Link><Link href={`/admin/students/${id}?tab=results`} >{exams('results.tab')}</Link><Link href={`/admin/students/${id}?tab=progress`}>{progress('title')}</Link></nav><form method="get" className="admin-filter"><input type="hidden" name="tab" value="payments"/><label>{t('yearWord')}<input name="year" className="admin-input" defaultValue={year} inputMode="numeric"/></label><button className="admin-mini-button">{t('viewButton')}</button></form><PaymentHistory student={payment} canWrite={canPayWrite}/></>}
 if(q.tab==='progress'){const reports=await progressHistory(id);return <><div className="admin-heading"><div><Link href={`/admin/students/${id}`} className="text-link">← {t('profile')}</Link><h1>{name}</h1><p>{progress('subtitle')}</p></div><div className="admin-heading-actions"><Link href="/admin/students/progress" className="admin-mini-button">{progress('entry')}</Link>{reports.some(report=>!!report.published)&&<Link className="admin-mini-button" href={`/admin/students/${id}/progress/print`}>{progress('meeting')}</Link>}</div></div><nav className="profile-tabs" data-student-tabs><Link href={`/admin/students/${id}`}>{t('profileTab')}</Link>{canPay&&<Link href={`/admin/students/${id}?tab=payments`}>{t('paymentHistory')}</Link>}<Link href={`/admin/students/${id}?tab=results`}>{exams('results.tab')}</Link><Link href={`/admin/students/${id}?tab=progress`} aria-current="page">{progress('title')}</Link></nav><ProgressReports reports={reports} name={name} locale={locale} digits={digits}/></>}
 if(q.tab==='results')return <><div className="admin-heading"><div><Link href={`/admin/students/${id}`} className="text-link">← {t('profile')}</Link><h1>{name}</h1><p>{exams('results.title')}</p></div></div><nav className="profile-tabs" data-student-tabs><Link href={`/admin/students/${id}`} >{t('profileTab')}</Link><Link href={`/admin/students/${id}?tab=payments`} >{t('paymentHistory')}</Link><Link href={`/admin/students/${id}?tab=results`} aria-current="page">{exams('results.tab')}</Link><Link href={`/admin/students/${id}?tab=progress`}>{progress('title')}</Link></nav><AdminStudentResults studentId={id} report={q.report} locale={locale} digits={digits}/></>
 const months=t.raw('monthNames') as string[];const fees=(x.feeHistory as {effectiveFrom:{year:number;month:number};amount:number;reason?:string}[]).slice().sort((a,b)=>b.effectiveFrom.year-a.effectiveFrom.year||b.effectiveFrom.month-a.effectiveFrom.month);
 /* S1 · what the three doors write and what the two histories read. The classes offered are the ones
    the centre runs, in the page's own language; the price on the form is the one this month is billed
    at; the pause the sheet may not offer a resume inside is the open one. */
 /* F-07 · the price each class advertises travels with the class, so the move door and the fee door can
    quote it and an enrolment can start from it rather than from an empty box. */
 const choices=runningYearFirst(await CenterClassGroup.find({active:true}).select('name academicYear shift monthlyFee feeFree')
   .sort({academicYear:-1,order:1,'name.bn':1}).limit(200)
   .lean<{_id:unknown;name:{bn:string;en?:string};academicYear:number;shift?:string;monthlyFee?:number;feeFree?:boolean}[]>())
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
 /* A student nobody has moved yet has one class and one month it started: the timeline says so rather
    than printing an empty panel, because the question "which class was this child in in March?" has an
    answer for every child the centre has ever run. */
 const timeline=steps.length?steps:[{name:g?`${(locale==='en'?g.name.en:g.name.bn)||g.name.bn}`:'',from:{year:x.startMonth.year,month:x.startMonth.month} as {year:number;month:number},reason:''}];
 const monthLabel=(value:{year:number;month:number}):string=>`${months[value.month-1]||''} ${formatNumber(value.year,digits)}`;
 const classLabel=g?`${(locale==='en'?g.name.en:g.name.bn)||g.name.bn}${g.shift?' · '+g.shift:''}`:'—';
 const optionalInfo=[
   [t('school'),x.school||''],[t('roll'),formatDigits(x.roll||'',digits)],
   [t('address'),x.address||''],[t('notes'),x.notes||''],
 ] as [string,string][];
 const visibleInfo=optionalInfo.filter(([,value])=>value.trim());
 const shownShift=(g?.shifts?.length?g.shifts:[g?.shift||'general']) as string[];
 const shiftName=(value:string)=>value==='morning'?schedule('shift.morning'):
   value==='day'?schedule('shift.day'):value==='evening'?schedule('shift.evening'):value;
 return <div className="student-detail" data-student-detail>
   <header className="admin-heading profile-head student-detail-hero">
     <div className="student-detail-identity">
       <span className="student-detail-avatar" aria-hidden="true">{[...name][0]||'•'}</span>
       <div className="student-detail-identity-copy">
         <span className="student-detail-eyebrow">{t('profile')}</span>
         <h1>{name}</h1>
         <div className="student-detail-meta">
           <span className="profile-id-badge">{formatDigits(x.studentId,digits)}</span>
           <span>{classLabel}</span>
           <span data-profile-status>{canManage
             ? <StudentStatusChip kit={kit} status={x.status==='on_hold'?'on_hold':'active'} holdFrom={holdFrom}/>
             : <span className="student-detail-status-readonly">{t(x.status==='on_hold'?'onHold':'active')}</span>}</span>
         </div>
       </div>
     </div>
     <div className="student-detail-actions" data-profile-actions>
       <div className="student-detail-primary-actions">
         {canPayWrite&&<Link href={`/admin/students/${id}/collect`} className="student-detail-primary" data-profile-payment><Wallet size={17} aria-hidden="true"/>{t('cashFees')}</Link>}
         {canManage&&<Link href={`/admin/students/${id}?edit=1`} className="student-detail-secondary" data-profile-edit>{t('edit')}</Link>}
         {canManage&&<Link href={`/admin/students/${id}/id-card`} className="student-detail-secondary" data-profile-id-card>{t('idCard.open')}</Link>}
         {canManage&&<Link href={`/admin/students/${id}/certificate`} className="student-detail-secondary" data-profile-certificate>{t('certificate.open')}</Link>}
       </div>
       {(canSms||canManage||canPayWrite)&&<div className="student-detail-quick-actions">
         {canSms&&<SmsDialogHost request={{source:'student',id}} title={ts('titles.student')} label={ts('labels.sms')} defaultTemplateKey="due_reminder"/>}
         {canManage&&<StudentTransferButton kit={kit} classes={choices} currentClassId={String(x.classGroup||'')}/>}
         {canManage&&canPayWrite&&<StudentFeeButton kit={kit} fee={currentFee} currency={currency}/>}
         {canManage&&<StudentRemoveButton id={id} digits={digits} language={language}/>}
       </div>}
     </div>
   </header>

   <nav className="profile-tabs student-detail-tabs" data-student-tabs aria-label={t('profile')}>
     <Link href={`/admin/students/${id}`} aria-current="page">{t('profileTab')}</Link>
     {canPay&&<Link href={`/admin/students/${id}?tab=payments`}>{t('paymentHistory')}</Link>}
     <Link href={`/admin/students/${id}?tab=results`} data-tab-results>{exams('results.tab')}</Link>
     <Link href={`/admin/students/${id}?tab=progress`}>{progress('title')}</Link>
   </nav>

   <div className="student-detail-layout">
     <div className="student-detail-main">
       <section className="admin-panel profile-panel student-detail-card" data-profile-overview>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><GraduationCap size={20} aria-hidden="true"/></span><div><h2>{t('profileOverviewTitle')}</h2><p>{t('profileOverviewHint')}</p></div></div>
         <div className="admin-panel-body">
           <dl className="student-detail-facts">
             <ProfileFact label={t('id')} value={formatDigits(x.studentId,digits)}/>
             <ProfileFact label={t('class')} value={classLabel}/>{isStudentGroup(x.group)&&<ProfileFact label={exams('groups.label')} value={[exams(`groups.${x.group}`),x.subjectsOff?.length?exams('groups.without',{subjects:x.subjectsOff.join(', ')}):'',x.subjectsOn?.length?exams('groups.also',{subjects:x.subjectsOn.join(', ')}):''].filter(Boolean).join(' · ')}/>}
             <ProfileFact label={t('admissionDate')} value={formatDate(x.admissionDate,digits,language)}/>
             <ProfileFact label={t('start')} value={monthLabel(x.startMonth)}/>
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

       <section className="admin-panel profile-panel student-detail-card" data-class-history>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><History size={19} aria-hidden="true"/></span><div><h2>{t('history.classTitle')}</h2><p>{t('profileClassHint')}</p></div></div>
         <div className="admin-panel-body"><ol className="profile-timeline">
           {timeline.map((step,i)=><li key={i} className="profile-timeline-item" data-class-step={i}>
             <span className="profile-timeline-month">{monthLabel(step.from)}</span>
             <span className="profile-timeline-name">{step.name||'—'}</span>
             {step.reason&&<span className="profile-timeline-reason">{step.reason}</span>}
           </li>)}
         </ol></div>
       </section>
     </div>

     <aside className="student-detail-side" aria-label={t('profileSideTitle')}>
       {canManage&&g&&<section className="admin-panel profile-panel student-detail-card student-detail-shift" data-profile-shift>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><Clock3 size={19} aria-hidden="true"/></span><div><h2>{schedule('assignShift')}</h2></div></div>
         <div className="admin-panel-body">
           <p className="student-detail-current-label">{t('profileShiftCurrent')}</p>
           <p className="student-detail-current-value">{x.examShift?shiftName(x.examShift):schedule('assignRequired')}</p>
           <p className="admin-help">{schedule('assignHelp')}</p>
           {q.examShiftError&&<p role="alert" className="progress-callout progress-error">{schedule('assignError')}</p>}
           {q.examShiftSaved&&<p role="status" className="progress-callout progress-success">{schedule('assignSaved')}</p>}
           <form action={assignStudentExamShift} className="exam-routine-shift-form">
             <input type="hidden" name="student" value={id}/><input type="hidden" name="locale" value={locale}/>
             <label>{schedule('shiftLabel')}
               <select className="admin-input" name="shift" defaultValue={x.examShift||''} required>
                 <option value="">{schedule('assignRequired')}</option>
                 {shownShift.map(value=><option key={value} value={value}>{shiftName(value)}</option>)}
               </select>
             </label>
             <button className="admin-mini-button" type="submit">{schedule('assignSave')}</button>
           </form>
         </div>
       </section>}

       {(admin.role==='admin'||admin.role==='superadmin')&&<StudentAccountDoor id={id} email={x.email||''} hasAccount={Boolean(x.portalAccount)}/>}

       {canPay&&<section className="admin-panel profile-panel student-detail-card student-detail-fees" data-profile-fees>
         <div className="admin-panel-head"><span className="student-detail-card-icon"><Wallet size={19} aria-hidden="true"/></span><div><h2>{t('fee')}</h2><p>{t('profileFeeHint')}</p></div></div>
         <div className="admin-panel-body">
           {effectiveFee&&<div className="student-detail-fee-highlight">
             <span>{t('profileCurrentFee')}</span><strong>{formatNumber(effectiveFee.amount,digits)} <small>{currency}</small></strong>
           </div>}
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
   </div>
 </div>;
}
