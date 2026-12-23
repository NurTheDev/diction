import { formatNumber } from "@/lib/admin/format";
import { searchCenterStudents } from "@/actions/center-students";
import { EnrollmentForm } from "@/components/admin/academic-forms";
import {
  CenterClassForm,
  CenterStudentForm,
} from "@/components/admin/center-forms";
import { CenterStudentList } from "@/components/admin/center-student-list";
import { StudentCountStrip } from "@/components/admin/student-count-strip";
import { readStudentCounts } from "@/lib/center/student-counts";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
import { Link } from "@/i18n/navigation";
import {
  activeBatchOptions,
  enrollmentAccountOptions,
} from "@/lib/academic/setup-options";
import { dashboardDigits } from "@/lib/admin/digits";
import { getFeaturePermission, requireFeaturePage } from "@/lib/admin/guard";
import { getExamScope } from "@/lib/exams/exam-actor";
import { dhakaCalendar } from "@/lib/center/month-status";
import { smsDialogData } from "@/lib/center/sms-dialog-data";
import { CenterClassGroup } from "@/models/CenterRecords";
import { getTranslations } from "next-intl/server";
import { FileDown } from "lucide-react";
import mongoose from 'mongoose';
import {notFound} from 'next/navigation';
import {Lead} from '@/models/Lead';
import {LeadTrial} from '@/models/LeadTrial';
import {Batch} from '@/models/Academic';
import {isOpenTrial} from '@/lib/leads/trial-program-rules';
import {matchClasses,runningYearFirst,splitsIntoGroups} from '@/lib/classes/class-catalog';
import {mayAdmit} from '@/lib/leads/may-admit';
import type {LeadPrefill} from '@/components/admin/center-forms';
import {isStudentGroup} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import { Admission } from "@/models/Intake";
import { normalizePhone } from "@/lib/center/phone";
import { admissionClassSuggestions } from "@/lib/center/admission-class-suggestions";
export const dynamic = "force-dynamic";
type Group = {
  _id: unknown;
  name: { bn: string; en: string };
  academicYear: number;
  shift: string;
  shifts?: string[];
  monthlyFee?: number;
  feeFree?: boolean;
  level?: string;
};
export default async function Students({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    new?: string;
    enroll?: string;
    lead?: string;
    admission?: string;
    name?: string;
    q?: string;
    class?: string;
    status?: string;
    includeRemoved?: string;
    page?: string;
  }>;
}) {
  const admin = await requireFeaturePage('students'),
    { locale } = await params,
    digits = await dashboardDigits(admin.id),
    query = await searchParams,
    t = await getTranslations("center"),
    tx = await getTranslations("dataExports"),
    te = await getTranslations("exams"),
    ta = await getTranslations("academic"),
    progress = await getTranslations("progress"),
    classText = await getTranslations("classAdmin");
  const { year, month, day } = dhakaCalendar(new Date());
  const today = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const tMore =
    await getTranslations(
      "nav",
    ); /* F-07 · a class's own price travels with the class, so picking one on an enrolment fills the fee the
   centre already advertises instead of leaving the operator to remember it. */
  const canPay=!!await getFeaturePermission('payments','read');
  const groups = runningYearFirst(await CenterClassGroup.find({ active: true })
    .select("name academicYear shift shifts monthlyFee feeFree level")
    .sort({ academicYear: -1, order: 1, "name.bn": 1 })
    .limit(200)
    .lean<Group[]>());
  const choices = groups.map((g) => ({
    id: String(g._id),
    name: (locale === "en" ? g.name.en : g.name.bn) || g.name.bn,
    year: g.academicYear,
    shift: g.shift || "",
    shifts: g.shifts?.length ? g.shifts : [g.shift || "general"],
    monthlyFee: canPay ? Number(g.monthlyFee) || 0 : 0,
    feeFree: g.feeFree === true,
    splits: splitsIntoGroups({ id: String(g._id), name: g.name, level: g.level, year: g.academicYear }) !== false,
  }));
  const canManage=!!await getFeaturePermission('students','write');
  const canClass=!!await getFeaturePermission('classes','read');
  const canSms=!!await getFeaturePermission('sms','write');
  const examScope=canPay?await getExamScope():null;
  const canExamOnly=!!examScope?.publish&&!!await getFeaturePermission('payments','write');
  if (query.enroll === "1" && ['admin','superadmin'].includes(admin.role)) {
    const [batchOptions, accounts] = await Promise.all([
      activeBatchOptions(locale, ta("class")),
      enrollmentAccountOptions(),
    ]);
    return (
      <>
        <AdminSectionTabs
          section="academics"
          role={admin.role}
          pathname="/admin/students"
        />
        <div className="admin-heading">
          <div>
            <span className="section-tag">✦ &nbsp; {ta("academic")}</span>
            <h1>{ta("linkStudent")}</h1>
            <p>{t("enrollHelp")}</p>
          </div>
          <Link href="/admin/students" className="admin-mini-button">
            {t("back")}
          </Link>
        </div>
        <section className="admin-panel" data-create-panel="enrollment">
          <div className="admin-panel-head">
            <h2>{ta("linkStudent")}</h2>
          </div>
          <div className="admin-panel-body">
            <EnrollmentForm
              students={accounts.students}
              parents={accounts.parents}
              batches={batchOptions}
            />
          </div>
        </section>
      </>
    );
  }
  let sourceLead:LeadPrefill|undefined;
  const may=query.new==='1'&&query.lead?await mayAdmit(admin.role):null;
  if(query.lead&&(may?.trial||may?.direct)){
    if(!mongoose.isValidObjectId(query.lead))notFound();
    const [lead,trial,batches]=await Promise.all([
      Lead.findById(query.lead).select('student studentName guardianName phones school shift group classLabel classGroup admission trialBooking trialProgram')
        .lean<{student:unknown;studentName:string;guardianName:string;phones?:{normalized:string}[];school:string;shift?:string;group?:string;classLabel?:string;classGroup?:number|null;admission:unknown;trialBooking:unknown;trialProgram:unknown}|null>(),
      LeadTrial.findOne({lead:query.lead}).select('status classGroup batch').lean<{_id:unknown;status:string;classGroup:unknown;batch:unknown}|null>(),
      Batch.find({active:true,classGroup:{$in:groups.map(g=>g._id)}}).select('titleBn titleEn classGroup').lean<{_id:unknown;titleBn:string;titleEn:string;classGroup:unknown}[]>(),
    ]);
    const phone=lead?.phones?.find(row=>row.normalized)?.normalized;
    /* After the save this page is read again while the form still shows the one-time login, so an admitted
       visitor keeps the form (locked) instead of turning into a 404 under it. */
    if(!lead||!phone||!lead.student&&(trial?!may.trial||!isOpenTrial(trial.status)||String(lead.trialProgram)!==String(trial._id)
      :!may.direct||!!(lead.admission||lead.trialBooking||lead.trialProgram)))notFound();
    const fits=matchClasses(lead.classLabel||String(lead.classGroup||''),groups.map(g=>({id:String(g._id),name:g.name,level:g.level,year:g.academicYear})));
    sourceLead={id:query.lead,trial:!!trial,student:lead.student?String(lead.student):'',name:lead.studentName,guardianName:lead.guardianName||'',guardianPhone:phone,school:lead.school||'',shift:lead.shift||'',group:isStudentGroup(lead.group)?lead.group:'',
      classGroup:trial?String(trial.classGroup):fits.length===1?fits[0].id:'',
      // The batch the save will use: the trial's own, else the only one its class runs.
      batches:Object.fromEntries(groups.flatMap(g=>{
        const running=batches.filter(b=>String(b.classGroup)===String(g._id));
        const batch=running.find(b=>String(b._id)===String(trial?.batch))||(running.length===1?running[0]:null);
        return batch?[[String(g._id),(locale==='en'?batch.titleEn:batch.titleBn)||batch.titleBn]]:[];
      }))};
  }
  let sourceAdmission:{id:string;name:string;guardianName:string;guardianPhone:string;school:string;dob?:string;grade:string;suggestedClassIds:string[];status:string}|undefined;
  if(query.new==='1'&&!sourceLead&&query.admission&&['admin','superadmin'].includes(admin.role)){
    if(!mongoose.isValidObjectId(query.admission))notFound();
    // After the atomic save the source is enrolled; the server action may revalidate this page.
    // Keep the same form mounted for its one-time credentials and new ID-card door.
    const form=await Admission.findOne({_id:query.admission,status:{$in:['pending','contacted','approved','enrolled']}}).select('studentName guardianName phone school dob grade status').lean<{studentName:string;guardianName:string;phone:string;school?:string;dob?:string;grade:string;status:string}|null>();
    if(!form)notFound();
    sourceAdmission={id:query.admission,name:form.studentName,guardianName:form.guardianName||'',guardianPhone:normalizePhone(form.phone)||form.phone,school:form.school||'',dob:form.dob||'',grade:form.grade,status:form.status,
      suggestedClassIds:admissionClassSuggestions(form.grade,groups.map(g=>({id:String(g._id),level:g.level,name:g.name,year:g.academicYear})))};
  }
  if (query.new === "1" && (['admin','superadmin'].includes(admin.role) || sourceLead))
    return (
      <>
        <AdminSectionTabs
          section="academics"
          role={admin.role}
          pathname="/admin/students"
        />
        <div className="admin-heading">
          <div>
            <h1>{t("new")}</h1>
            <p>{t("desc")}</p>
          </div>
          <Link href="/admin/students" className="admin-mini-button">
            {t("back")}
          </Link>
        </div>
        {canExamOnly&&!sourceLead&&<section className="admin-panel" data-student-admission-types>
          <div className="admin-panel-head"><h2>{te('guest.chooseAdmissionType')}</h2></div>
          <div className="admin-panel-body">
            <strong>{te('guest.coachingAdmission')}</strong>
            <p className="admin-help">{te('guest.examOnlyChoiceHelp')}</p>
            <Link className="button button-navy" href="/admin/center-exams/exam-only/new" data-create-exam-only-student>{te('guest.createStandalone')} →</Link>
          </div>
        </section>}
        {!sourceLead&&<p className="notice-box">{t("newDataNotice")}</p>}
        {!choices.length && (
          <p className="admin-feedback error">{t("noClass")}</p>
        )}
        {!groups.some((g) => g.academicYear === year) && (
          <p className="notice-box" data-class-year-missing>
            {classText("setup.missing", { year: formatNumber(year, digits) })}{" "}
            {canClass && <Link href="/admin/classes?setup=1">{classText("setup.missingLink")}</Link>}
          </p>
        )}
        {(!sourceLead||!choices.length)&&<CenterClassForm year={year} digits={digits} />}
        <section className="admin-panel">
          <div className="admin-panel-body">
            <CenterStudentForm
              classes={choices}
              year={year}
              month={month}
              today={today}
              digits={digits}
              initialName={(query.name || "").trim().slice(0, 120) || undefined}
              plan={await subjectPlan()}
              sourceLead={sourceLead}
              sourceAdmission={sourceAdmission}
              presetClassId={sourceAdmission?undefined:sourceLead&&choices.some(c=>c.id===sourceLead.classGroup)?sourceLead.classGroup:
                query.class && choices.some((c) => c.id === query.class)
                  ? query.class
                  : undefined
              }
            />
          </div>
        </section>
      </>
    );
  const showAll = query.includeRemoved === '1';
  const [initial, sms, counts] = await Promise.all([
    searchCenterStudents({ q: "", classId: "", status: "", page: 1, removed: showAll }),
    smsDialogData(),
    readStudentCounts(),
  ]);
  return (
    <>
      <AdminSectionTabs
        section="academics"
        role={admin.role}
        pathname="/admin/students"
      />
      <div className="admin-heading">
        <div>
          <h1>{t("title")}</h1>
          <p>{t("desc")}</p>
        </div>
        <div className="center-student-actions">
          {['admin','superadmin'].includes(admin.role)&&<Link href="/admin/exports" className="admin-mini-button" data-student-export="">
            <FileDown size={16} aria-hidden="true"/>{tx('link')}
          </Link>}
          <details className="admin-more admin-page-more">
            <summary>{tMore("more")}</summary>
            <div className="admin-more-body">
              {admin.role==='admin'||admin.role==='superadmin' ? <Link href="/admin/students/removed">{t("links.removed")}</Link> : null}
              <Link href="/admin/students/groups" data-groups-link="">{te("groups.title")}</Link>
              <Link href="/admin/students/at-risk" data-at-risk-link="">{t("atRisk.link")}</Link>
              {canClass&&<Link href="/admin/classes">{t("links.classes")}</Link>}
              {['admin','superadmin'].includes(admin.role)&&<Link href="/admin/students?enroll=1">
                {t("links.enrollPortal")}
              </Link>}
              <Link href="/admin/students/progress">{progress("entry")}</Link>
              {(admin.role==='admin'||admin.role==='superadmin')&&<Link href="/admin/students/legacy-review">
                {t("links.legacyReview")}
              </Link>}
              {canPay&&examScope?.publish&&<Link href="/admin/center-exams/exam-only" data-exam-only-directory>{te('guest.directory')}</Link>}
              {canPay&&<Link href="/admin/students/dues">{t("links.dues")}</Link>}
              {canPay&&<Link href="/admin/students/fees-grid">{t("links.feeGrid")}</Link>}
              {(admin.role==='admin'||admin.role==='superadmin')&&<Link href="/admin/students/import">
                {t("links.sheetPreview")}
              </Link>}
            </div>
          </details>
          {canExamOnly&&<Link href="/admin/center-exams/exam-only/new" className="admin-mini-button" data-create-exam-only-student>+ {te('guest.createStandalone')}</Link>}
          {['admin','superadmin'].includes(admin.role)&&<Link href="/admin/students?new=1" className="button button-navy">
            + {t("new")}
          </Link>}
        </div>
      </div>
      <StudentCountStrip counts={counts} digits={digits} canOpenRemoved={['admin','superadmin'].includes(admin.role)}/>
      <p className="notice-box">{t("newDataNotice")}</p>
      <CenterStudentList
        key={showAll ? 'all-records' : 'current-records'}
        initial={initial}
        classes={choices}
        digits={digits}
        sms={sms}
        canManage={canManage}
        maySendSms={canSms}
      />
    </>
  );
}
