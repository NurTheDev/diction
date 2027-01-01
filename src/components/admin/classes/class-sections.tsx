import {DepartmentBadge} from '@/components/admin/department-badge';
import {getTranslations} from 'next-intl/server';
import {ArrowRight,Clock3,DoorOpen,UserRound} from 'lucide-react';
import {Link} from '@/i18n/navigation';
import {dayHeaders,monthWord,type Language} from '@/components/admin/list-dates';
import {formatDate,formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import type {DueRow} from '@/lib/center/dues-query';
import type {ExamScope} from '@/lib/exams/exam-scope';
import {examListView} from '@/lib/exams/exam-view';
import {EXAM_STATUS_LABEL_KEYS,EXAM_TYPE_LABEL_KEYS} from '@/lib/exams/vocab';
import {classShiftWords} from '@/lib/classes/shift-words';
import {shownShift} from '@/lib/classes/class-shared';
import {dhakaDay} from '@/lib/admin/today';
import {masterWeek,routineClass,shiftsForClass} from '@/lib/routine/read';
import {Pagination} from '@/components/admin/pagination';

/* What a class's own page shows under each tab. Reading only: every change opens the screen that owns it. */

/** The week as it is written, one block per shift, today first in the eye. */
export async function ClassWeek({classId,language,digits,canWrite}:{classId:string;language:Language;digits:Digits;canWrite:boolean}){
  const [t,h]=await Promise.all([getTranslations('routine'),getTranslations('center.hub')]);
  const group=await routineClass(classId,language);
  const shifts=group?await shiftsForClass(group,await classShiftWords()):[];
  const weeks=(await Promise.all((shifts.length?shifts:['']).map(async shift=>({shift,days:await masterWeek(classId,shift,language)}))))
    .filter(week=>week.days.some(day=>day.periods.length||day.dayType!=='class'));
  const names=dayHeaders(language),today=new Date(`${dhakaDay()}T00:00:00Z`).getUTCDay();
  const edit=(shift:string)=>`/admin/routine/master?${new URLSearchParams({classId,...(shift?{shift}:{})})}`;
  if(!weeks.length)return <section className="admin-panel ch-blank" data-class-week="empty">
    <strong>{h('noWeek')}</strong><p className="admin-help">{h('noWeekHelp')}</p>
    {canWrite&&<div className="ch-actions"><Link className="button button-navy" href={`/admin/routine/auto?class=${classId}`} data-make-week>{t('maker.open')}</Link>
      <Link className="admin-mini-button" href={edit('')}>{h('writeWeek')}</Link></div>}
  </section>;
  return <>{weeks.map(({shift,days})=><section key={shift} className="admin-panel" data-class-week={shift||'one'}>
    <div className="admin-panel-head"><h2>{shownShift(shift)?t('master.shiftWord',{shift:shownShift(shift)}):t('master.title')}</h2>
      <div className="ch-actions">{canWrite&&!days.some(day=>day.periods.length)&&<Link className="button button-navy" href={`/admin/routine/auto?class=${classId}`} data-make-week>{t('maker.open')}</Link>}
        <Link className="admin-mini-button" href={edit(shift)}>{canWrite?h('editWeek'):h('openWeek')}</Link></div></div>
    <ol className="ch-week">{days.map(day=><li key={day.weekday} className="ch-day" data-today={day.weekday===today||undefined} data-off={day.dayType==='off'||undefined}>
      <h3>{names[day.weekday]}{day.weekday===today&&<span>{h('today')}</span>}</h3>
      {day.dayType!=='class'&&<p className="ch-day-type">{t(`day.type.${day.dayType}`)}</p>}
      {day.dayType!=='off'&&day.periods.map(period=><div key={period.id} className="ch-period">
        <strong>{(language==='en'&&period.subjectEn)||period.subjectBn}</strong><DepartmentBadge group={period.group}/>
        <span><Clock3 size={13} aria-hidden="true"/>{formatDigits(`${period.start}–${period.end}`,digits)}</span>
        {period.teacherName&&<span><UserRound size={13} aria-hidden="true"/>{period.teacherName}</span>}
        {period.room&&<span><DoorOpen size={13} aria-hidden="true"/>{period.room}</span>}
      </div>)}
      {day.dayType==='class'&&!day.periods.length&&<p className="ch-day-none" aria-label={t('master.noPeriods')}>—</p>}
    </li>)}</ol>
  </section>)}</>;
}

/** This class's exams, newest first. */
export async function ClassExams({classId,scope,page,language,digits}:{classId:string;scope:ExamScope;page:number;language:Language;digits:Digits}){
  const [t,h,list]=await Promise.all([getTranslations('exams'),getTranslations('center.hub'),examListView(scope,{classId},page,language)]);
  const add=scope.manage&&<Link className="button button-navy" href={`/admin/center-exams?new=1&classId=${classId}`} data-class-exam-new>{t('list.new')}</Link>;
  if(!list.exams.length)return <section className="admin-panel ch-blank" data-class-exams="0"><strong>{h('noExams')}</strong><p className="admin-help">{h('noExamsHelp')}</p>{add}</section>;
  return <section className="admin-panel" data-class-exams={list.total}>
    <div className="admin-panel-head"><h2>{h('tabs.exams')}</h2><div className="ch-actions">
      <Link className="admin-mini-button" href={`/admin/center-exams/marksheet?class=${classId}`}>{h('marksheet')}</Link>{add}</div></div>
    <ul className="ch-rows">{list.exams.map(exam=><li key={exam.id}>
      <Link href={`/admin/center-exams/${exam.id}`}>
        <span><strong>{exam.name}</strong><small>{t(EXAM_TYPE_LABEL_KEYS[exam.type as keyof typeof EXAM_TYPE_LABEL_KEYS]||'typeLabels.other')} · {formatDate(exam.date,digits,language)}</small></span>
        <span className="ch-row-end"><small>{h('resultCount',{count:formatNumber(exam.results,digits)})}</small>
          <span className="exam-list-status" data-exam-status={exam.status}>{t(EXAM_STATUS_LABEL_KEYS[exam.status as keyof typeof EXAM_STATUS_LABEL_KEYS]||'status.draft')}</span>
          <ArrowRight size={16} aria-hidden="true"/></span>
      </Link></li>)}</ul>
    {list.pages>1&&<Pagination path={`/admin/classes/${classId}`} query={{tab:'exams'}} page={list.page} totalPages={list.pages} digits={digits}/>}
  </section>;
}

/** Who owes in this class, the largest amount first, each one tap from taking the money. */
export async function ClassOwing({rows,classId,language,digits,canPay}:{rows:DueRow[];classId:string;language:Language;digits:Digits;canPay:boolean}){
  const h=await getTranslations('center.hub'),currency=(await getTranslations('common'))('currency');
  const word=(month:{year:number;month:number})=>monthWord(month.year,month.month,digits,language);
  /* Twelve month names say less than "January to December, 12 months". */
  const months=(list:DueRow['months'])=>list.length>3?h('monthSpan',{from:word(list[0]),to:word(list[list.length-1]),count:formatNumber(list.length,digits)}):list.map(word).join(', ');
  if(!rows.length)return <section className="admin-panel ch-blank" data-class-owing-list="0"><strong>{h('noDues')}</strong></section>;
  return <section className="admin-panel" data-class-owing-list={rows.length}>
    <div className="admin-panel-head"><h2>{h('owing')}</h2><Link className="admin-mini-button" href={`/admin/students/dues?class=${classId}`}>{h('dueList')}</Link></div>
    <ul className="ch-rows">{[...rows].sort((a,b)=>b.total-a.total).map(row=>{const id=String(row.student._id);return <li key={id}><div>
      <span><Link href={`/admin/students/${id}`}><strong>{(language==='en'&&row.student.name.en)||row.student.name.bn}</strong></Link>
        <small>{months(row.months.filter(month=>month.due>0))}</small></span>
      <span className="ch-row-end"><strong className="ch-due">{currency}{formatNumber(row.total,digits)}</strong>
        {canPay&&<Link className="admin-mini-button" href={`/admin/students/${id}/collect`}>{h('collectFee')}</Link>}</span>
    </div></li>})}</ul>
  </section>;
}
