import {shownShift} from '@/lib/classes/class-shared';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatNumber} from '@/lib/admin/format';
import {dayHeaders,type Language} from '@/components/admin/list-dates';
import {assignments,centreWeek,jointOptionsForWeek,knownRooms,knownShifts,masterWeek,routineClasses,
  shiftsForClass,teacherOptions} from '@/lib/routine/read';
import {classShiftWords} from '@/lib/classes/shift-words';
import {shiftDate} from '@/lib/routine/time';
import {dhakaDay} from '@/lib/admin/today';
import {validMonth} from '@/lib/exam-routine/rules';
import {examShiftForRoutine,linkedExamsForMonth} from '@/lib/routine/linked-exams';
import {dayTotals,scanSlots,type RoutineSlot} from '@/lib/routine/conflicts';
import {RoutineMasterBoard} from '@/components/admin/routine-master';
import {FormBox} from '@/components/admin/form-box';
import {RoutineMaker} from '@/components/admin/routine-maker';
import {startRows} from '@/lib/routine/maker';
import {SUBJECT_NAMES,usualSubjects} from '@/lib/routine/subject-names';
import {Sparkles} from 'lucide-react';
import {RoutineAssignments} from '@/components/admin/routine-assignments';
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic='force-dynamic';

/**
 * R9 · the master routine: the week the centre teaches, class by class, shift by shift.
 *
 * This page is the permanent half of the routine. It answers one question — "what does নবম শ্রেণি do on
 * Tuesday?" — and it answers it with a grid of seven days in which every period carries a visible Edit
 * button and every day a visible "+ Add period", because a routine that can only be changed from inside a
 * menu is a routine nobody changes.
 *
 * Three decisions are visible here rather than hidden in the code:
 *
 *   • **A clash warns, it never blocks.** `scanSlots` reads the whole centre's week at once — a teacher
 *     double-booked is only visible from the class they were double-booked out of — and the lines that
 *     involve the class being looked at become the banner above the grid. The same check runs again on
 *     save, so what the grid says and what the drawer says cannot disagree.
 *   • **An empty column is not a missing one.** A day nobody has written yet has no document, and the grid
 *     draws it as a day that is simply empty and waiting.
 *   • **The page is staff-readable.** A front-desk account sees the week and can archive a record; only an
 *     administrator or the owner sees the buttons that write, which is the same split the rest of the
 *     admin panel uses.
 */
