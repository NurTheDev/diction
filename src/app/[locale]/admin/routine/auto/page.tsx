import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import {RoutineCentre} from '@/components/admin/routine/routine-centre';
import {dayHeaders,type Language} from '@/components/admin/list-dates';
import {dashboardDigits} from '@/lib/admin/digits';
import {requireFeaturePage} from '@/lib/admin/guard';
import {centreBoard} from '@/lib/routine/centre-week';
import {SUBJECT_NAMES} from '@/lib/routine/subject-names';

export const dynamic='force-dynamic';
export const maxDuration=60;

/** The routine of the whole centre: choose the teachers, press one button, look at every class's week, save. */
export default async function RoutineAutoPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{class?:string}>}){
  const admin=await requireFeaturePage('schedule','write'),{locale}=await params,query=await searchParams;
  const language:Language=locale==='en'?'en':'bn';
  const [t,digits,board]=await Promise.all([getTranslations('routine.centre'),dashboardDigits(admin.id),centreBoard(language)]);
  return <><AdminSectionTabs section="classes" role={admin.role} pathname="/admin/routine/master" search={{}}/>
    <div className="admin-heading"><div><Link href="/admin/routine/master" className="text-link">← {t('back')}</Link><h1>{t('title')}</h1><p className="admin-help">{t('sub')}</p></div></div>
    {board.classes.length?<RoutineCentre board={board} known={[...SUBJECT_NAMES]} weekdays={dayHeaders(language)} digits={digits} openClass={String(query.class||'')}/>
      :<p className="admin-empty">{t('noClasses')}</p>}</>;
}
