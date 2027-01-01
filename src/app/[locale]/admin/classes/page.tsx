import bnText from '@/messages/bn.json';
import {Batch} from '@/models/Academic';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {canChangeArchivedKind} from '@/lib/admin/individual-permissions';
import {dashboardDigits} from '@/lib/admin/digits';
import {dhakaCalendar} from '@/lib/center/month-status';
import {classKeyOfGroup} from '@/lib/classes/class-catalog';
import {formatNumber} from '@/lib/admin/format';
import {runNewYear} from '@/lib/classes/new-year';
import {sessionUndoMs} from '@/lib/classes/new-year-rules';
import {currentClasses} from '@/lib/classes/class-list';
import {classNeeds} from '@/lib/classes/class-needs';
import {newYearAsk} from '@/lib/classes/new-year-choices';
import {NewYearAsk} from '@/components/admin/classes/new-year-ask';
import {ClassYearFees} from '@/components/admin/money/class-year-fees';
import {classBoard} from '@/lib/classes/class-view';
import {ClassManagement} from '@/components/admin/classes/class-management';
import {ClassSessionMove} from '@/components/admin/classes/class-session-move';
import {CenterSessionMove} from '@/models/CenterSessionMove';
import {AdminSectionTabs} from '@/components/admin/section-tabs';

export const dynamic='force-dynamic';

/**
 * O1 · Class and batch management, as its own screen.
 *
 * A class used to be a row in a list under the student screens: a name, an edit fold, and a link. The
 * four things an owner actually asks about a class — which shifts it runs, which room it sits in, how
 * many children are on it, how many batches are going — were on other screens or on none, so answering
 * "how full is Class Seven?" meant opening the roll and counting. This page reads the whole board in one
 * pass (`classBoard`) and hands it to one component, and it sits in the menu under the students and
 * academics group, one tap from the roll and the timetable it leads to.
 *
 * The gate is the administrator's: a class is what a fee, a roll and a timetable all hang from, so the
 * screens that write one are the same ones that may — and the menu offers this door to nobody else.
 */