export default async function RoutineMasterPage({params,searchParams}:{
  params:Promise<{locale:string}>;searchParams:Promise<{classId?:string;shift?:string;examMonth?:string;make?:string}>;}){
  const admin=await requireFeaturePage('schedule');
  const {locale}=await params,query=await searchParams;
  const language:Language=locale==='en'?'en':'bn';
  const t=await getTranslations('routine');
  const digits=await dashboardDigits(admin.id);
  const canWrite=!!await getFeaturePermission('schedule','write');
  const classes=await routineClasses(language,query.classId);
  const asked=String(query.classId||'');
  const chosen=classes.find(group=>group.id===asked)||classes[0]||null;

  if(!chosen)return <><AdminSectionTabs section="classes" role={admin.role} pathname="/admin/routine/master" search={query} />
    <div className="admin-heading"><div>
      <span className="section-tag">✦ &nbsp; {t('master.title')}</span>
      <h1>{t('master.title')}</h1><p className="admin-help">{t('master.sub')}</p>
    </div></div>
    <section className="admin-panel" data-routine-empty>
      <div className="admin-panel-body">
        <strong>{t('master.noClasses')}</strong>
        <p className="admin-help">{t('master.noClassesHelp')}</p>
        {canWrite&&<Link className="button button-navy" href="/admin/classes">{t('master.createClass')}</Link>}
      </div>
    </section>
  </>;

  const shiftLabels=await classShiftWords();
  const shifts=await shiftsForClass(chosen,shiftLabels);
  const askedShift=String(query.shift||'');
  const shift=shifts.includes(askedShift)?askedShift:shifts[0];
  const today=dhakaDay();
  const examMonth=query.examMonth&&validMonth(query.examMonth)?query.examMonth:today.slice(0,7);
  const [days,slots,teachers,rooms,assignmentRows,everyShift,linkedExams]=await Promise.all([
    masterWeek(chosen.id,shift,language),centreWeek(),teacherOptions(),knownRooms(),
    assignments(language,chosen.id),knownShifts(),
    linkedExamsForMonth(chosen.id,examShiftForRoutine(chosen,shift,shiftLabels),examMonth),
  ]);
  /* The replacement tool's own range, decided here rather than in the browser: Dhaka's today, and a
     fortnight on, which is as long as a sick leave usually is and as far as it is worth offering. */
  const until=shiftDate(today,13);
  const joints=jointOptionsForWeek(slots);
  /* Only the clashes this class is a party to: a page about one class does not lecture about two others. */
  const clashes=scanSlots(slots).filter(clash=>clash.classId===chosen.id||clash.otherClassId===chosen.id);
  const own:RoutineSlot[]=days.flatMap(day=>day.periods.map(period=>({
    periodId:period.id,classId:chosen.id,weekday:day.weekday,start:period.start,end:period.end,
    teacher:period.teacherId,room:period.room,className:chosen.name,subject:period.subjectBn,
    teacherName:period.teacherName})));
  const totals=dayTotals(own);
  const teachingDays=days.filter(day=>day.active&&day.periods.length>0).length;
  const involved=new Set(own.filter(slot=>slot.teacher).map(slot=>String(slot.teacher))).size;
  /* The routine maker: a class day without periods is open to it, one with periods only when the office says so. */
  const taught=days.filter(day=>day.active&&day.dayType==='class');
  const here=`/admin/routine/master?${new URLSearchParams({classId:chosen.id,shift,...(query.examMonth?{examMonth}:{})})}`;
  const makeHref=`${here}&make=1`,emptyWeek=canWrite&&!totals.periods;
  const ownIds=new Set(own.map(slot=>slot.periodId));
  const dailyHref=`/admin/routine/daily?classId=${chosen.id}${shift?`&shift=${encodeURIComponent(shift)}`:''}`;

  return <><AdminSectionTabs section="classes" role={admin.role} pathname="/admin/routine/master" search={query} />
    <div className="routine-master-overview">
    <div className="admin-heading" data-routine-master={chosen.id}>
      <div>
        <span className="section-tag">✦ &nbsp; {t('master.title')}</span>
        <h1 data-master-heading>{t('master.title')}</h1>
        <p className="admin-help" data-master-sub>{t('master.sub')}</p>
        {/* The class name only: the shift is the owner's own word and may be written in Bangla, and the
            heading is one of the boxes the two-language sweep reads on an English address. The shift has
            its own line inside the panel body, where data is allowed to be in its own language. */}
        <p className="admin-help" data-master-class>{chosen.name}</p>
      </div>
      <div className="center-student-actions">
        <Link href={dailyHref} className="button button-navy" data-master-to-daily>{t('master.toDaily')}</Link>
      </div>
    </div>

    <dl className="admin-kpis" data-master-kpis>
      <div><dt>{t('master.kpiPeriods')}</dt>
        <dd data-kpi-periods>{t('master.periodCount',{count:formatNumber(totals.periods,digits)})}</dd></div>
      <div><dt>{t('master.kpiMinutes')}</dt>
        <dd data-kpi-minutes>{t('master.minutes',{minutes:formatNumber(totals.minutes,digits)})}</dd></div>
      <div><dt>{t('master.kpiTeachers')}</dt><dd data-kpi-teachers>{formatNumber(involved,digits)}</dd></div>
      <div><dt>{t('master.kpiDaysOn')}</dt><dd data-kpi-days>{formatNumber(teachingDays,digits)}</dd></div>
      <div><dt>{t('master.kpiClashes')}</dt><dd data-kpi-clashes>{formatNumber(clashes.length,digits)}</dd></div>
    </dl>
    </div>

    <section className="admin-panel" data-master-filters>
      <div className="admin-panel-head"><h2>{t('master.title')}</h2></div>
      <div className="admin-panel-body">
        <form method="get" className="admin-filter report-filters" data-master-form>
          <label><span>{t('master.classLabel')}</span>
            <select className="admin-select" name="classId" data-master-class-select defaultValue={chosen.id}>
              <option value="">{t('master.chooseClass')}</option>
              {classes.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}
            </select></label>
          <label><span>{t('master.shiftLabel')}</span>
            <select className="admin-select" name="shift" data-master-shift-select defaultValue={shift}>
              {shifts.map(value=><option key={value} value={value}>{shownShift(value)||t('master.noShift')}</option>)}
            </select></label>
          <label><span>{t('linked.month')}</span>
            <input className="admin-input" type="month" name="examMonth" defaultValue={examMonth} data-master-exam-month/>
          </label>
          <button type="submit" className="button button-navy" data-master-show>{t('master.show')}</button>
        </form>
      </div>
    </section>

    <section className="admin-panel" data-master-week-panel>
      <div className="admin-panel-head"><h2>{chosen.name}</h2>
        {canWrite&&!emptyWeek&&<Link href={makeHref} scroll={false} className="admin-mini-button" data-make-week><Sparkles size={16} aria-hidden="true"/>{t('maker.open')}</Link>}</div>
      <div className="admin-panel-body">
        <p className="admin-help" data-master-shift-line>{t('master.shiftLabel')}: {shownShift(shift)||t('master.noShift')}</p>
        <p className="admin-help" data-master-week-help>{t('master.weekHelp')}</p>
        {emptyWeek&&<div className="rmk-invite" data-maker-invite><Sparkles size={26} aria-hidden="true"/>
          <div><strong>{t('maker.inviteTitle')}</strong><p>{t('maker.inviteHelp')}</p></div>
          <Link href={makeHref} scroll={false} className="button button-navy" data-make-week>{t('maker.open')}</Link></div>}
        <RoutineMasterBoard classId={chosen.id} className={chosen.name} shift={shift} days={days}
          classes={classes.map(group=>({id:group.id,name:group.name}))} shifts={everyShift}
          today={today} until={until} examMonth={examMonth} linkedExams={linkedExams} language={language}
          examShift={examShiftForRoutine(chosen,shift,shiftLabels)}
          weekdays={dayHeaders(language)} teachers={teachers} rooms={rooms} joints={joints} clashes={clashes} slots={slots}
          digits={digits} canEdit={canWrite} canDelete={canWrite}/>
      </div>
    </section>

    {canWrite&&query.make==='1'&&<FormBox size="lg" title={t('maker.title',{class:chosen.name})} help={t('maker.help')} closeHref={here}>
      <RoutineMaker key={`${chosen.id}-${shift}`} classId={chosen.id} shift={shift} weekdays={dayHeaders(language)} digits={digits} teachers={teachers}
        open={taught.filter(day=>!day.periods.length).map(day=>day.weekday)} filled={taught.filter(day=>day.periods.length).map(day=>day.weekday)}
        rows={startRows(own.map(slot=>({bn:slot.subject||'',en:days[slot.weekday].periods.find(period=>period.id===slot.periodId)?.subjectEn||'',teacher:String(slot.teacher||'')})),
          assignmentRows.filter(row=>row.active).map(row=>({bn:row.subjectBn,en:row.subjectEn,teacher:row.teacherId,perWeek:row.periodsPerWeek})),
          usualSubjects({id:chosen.id,name:{bn:chosen.nameBn,en:chosen.nameEn},level:chosen.level,year:chosen.year||Number(today.slice(0,4))}))}
        known={[...SUBJECT_NAMES]} busy={slots.filter(slot=>!ownIds.has(slot.periodId))}/>
    </FormBox>}

    <RoutineAssignments assignments={assignmentRows} teachers={teachers} classes={classes} classId={chosen.id}
      digits={digits} canEdit={canWrite} canDelete={canWrite}/>
  </>;
}
