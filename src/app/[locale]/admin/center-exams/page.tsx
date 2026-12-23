import {runningYearFirst} from '@/lib/classes/class-catalog';
import {Link} from '@/i18n/navigation';
import {getTranslations} from 'next-intl/server';
import {CenterClassGroup,CenterExam} from '@/models/CenterRecords';
import {copiedExamSetup,type ExamSetupSource} from '@/lib/exams/copy-setup';
import {scopeFilter} from '@/lib/exams/exam-scope';
import {getExamScope} from '@/lib/exams/exam-actor';
import {getFeaturePermission} from '@/lib/admin/guard';
import {examListView,gradingScales} from '@/lib/exams/exam-view';
import {planSubjects} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {EXAM_TYPES,EXAM_TYPE_LABEL_KEYS,EXAM_STATUSES,EXAM_STATUS_LABEL_KEYS} from '@/lib/exams/vocab';
import {ExamShapeForm} from '@/components/admin/center-exam-forms';
import {DeleteRow} from '@/components/admin/delete-row';
import {notFound} from 'next/navigation';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatNumber} from '@/lib/admin/format';
import {dhakaCalendar} from '@/lib/center/month-status';
import {ArrowRight,CalendarDays,CalendarX2,ClipboardList,Plus,SlidersHorizontal,UserRoundCheck} from 'lucide-react';
import { AdminSectionTabs } from "@/components/admin/section-tabs";

export const dynamic='force-dynamic';

/**
 * R5 · The centre's exams: what has been held, what is still a draft, and the form that starts one.
 *
 * The list is built from the live actor's scope, so an exam manager sees every class and a teacher (who
 * never reaches this screen — theirs is `/teacher/exams`) would see only their own. Writing needs
 * `scope.manage`, and deleting stays where the Recycle Bin puts it: admin and super admin only.
 */