export default async function Classes({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{setup?:string;old?:string}>}){
  const admin=await requireFeaturePage('classes');
  const {locale}=await params,today=dhakaCalendar(new Date());
  const t=await getTranslations('classAdmin');
  const tx=await getTranslations('dataExports');
  const canEdit=!!await getFeaturePermission('classes','write');
  /* The daily job does this too; doing it here means nobody waits until tomorrow for the new year. */
  if(canEdit)await runNewYear(new Date(),admin.id).catch(error=>console.error('[classes] new year',error));
  const [digits,read]=await Promise.all([dashboardDigits(admin.id),
    /* A board that cannot be read says so, with the reason beside it, rather than arriving as an empty
       screen — an empty screen and a broken read look the same to the person standing at the desk, and
       only one of them is a fact about the centre. */
    classBoard(locale).then(board=>({board,failure:''})).catch(error=>
      ({board:null,failure:String((error as Error)?.message||error)}))]);
  const board=read.board;
  const fees=canEdit?(await classNeeds().catch(()=>null))?.fees:null;
  const ask=canEdit&&await getFeaturePermission('students','write')?await newYearAsk(locale).catch(()=>null):null;
  const canMove=canEdit&&!!await getFeaturePermission('students','write')&&!!await getFeaturePermission('payments','write');
  const recent=canMove?await CenterSessionMove.find({reason:{$ne:bnText.classAdmin.twins.reason},$or:[{createdAt:{$gt:new Date(Date.now()-sessionUndoMs())}},{auto:true,createdAt:{$gt:new Date(Date.now()-sessionUndoMs(true))}}]})
    .select('_id createdAt status source target').sort({createdAt:-1}).limit(40)
    .lean<{_id:unknown;createdAt:Date;status:string;source:unknown;target:unknown}[]>():[];
  const oldBatches=!!await Batch.exists({}).catch(()=>null);
  const sessionText=await getTranslations('center.sessionMove');
  const query=await searchParams,{shown,old}=currentClasses(board?.cards||[],today.year),showOld=query.old==='1';
  return <>
    <AdminSectionTabs section="classes" role={admin.role} pathname="/admin/classes"/>
    <div className="admin-heading">
      <div>
        <h1 data-class-title>{t('title')}</h1>
        <p data-class-desc>{t('desc')}</p>
      </div>
      {oldBatches&&['admin','superadmin','staff'].includes(admin.role)&&<Link href="/admin/batches" className="admin-mini-button" data-old-batches>{t('oldBatches')}</Link>}
      {['admin','superadmin'].includes(admin.role)&&<Link href="/admin/exports" className="admin-mini-button" data-classes-export="">{tx('link')}</Link>}
    </div>
    {read.failure&&<p className="admin-feedback error" role="alert" data-class-error
      title={read.failure}>
      {t('readFailed')} <span className="admin-help" data-class-error-why>{read.failure}</span>
    </p>}
    {!!ask?.classes.length&&(ask.open>0||today.month>10)&&<NewYearAsk ask={ask} digits={digits}/>}
    {!!fees?.rows.length&&<ClassYearFees year={fees.year} digits={digits} rows={fees.rows.map(row=>({id:row.id,students:row.students,last:row.last,
      name:(locale==='en'?row.name.en:row.name.bn)||row.name.bn}))}/>}
    {board&&!board.cards.some(c=>c.active&&c.academicYear===today.year)&&<p className="notice-box" data-class-year-missing>
      {t('setup.missing',{year:formatNumber(today.year,digits)})}</p>}
    <ClassManagement cards={showOld?board?.cards||[]:shown} batchOptions={board?.batchOptions||[]}
      teacherOptions={board?.teacherOptions||[]}
      year={today.year} digits={digits} canEdit={canEdit} setupNextYear={today.month>10} setupOpen={query.setup==='1'}
      canOpenHub={!!await getFeaturePermission('students','read')&&!!await getFeaturePermission('payments','read')}
      canOpenRoutine={!!await getFeaturePermission('schedule','read')}
      canDelete={admin.role==='admin'||admin.role==='superadmin'}
      canArchive={['admin','superadmin','staff'].includes(admin.role)&&canChangeArchivedKind(admin.role,admin.featurePermissions,'classGroup')}/>
    {old.length>0&&<p><Link className="admin-mini-button" href={showOld?'/admin/classes':'/admin/classes?old=1'} data-old-classes>
      {t(showOld?'oldClasses.hide':'oldClasses.show',{count:formatNumber(old.length,digits)})}</Link></p>}
    {canMove&&board&&<>
      <ClassSessionMove classes={board.cards.map(c=>({id:c.id,name:c.name,year:c.academicYear,
        active:c.active,fee:c.monthlyFee,free:c.feeFree,key:classKeyOfGroup({id:c.id,name:{bn:c.nameBn,en:c.nameEn},level:c.level,year:c.academicYear})}))} today={`${today.year}-${String(today.month).padStart(2,'0')}`} digits={digits}/>
      {!!recent.length&&<section className="admin-panel" data-session-history>
        <div className="admin-panel-head"><h2>{sessionText('historyTitle')}</h2></div>
        <div className="admin-panel-body">{recent.map(item=><p key={String(item._id)}>
          <Link href={`/admin/classes/session/${String(item._id)}`}>{board.cards.find(c=>c.id===String(item.source))?.name||String(item.source)} → {board.cards.find(c=>c.id===String(item.target))?.name||String(item.target)} · {item.createdAt.toLocaleString(locale==='bn'?'bn-BD':'en-GB',{timeZone:'Asia/Dhaka'})} · {item.status==='undone'?sessionText('undoAlready'):sessionText('viewUndo')}</Link>
        </p>)}</div>
      </section>}
    </>}
  </>;
}
