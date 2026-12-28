import { getTranslations } from 'next-intl/server';
import { PrintProgressButton } from './print-button';
import { formatDigits, formatMonth, formatNumber, type Digits } from '@/lib/admin/format';
import { AREA_KEYS, comparableChange, componentChange, concerns, monthDays, previousMonth, type Component } from '@/lib/progress/rules';
import type { Snapshot } from '@/lib/progress/data';
type DisplayReport = { id: string; month: string; published: Snapshot | null; history?: Snapshot[] };
const number = (value: number | null | undefined, digits: Digits) => value == null ? '—' : formatNumber(value, digits);
const complete = (month: string, asOf: string) => asOf >= `${month}-${monthDays(month)}`;
/** Family-safe: this component receives published snapshots, never the working draft. */
export async function ProgressReports({ reports, name, locale, digits, meeting = false }:{
  reports: DisplayReport[]; name: string; locale: string; digits: Digits; meeting?: boolean;
}) {
  const t = await getTranslations('progress');
  const language = locale === 'en' ? 'en' : 'bn';
  const published = reports.filter(report => !!report.published).sort((a,b) => b.month.localeCompare(a.month));
  if (!published.length) return <p className="admin-help progress-no-reports">{t('noReports')}</p>;
  const first = published[published.length - 1];
  return <div className={meeting ? 'progress-print' : 'progress-reports'}>
    {meeting && <PrintProgressButton label={t('print')}/>}
    {(meeting ? published.slice(0, 1) : published).map(report => {
      const snapshot = report.published!;
      const prior = published.find(item => item.month === previousMonth(report.month));
      const delta = prior?.published ? comparableChange(snapshot.index, prior.published.index) : null;
      const baseline = first.id === report.id ? null : comparableChange(snapshot.index, first.published!.index);
      const full = complete(report.month, snapshot.asOf);
      const change = (value: number) => `${value > 0 ? '+' : ''}${number(value, digits)} ${t('points')}`;
      const areas = ['attendance','exams',...AREA_KEYS] as Component[];
      const flags = concerns(snapshot.assessment,snapshot.index,prior?.published?.index);
      return <article key={report.id} className="progress-report" data-progress-report={report.month}>
        <header className="progress-report-header"><div><small>{t('title')} · {name}</small>
          <h2>{formatMonth(report.month, digits, language)}</h2>
          <p>{t('classInfo')}: {(language === 'en' ? snapshot.className.en : snapshot.className.bn) || snapshot.className.bn}</p>
          <p>{t(full ? 'final' : 'partial', { date: formatDigits(snapshot.asOf, digits) })}</p>
        </div><div className="progress-index"><strong>{number(snapshot.index.value, digits)}<span>/100</span></strong><span>{t('index')}</span></div></header>
        <div className="progress-metrics">
          <div><span>{t('attendance')}</span><strong>{snapshot.index.components.attendance == null ? '—' : number(snapshot.index.components.attendance, digits) + '%'}</strong><small>{number(snapshot.assessment.daysAttended, digits)} / {number(snapshot.assessment.daysHeld, digits)} {t('days')}</small></div>
          <div><span>{t('exams')}</span><strong>{snapshot.index.components.exams == null ? '—' : number(snapshot.index.components.exams, digits) + '%'}</strong><small>{number(snapshot.exams.length, digits)} {t('exams')}</small></div>
          {AREA_KEYS.map(key => <div key={key}><span>{t(key)}</span><strong>{number(snapshot.assessment.ratings[key], digits)} / {formatNumber(5, digits)}</strong></div>)}
        </div>
        <div className="progress-evidence">{snapshot.assessment.homeworkAssigned !== null && snapshot.assessment.homeworkAssigned !== undefined &&
          <p><strong>{t('homeworkCompleted')}:</strong> {number(snapshot.assessment.homeworkCompleted,digits)} / {number(snapshot.assessment.homeworkAssigned,digits)}</p>}
          {snapshot.assessment.interruptsClass != null && <p><strong>{t('interruptsClass')}:</strong> {t(snapshot.assessment.interruptsClass?'yes':'no')}</p>}
          {snapshot.priorTarget && <p><strong>{t('priorTarget')}:</strong> {snapshot.priorTarget} · {snapshot.assessment.priorTargetStatus?t(snapshot.assessment.priorTargetStatus):t('unknown')}</p>}
        </div>
        <p className="progress-coverage">{t('coverage')}: {number(snapshot.index.coverage, digits)}% · {t('formula', Object.fromEntries(Object.entries(snapshot.index.weights).map(([key,value]) => [key, formatNumber(value, digits)])) as {attendance:string;exams:string;homework:string;focus:string;behavior:string;writing:string})}</p>
        <div className="progress-comparison">
          <p><strong>{t('previous')}:</strong> {delta === null || !full || !prior?.published || !complete(prior.month, prior.published.asOf) ? t('notComparable') : change(delta)}</p>
          <p><strong>{t('since')} ({formatMonth(first.month, digits, language)}):</strong> {first.id === report.id ? t('baseline') : baseline === null || !full || !complete(first.month, first.published!.asOf) ? t('notComparable') : change(baseline)}</p>
        </div>
        <div className="progress-area-table"><h3>{t('areaComparison')}</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{t('observationKind')}</th><th>{t('areaNow')}</th><th>{t('areaLast')}</th><th>{t('areaBaseline')}</th></tr></thead><tbody>
          {areas.map(key => { const value=snapshot.index.components[key]; const last=prior?.published && full && complete(prior.month,prior.published.asOf)?componentChange(snapshot.index,prior.published.index,key):null;
            const start=first.id===report.id?null:first.published && full && complete(first.month,first.published.asOf)?componentChange(snapshot.index,first.published.index,key):null;
            const rating=AREA_KEYS.find(area=>area===key);
            const difference=(points:number)=>rating ? `${points>0?'+':''}${number(points/25,digits)} ${t('levelsUnit')}` : change(points);
            const present=rating ? number(snapshot.assessment.ratings[rating],digits)+' / '+formatNumber(5,digits) : value==null?'—':`${number(value,digits)}%`;
            return <tr key={key}><th>{t(key)}</th><td>{present}</td><td>{last==null?t('notComparable'):difference(last)}</td>
              <td>{first.id===report.id?t('baseline'):start==null?t('notComparable'):difference(start)}</td></tr>;})}</tbody></table></div></div>
        {flags.length>0 && <div className="progress-alerts"><h3>{t('attentionTitle')}</h3>{flags.map(flag=><span key={flag}>{t(flag==='attendance'?'concernAttendance':flag==='homework'?'concernHomework':flag==='examDrop'?'concernExamDrop':'concernInterruptions')}</span>)}</div>}
        {snapshot.observations?.length>0 && <div className="progress-observations"><h3>{t('observationTitle')}</h3><ul>{snapshot.observations.map(item=><li key={item.id}><strong>{formatDigits(item.day,digits)} · {t(item.kind==='positive'?'observationPositive':item.kind==='other'?'observationOther':item.kind as 'homework')}</strong>: {item.note}</li>)}</ul></div>}
        <div className="progress-notes">{(['behaviorEvidence','priorTargetNote','writingFeedback','focusFeedback','strengths','improvements','targets','support','familyNote'] as const).filter(key => snapshot.assessment[key]).map(key => <div key={key}><h3>{t(key)}</h3><p>{snapshot.assessment[key]}</p></div>)}</div>
        <div className="progress-exams"><h3>{t('exams')}</h3>{snapshot.exams.length ? <ul>{snapshot.exams.map(exam => <li key={exam.id}>{(language === 'en' ? exam.name.en : exam.name.bn) || exam.name.bn} · {exam.absent ? t('absent') : `${number(exam.percentage, digits)}%`}</li>)}</ul> : <p>{t('none')}</p>}<p>{t('noExamCompare')}</p></div>
        {meeting && <div className="progress-trend"><h3>{t('lastSix')}</h3><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{t('month')}</th><th>{t('index')}</th><th>{t('attendance')}</th><th>{t('exams')}</th></tr></thead><tbody>{published.slice(0,6).map(item => <tr key={item.id}><td>{formatMonth(item.month,digits,language)}</td><td>{number(item.published!.index.value,digits)}</td><td>{item.published!.index.components.attendance == null ? '—' : `${number(item.published!.index.components.attendance,digits)}%`}</td><td>{item.published!.index.components.exams == null ? '—' : `${number(item.published!.index.components.exams,digits)}%`}</td></tr>)}</tbody></table></div></div>}
        {meeting && <footer className="progress-signatures"><p>{t('privacy')}</p><div>{(['signStudent','signTeacher','signGuardian','meetingDate'] as const).map(key => <span key={key}>____________________<br/>{t(key)}</span>)}</div></footer>}
        {!meeting && <p className="progress-footnote">{t('status')}: {t('published')}</p>}
        {!meeting && (report.history?.length || 0) > 0 && <details className="progress-revisions"><summary>{t('viewHistory')} · {number(report.history?.length, digits)}</summary><ul>{(report.history || []).map((old, i) => <li key={i}>{new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'bn-BD', {dateStyle:'medium', timeZone:'Asia/Dhaka'}).format(new Date(old.at))} · {t('index')}: {number(old.index.value,digits)} / 100 {old.reason && `· ${old.reason}`}</li>)}</ul></details>}
      </article>;
    })}
  </div>;
}