export default async function Exams({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{page?:string;type?:string;status?:string;classId?:string;new?:string;copy?:string}>}){
  const t=await getTranslations('exams');
  const routine=await getTranslations('examRoutine');
  const scope=await getExamScope();
  if(!scope)notFound();
  const {locale}=await params;
  // The operator's own digit preference, read once: a total on a Bangla screen is a Bangla total.
  const digits=await dashboardDigits(scope.userId);
  const query=await searchParams;
  const page=Number(query.page);
  /* UX-D: start a new exam on today's Dhaka date, carrying any type/class filter the operator came from. */
  const cal=dhakaCalendar(new Date());
  const todayIso=`${cal.year}-${String(cal.month).padStart(2,'0')}-${String(cal.day).padStart(2,'0')}`;
  const initialType=EXAM_TYPES.includes(query.type as (typeof EXAM_TYPES)[number])?query.type!:'monthly';
  const filtered=Boolean(query.type||query.status||query.classId);
  const creating=scope.manage&&query.new==='1';
  const [list,scales,groups]=await Promise.all([
    examListView(scope,{type:query.type,status:query.status,classId:query.classId},Number.isSafeInteger(page)?page:1,locale),
    gradingScales(),
    CenterClassGroup.find({active:true,...scopeFilter(scope)}).select('name academicYear shift').sort({academicYear:-1,order:1}).limit(200)
      .lean<{_id:unknown;name:{bn:string;en?:string};academicYear:number;shift?:string}[]>(),
  ]);
  const choices=runningYearFirst(groups).map(group=>({
    id:String(group._id),
    name:`${(locale==='en'?group.name.en||group.name.bn:group.name.bn)}${group.shift?` · ${group.shift}`:''} · ${formatNumber(group.academicYear,digits)}`,
  }));
  // The last *dated* exam, not a future draft or the newest file created out of order.
  const latest=creating?await CenterExam.findOne({date:{$lte:todayIso},deletedAt:null})
    .select('name type date classGroups subjects gradeBands').sort({date:-1,createdAt:-1,_id:-1}).lean<ExamSetupSource|null>():null;
  const copying=!!latest&&query.copy==='last';
  const fresh={id:'',name:'',type:initialType,date:todayIso,scaleName:'',classIds:[],subjects:[],bands:[]};
  const copied=latest&&copying?copiedExamSetup(latest,choices.map(choice=>choice.id),todayIso,locale):null;
  const canSeeExamFees=scope.publish&&!!await getFeaturePermission('payments','read');
  const canDelete=scope.role==='admin'||scope.role==='superadmin';
  const newExamQuery=new URLSearchParams({new:'1'});
  if(EXAM_TYPES.includes(query.type as (typeof EXAM_TYPES)[number]))newExamQuery.set('type',query.type!);
  if(choices.some(choice=>choice.id===query.classId))newExamQuery.set('classId',query.classId!);
  const newExamHref=`/admin/center-exams?${newExamQuery.toString()}`;
  // Paging keeps the filters: turning to page 2 of "draft model tests" must not quietly show everything.
  const filterQuery=(page:number):string=>{
    const next=new URLSearchParams();
    if(query.type)next.set('type',query.type);
    if(query.status)next.set('status',query.status);
    if(query.classId)next.set('classId',query.classId);
    if(page>1)next.set('page',String(page));
    const text=next.toString();
    return text?`?${text}`:'';
  };
  return <><AdminSectionTabs section="academics" role={scope.role} pathname="/admin/center-exams" search={query} />
    <div className="exam-workspace" data-exams-workspace data-view={creating?'create':'list'}>
    <div className="admin-heading exam-workspace-heading">
      <div className="exam-workspace-hero">
        <div className="exam-workspace-intro">
          <span className="exam-workspace-eyebrow">{t('list.title')}</span>
          <h1>{creating?t('list.createHeading'):t('list.title')}</h1>
          <p>{creating?t('form.createIntro'):t('list.desc')}</p>
        </div>
        {creating?<Link href="/admin/center-exams" className="admin-mini-button exam-workspace-back">← {t('list.back')}</Link>
          :scope.manage&&<Link href={newExamHref} className="button button-navy exam-workspace-new" data-exam-new><Plus size={18} aria-hidden="true"/>{t('list.new')}</Link>}
      </div>
      {!creating&&<nav className="exam-workspace-tools" aria-label={t('list.quickTools')}>
        <span className="exam-workspace-tools-title">{t('list.quickTools')}</span>
        <div className="exam-workspace-tools-grid">
          {scope.scale&&<Link className="exam-workspace-tool" href="/admin/grading-scale" data-link-scale>
            <span className="exam-workspace-tool-icon"><SlidersHorizontal size={19} aria-hidden="true"/></span>
            <span>{t('list.scaleLink')}</span><ArrowRight size={16} aria-hidden="true" className="exam-workspace-tool-arrow"/>
          </Link>}
          <Link className="exam-workspace-tool" href="/admin/center-exams/marksheet" data-link-marksheet>
            <span className="exam-workspace-tool-icon"><ClipboardList size={19} aria-hidden="true"/></span>
            <span>{t('list.marksheetLink')}</span><ArrowRight size={16} aria-hidden="true" className="exam-workspace-tool-arrow"/>
          </Link>
          <Link className="exam-workspace-tool" href="/admin/students/exam-routine">
            <span className="exam-workspace-tool-icon"><CalendarDays size={19} aria-hidden="true"/></span>
            <span>{routine('title')}</span><ArrowRight size={16} aria-hidden="true" className="exam-workspace-tool-arrow"/>
          </Link>
          {canSeeExamFees&&<Link className="exam-workspace-tool" href="/admin/center-exams/exam-only" data-link-exam-only>
            <span className="exam-workspace-tool-icon"><UserRoundCheck size={19} aria-hidden="true"/></span>
            <span>{t('guest.directory')}</span><ArrowRight size={16} aria-hidden="true" className="exam-workspace-tool-arrow"/>
          </Link>}
        </div>
      </nav>}
    </div>
    {creating?<section className="admin-panel exam-create-panel" data-exam-create-panel>
      {latest&&<div className="admin-panel-head" data-copy-last-exam>
        <div><strong>{t('copyLast.source',{name:(locale==='en'&&latest.name.en)||latest.name.bn})}</strong>
          <p className="admin-help">{t('copyLast.date',{date:formatDate(latest.date,digits,locale==='en'?'en':'bn')})}</p></div>
        {copying?<Link className="admin-mini-button" href="/admin/center-exams?new=1">{t('copyLast.startBlank')}</Link>
          :<Link className="admin-mini-button" href="/admin/center-exams?new=1&copy=last" data-copy-last-button>{t('copyLast.button')}</Link>}
      </div>}
      {copying&&copied&&<p className="admin-help" data-copy-last-note>{t('copyLast.help')}
        {copied.classIds.length<latest!.classGroups.length?` ${t('copyLast.unavailableClasses')}`:''}</p>}
      <div className="admin-panel-body"><ExamShapeForm key={copying?'copied':'blank'} mode="create" groups={choices} scales={scales}
        value={copied||fresh} presetClassId={copying?undefined:query.classId} subjectNames={planSubjects(await subjectPlan())} digits={digits}/></div>
    </section>:<>
    <section className="admin-panel exam-list-panel">
      <div className="admin-panel-head"><h2>{t('list.heading')}</h2><span className="exam-list-count" data-exam-total>{formatNumber(list.total,digits)}</span></div>
      <form className="admin-filters" method="get" data-exam-filters>
        <label>{t('filter.type')}<select className="admin-select" name="type" defaultValue={query.type||''}>
          <option value="">{t('filter.any')}</option>
          {EXAM_TYPES.map(type=><option value={type} key={type}>{t(EXAM_TYPE_LABEL_KEYS[type])}</option>)}
        </select></label>
        <label>{t('filter.status')}<select className="admin-select" name="status" defaultValue={query.status||''}>
          <option value="">{t('filter.any')}</option>
          {EXAM_STATUSES.map(status=><option value={status} key={status}>{t(EXAM_STATUS_LABEL_KEYS[status])}</option>)}
        </select></label>
        <label>{t('filter.class')}<select className="admin-select" name="classId" defaultValue={query.classId||''}>
          <option value="">{t('filter.any')}</option>
          {choices.map(choice=><option value={choice.id} key={choice.id}>{choice.name}</option>)}
        </select></label>
        <button className="admin-mini-button" type="submit">{t('filter.apply')}</button>
        {(query.type||query.status||query.classId)&&<Link className="admin-mini-button" href="/admin/center-exams">{t('filter.clear')}</Link>}
      </form>
      <div className="admin-table-wrap exam-list-wrap"><table className="admin-table exam-list-table">
        <thead><tr>
          <th>{t('col.exam')}</th><th>{t('col.type')}</th><th>{t('col.class')}</th><th>{t('col.date')}</th>
          <th>{t('col.status')}</th><th>{t('col.results')}</th>{canDelete&&<th>{t('col.delete')}</th>}
        </tr></thead>
        <tbody>{list.exams.map(exam=><tr key={exam.id} data-exam-row={exam.id}>
          <td className="exam-list-primary"><Link href={`/admin/center-exams/${exam.id}`}>{exam.name}<ArrowRight size={15} aria-hidden="true"/></Link></td>
          <td data-label={t('col.type')}>{t(EXAM_TYPE_LABEL_KEYS[exam.type as keyof typeof EXAM_TYPE_LABEL_KEYS]||'typeLabels.other')}</td>
          <td data-label={t('col.class')}>{exam.classes.join(', ')}</td>
          <td data-label={t('col.date')}>{formatDate(exam.date,digits,locale==='en'?'en':'bn')}</td>
          <td data-label={t('col.status')}><span className="exam-list-status" data-exam-status={exam.status}>{t(EXAM_STATUS_LABEL_KEYS[exam.status as keyof typeof EXAM_STATUS_LABEL_KEYS]||'status.draft')}</span></td>
          <td data-label={t('col.results')}><span className="exam-list-results" data-has-results={exam.results>0}>{formatNumber(exam.results,digits)}</span></td>
          {canDelete&&<td className="exam-list-delete" data-label={t('col.delete')}><DeleteRow kind="centerExam" id={exam.id} name={exam.name} canArchive={false} compact
            note={exam.results?t('list.deleteNote',{count:formatNumber(exam.results,digits)}):undefined}/></td>}
        </tr>)}</tbody>
      </table></div>
      {!list.exams.length&&<div className="ux-empty" role="status">
        <CalendarX2 size={30} aria-hidden="true"/>
        <strong>{t('form.emptyTitle')}</strong>
        <p className="admin-empty">{t('list.empty')}</p>
        <p>{filtered?t('form.emptyFilteredHelp'):t('form.emptyCreateHelp')}</p>
        {filtered?<Link className="admin-mini-button" href="/admin/center-exams">{t('filter.clear')}</Link>
          :scope.manage&&<Link className="button button-navy" href={newExamHref}><Plus size={16} aria-hidden="true"/>{t('list.new')}</Link>}
      </div>}
      <div className="admin-pagination">
        <span>{t('page')} {formatNumber(list.page,digits)} / {formatNumber(list.pages,digits)}</span>
        <div>
          {list.page>1&&<Link className="admin-mini-button" href={`/admin/center-exams${filterQuery(list.page-1)}`}>{t('previous')}</Link>}
          {list.page<list.pages&&<Link className="admin-mini-button" href={`/admin/center-exams${filterQuery(list.page+1)}`}>{t('next')}</Link>}
        </div>
      </div>
    </section>
    </>}
    </div>
  </>;
}
