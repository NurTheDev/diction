import {DepartmentBadge} from '@/components/admin/department-badge';
import {DayInput} from '@/components/admin/popover';
import {shownShift} from '@/lib/classes/class-shared';
import {randomUUID} from 'node:crypto';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatMonth,formatNumber} from '@/lib/admin/format';
import {operatorScope,groupsFor,scheduleFor,currentMonth} from '@/lib/exam-routine/data';
import {examClashesFor} from '@/lib/exam-routine/clash-data';
import {validMonth} from '@/lib/exam-routine/rules';
import {routinePaperDensity} from '@/lib/exam-routine/paper';
import {saveExamRoutine,saveSyllabuses} from '@/actions/exam-routine';
import {PrintProgressButton} from '@/components/progress/print-button';

const shiftKey=(shift:string)=>['morning','day','evening','night','general'].includes(shift)?shift:null;
type Entry={id:string;date:string;subject:string;syllabus:string;fullMarks:number;passMarks:number;examId:string;revision:number;historyCount:number};
export async function ExamRoutineSheet({entries,month,shift,className,locale,digits}:{entries:(Pick<Entry,'date'|'subject'|'syllabus'|'fullMarks'|'passMarks'>&{groups?:readonly string[]})[];month:string;shift:string;className:string;locale:string;digits:'bn'|'en'}){
 const t=await getTranslations('examRoutine');const language=locale==='en'?'en':'bn';
 // A short routine is handed out four-up on one sheet; longer text gets more room instead of
 // shrinking until the syllabus is illegible or letting a copy break across pages.
 const density=routinePaperDensity(entries);
 const count=density==='four'?4:density==='two'?2:1;
 const shiftName=shiftKey(shift)?t(`shift.${shiftKey(shift)}`):shownShift(shift);
 return <section className="exam-routine-sheet" aria-label={t('title')}><header><div className="exam-routine-sheet-brand"><span className="exam-routine-brand-mark" aria-hidden="true">D</span><div><span>{t('centerName')}</span><small>{t('sheetEyebrow')}</small></div></div><div className="exam-routine-sheet-heading"><h2>{t('sheetTitle')}</h2><p>{className} <span aria-hidden="true">/</span> {(shiftKey(shift)?t(`shift.${shiftKey(shift)}`):shownShift(shift))} <span aria-hidden="true">/</span> {formatMonth(month,digits,language)}</p></div><span className="exam-routine-sheet-count">{formatNumber(entries.length,digits)} {t('examCount')}</span></header>
  {entries.length?<table><thead><tr><th>{t('date')}</th><th>{t('subject')}</th><th>{t('syllabus')}</th><th>{t('fullPass')}</th></tr></thead><tbody>{entries.map(row=><tr key={`${row.date}:${row.subject}:${row.groups}`}><td><strong className="exam-routine-date">{formatDate(row.date,digits,language)}</strong></td><td><strong>{row.subject}</strong>{row.groups?.map(group=><DepartmentBadge key={group} group={group}/>)}</td><td className="exam-routine-syllabus">{row.syllabus||t('syllabusLater')}</td><td><span className="exam-routine-marks">{formatNumber(row.fullMarks,digits)} <span aria-hidden="true">/</span> {formatNumber(row.passMarks,digits)}</span></td></tr>)}</tbody></table>
    :<p className="exam-routine-empty">{t('empty')}</p>}
  <footer className="exam-routine-sheet-footer"><span>{t('checkUpdates')}</span><span>{t('centerName')}</span></footer>
  <div className="exam-routine-paper-grid" data-routine-print-density={density} aria-hidden="true">
    {Array.from({length:count},(_,copy)=><article className="exam-routine-print-copy" data-routine-print-copy key={copy}>
      <div className="exam-routine-print-heading"><strong>{t('centerName')}</strong><strong>{t('sheetTitle')}</strong>
        <span>{className} · {shiftName} · {formatMonth(month,digits,language)}</span></div>
      {entries.length?<table><thead><tr><th>{t('date')}</th><th>{t('subject')}</th><th>{t('syllabus')}</th><th>{t('fullPass')}</th></tr></thead>
        <tbody>{entries.map(row=><tr key={`${row.date}:${row.subject}:${row.groups}`}><td>{formatDate(row.date,digits,language)}</td><td>{row.subject}{row.groups?.map(group=><DepartmentBadge key={group} group={group}/>)}</td>
          <td className="exam-routine-print-syllabus">{row.syllabus||t('syllabusLater')}</td><td>{formatNumber(row.fullMarks,digits)} / {formatNumber(row.passMarks,digits)}</td></tr>)}</tbody></table>
        :<p>{t('empty')}</p>}
      <p className="exam-routine-print-foot">{t('checkUpdates')}</p>
    </article>)}
  </div></section>
}
export async function ExamRoutineEditor({locale,section,query}:{locale:string;section:'teacher'|'admin';query:{class?:string;shift?:string;month?:string;error?:string;notice?:string}}){
  const scope=await operatorScope();if(!scope||(scope.role==='teacher')!==(section==='teacher'))return null;
  const t=await getTranslations('examRoutine'),digits=await dashboardDigits(scope.userId);
  const month=query.month&&validMonth(query.month)?query.month:currentMonth();
  const groups=await groupsFor(scope,month,query.class),selected=groups.find(row=>row.asked)||groups[0];
  const shift=selected?.shifts.includes(query.shift||'')?query.shift!:selected?.shifts[0]||'';
  const entries=selected&&shift?await scheduleFor(selected.id,shift,month):[];
  const clashes=selected&&shift?await examClashesFor(selected.id,shift,month,entries):[];
  const missing=entries.filter(row=>!row.syllabus.trim());
  const className=selected?(locale==='en'?selected.name.en:selected.name.bn)||selected.name.bn:'';
  const shared=<><input type="hidden" name="locale" value={locale}/><input type="hidden" name="section" value={section}/><input type="hidden" name="classId" value={selected?.id||''}/><input type="hidden" name="shift" value={shift}/><input type="hidden" name="month" value={month}/></>;
  return <div className="exam-routine-editor"><header className="exam-routine-heading"><div><span className="progress-eyebrow">{t('eyebrow')}</span>{section==='admin'&&<h1>{t('title')}</h1>}<p>{t('intro')}</p></div>{section==='admin'&&<div className="exam-routine-toolbar-actions no-print">{scope.write&&<Link className="button button-navy" href="/admin/students/exam-routine/auto" data-exam-month-open>{t('auto.open')}</Link>}{scope.write&&!scope.classGroups&&<Link className="admin-mini-button" href="/admin/students/exam-routine/sheet" data-exam-sheet-open>{t('sheet.open')}</Link>}<Link className="admin-mini-button" href={`/admin/students/exam-routine/print?month=${month}`}>{t('auto.printAll')}</Link></div>}</header>
    {query.error&&['INVALID_ENTRY','INVALID_SCOPE','STALE','RESULTS_LOCKED','DUPLICATE','UNAVAILABLE','FAILED'].includes(query.error)&&<p role="alert" className="progress-callout progress-error">{t(query.error)}</p>}
    {query.notice==='saved'&&<p role="status" className="progress-callout progress-success">{t('saved')}</p>}
    <div className="exam-routine-section-label"><span>{formatNumber(1,digits)}</span><div><strong>{t('selectionHeading')}</strong><small>{t('selectionHelp')}</small></div></div><form method="get" className="exam-routine-filter"><label>{t('class')}<select name="class" className="admin-input" defaultValue={selected?.id}>{groups.map(row=><option key={row.id} value={row.id}>{(locale==='en'?row.name.en:row.name.bn)||row.name.bn}</option>)}</select></label>
      <label>{t('month')}<input type="month" name="month" className="admin-input" defaultValue={month}/></label>
      <label>{t('shiftLabel')}<select name="shift" className="admin-input" defaultValue={shift}>{(selected?.shifts||[]).map(value=><option key={value} value={value}>{(shiftKey(value)?t(`shift.${shiftKey(value)}`):shownShift(value))}</option>)}</select></label>
      <button className="admin-mini-button" type="submit">{t('choose')}</button></form>
    {!selected&&<p className="exam-routine-empty">{t('noClasses')}</p>}
    {selected&&shift&&<><div className="exam-routine-toolbar"><div><span className="exam-routine-section-label"><span>{formatNumber(2,digits)}</span><strong>{t('previewHeading')}</strong></span><h2>{formatMonth(month,digits,locale==='en'?'en':'bn')} · {className}</h2>{scope.write&&<p>{t('publishedImmediately')}</p>}</div><div className="exam-routine-toolbar-actions"><span className="exam-routine-count">{formatNumber(entries.length,digits)} {t('examCount')}</span><PrintProgressButton label={t('print')}/></div></div>
      {clashes.length>0&&<div role="status" className="progress-callout progress-error exam-routine-clashes no-print" data-exam-clashes={clashes.length}><strong>{t('clashTitle')}</strong><ul>{clashes.map((c,i)=><li key={i}>{c.kind==='sameDay'?t('clashSameDay',{date:formatDate(c.date,digits,locale==='en'?'en':'bn'),subjects:c.subjects.join(', ')}):c.kind==='holiday'?t('clashHoliday',{date:formatDate(c.date,digits,locale==='en'?'en':'bn'),subject:c.subject,reason:c.reason||'\u2014'}):t('clashOffDay',{date:formatDate(c.date,digits,locale==='en'?'en':'bn'),subject:c.subject})}</li>)}</ul><small>{t('clashHelp')}</small></div>}
      <ExamRoutineSheet entries={entries} month={month} shift={shift} className={className} locale={locale} digits={digits}/>
      {scope.write&&missing.length>0&&<section className="exam-routine-missing no-print" data-missing-syllabus={missing.length}><h2>{t('auto.missingTitle',{count:formatNumber(missing.length,digits)})}</h2><p>{t('auto.missingHelp')}</p>
        <form action={saveSyllabuses}>{shared}{missing.map(row=><label key={row.id}><span>{formatDate(row.date,digits,locale==='en'?'en':'bn')} · <strong>{row.subject}</strong>{row.groups.map(group=><DepartmentBadge key={group} group={group}/>)}</span><textarea className="admin-input" name={`syllabus:${row.id}`} rows={1} maxLength={1200} placeholder={t('syllabusHint')}/></label>)}
          {selected.shifts.length>1&&<label className="rcm-check"><input type="checkbox" name="everyShift" defaultChecked/><span>{t('auto.everyShift')}</span></label>}
          <button className="button button-navy">{t('auto.saveSyllabus')}</button></form></section>}
      {scope.write&&<section className="exam-routine-entry"><div className="exam-routine-section-label"><span>{formatNumber(3,digits)}</span><strong>{t('add')}</strong></div><h2>{t('add')}</h2><p>{t('addHelp')}</p><form action={saveExamRoutine} className="exam-routine-form">{shared}<input type="hidden" name="requestId" value={randomUUID()}/>
        <label>{t('date')}<DayInput name="date" min={`${month}-01`} max={`${month}-${String(new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate()).padStart(2,'0')}`} required/></label>
        <label>{t('subject')}<input className="admin-input" name="subject" maxLength={100} required/></label>
        <label className="exam-routine-wide">{t('syllabus')}<textarea className="admin-input" name="syllabus" rows={2} maxLength={1200} placeholder={t('syllabusHint')}/></label>
        <label>{t('fullMarks')}<input className="admin-input" name="fullMarks" inputMode="numeric" required/></label><label>{t('passMarks')}<input className="admin-input" name="passMarks" inputMode="numeric" required/></label>
        <p className="exam-routine-wide">{t('marksDraftHelp')}</p><button className="button button-navy" name="operation" value="save">{t('addPublish')}</button>
      </form></section>}
      {scope.write&&entries.length>0&&<section className="exam-routine-revisions"><div className="exam-routine-section-label"><span>{formatNumber(4,digits)}</span><strong>{t('editHeading')}</strong></div><h2>{t('editHeading')}</h2>{entries.map(row=><details key={row.id}><summary><strong>{formatDate(row.date,digits,locale==='en'?'en':'bn')} · {row.subject}{row.groups.map(group=><DepartmentBadge key={group} group={group}/>)}</strong><span>{t('edit')} · {formatNumber(row.historyCount,digits)} {t('changes')}</span></summary>
        <form action={saveExamRoutine} className="exam-routine-form">{shared}<input type="hidden" name="id" value={row.id}/><input type="hidden" name="revision" value={row.revision}/>
          <label>{t('date')}<DayInput name="date" defaultValue={row.date} required/></label>
          <label>{t('subject')}<input className="admin-input" name="subject" defaultValue={row.subject} required/></label>
          <label className="exam-routine-wide">{t('syllabus')}<textarea className="admin-input" name="syllabus" defaultValue={row.syllabus} rows={2}/></label>
          <label>{t('fullMarks')}<input className="admin-input" name="fullMarks" inputMode="numeric" defaultValue={row.fullMarks} required/></label>
          <label>{t('passMarks')}<input className="admin-input" name="passMarks" inputMode="numeric" defaultValue={row.passMarks} required/></label>
          <label className="exam-routine-wide">{t('reason')}<input className="admin-input" name="reason" maxLength={500}/></label>
          <p className="exam-routine-wide">{t('lockedHelp')}</p><div className="exam-routine-wide exam-routine-buttons"><button className="button button-navy" name="operation" value="save">{t('save')}</button><button className="admin-mini-button" name="operation" value="delete" formNoValidate>{t('remove')}</button>
            <Link className="text-link" href={section==='teacher'?`/teacher/exams/${row.examId}`:`/admin/center-exams/${row.examId}`}>{t('marksEntry')}</Link></div>
        </form></details>)}</section>}
    </>}
  </div>;
}
