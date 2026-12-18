import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {canChangeArchivedKind} from '@/lib/admin/individual-permissions';
import {dashboardDigits} from '@/lib/admin/digits';
import {dhakaCalendar} from '@/lib/center/month-status';
import {classBoard} from '@/lib/classes/class-view';
import {ClassManagement} from '@/components/admin/class-management';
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
export default async function Classes({params}:{params:Promise<{locale:string}>}){
  const admin=await requireFeaturePage('classes');
  const {locale}=await params;
  const t=await getTranslations('classAdmin');
  const tx=await getTranslations('dataExports');
  const [digits,read]=await Promise.all([dashboardDigits(admin.id),
    /* A board that cannot be read says so, with the reason beside it, rather than arriving as an empty
       screen — an empty screen and a broken read look the same to the person standing at the desk, and
       only one of them is a fact about the centre. */
    classBoard(locale).then(board=>({board,failure:''})).catch(error=>
      ({board:null,failure:String((error as Error)?.message||error)}))]);
  const board=read.board,canEdit=!!await getFeaturePermission('classes','write');
  return <>
    <AdminSectionTabs section="academics" role={admin.role} pathname="/admin/classes"/>
    <div className="admin-heading">
      <div>
        <Link href="/admin/students" className="text-link">← {t('backToStudents')}</Link>
        <h1 data-class-title>{t('title')}</h1>
        <p data-class-desc>{t('desc')}</p>
      </div>
      {['admin','superadmin'].includes(admin.role)&&<Link href="/admin/exports" className="admin-mini-button" data-classes-export="">{tx('link')}</Link>}
    </div>
    {read.failure&&<p className="admin-feedback error" role="alert" data-class-error
      title={read.failure}>
      {t('readFailed')} <span className="admin-help" data-class-error-why>{read.failure}</span>
    </p>}
    <ClassManagement cards={board?.cards||[]} batchOptions={board?.batchOptions||[]}
      teacherOptions={board?.teacherOptions||[]}
      year={dhakaCalendar(new Date()).year} digits={digits} canEdit={canEdit}
      canOpenHub={!!await getFeaturePermission('students','read')&&!!await getFeaturePermission('payments','read')}
      canOpenRoutine={!!await getFeaturePermission('schedule','read')}
      canDelete={admin.role==='admin'||admin.role==='superadmin'}
      canArchive={['admin','superadmin','staff'].includes(admin.role)&&canChangeArchivedKind(admin.role,admin.featurePermissions,'classGroup')}/>
  </>;
}
