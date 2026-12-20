'use client';
import {useActionState,useEffect,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {useRouter} from '@/i18n/navigation';
import {startLeadTrial,recordTrialDay,issueTrialFeedbackLink,decideLeadTrial,type TrialState} from '@/actions/lead-trial';
import {Link} from '@/i18n/navigation';
import {MAX_TRIAL_DAYS,trialYearEnd} from '@/lib/leads/trial-program-rules';
import {trialBatchDates} from '@/lib/leads/trial-batch-rules';
import {dhakaDay} from '@/lib/admin/today';
import {formatNumber} from '@/lib/admin/format';

const initial:TrialState={status:'idle'};
type Feedback={liked:boolean;comment:string;respondent:string;at:string};
type Trial={status:string;classGroup:string;batch:string|null;trialStart:string;trialEnd:string;days:{date:string;present:boolean|null;staffFeedback:Feedback|null;selfFeedback:Feedback|null}[];student:string|null};
function Result({state}:{state:TrialState}){const t=useTranslations('trialProgram');return state.status==='idle'?null:<p role="status" className={`admin-feedback ${state.status==='error'?'error':''}`}>{t(state.status==='ok'?'saved':`errors.${state.code||'unavailable'}`)}</p>}
function Reload({state}:{state:TrialState}){const router=useRouter();useEffect(()=>{if(state.status==='ok')router.refresh()},[state.status,router]);return null}
function DayForm({lead,day,writable}:{lead:string;day:Trial['days'][number];writable:boolean}){
  const t=useTranslations('trialProgram');const [state,action,pending]=useActionState(recordTrialDay,initial);
  return <section className="admin-panel trial-day" data-trial-day={day.date}>
    <div className="admin-panel-body"><h3>{day.date}</h3>
      <p>{t('attendance')}: {day.present===null?t('unmarked'):day.present?t('present'):t('absent')}</p>
      {day.selfFeedback&&<p>{t('selfFeedback')} ({t(day.selfFeedback.respondent)}): {t(day.selfFeedback.liked?'liked':'notLiked')} · {day.selfFeedback.comment||'—'}</p>}
      {day.staffFeedback&&<p>{t('staffFeedback')}: {t(day.staffFeedback.liked?'liked':'notLiked')} · {day.staffFeedback.comment||'—'}</p>}
      {writable&&<form action={action} className="trial-form">
        <input type="hidden" name="lead" value={lead}/><input type="hidden" name="date" value={day.date}/>
        <label>{t('attendance')}<select name="present" className="admin-select" required defaultValue={day.present===null?'':day.present?'yes':'no'}><option value="" disabled>{t('choose')}</option><option value="yes">{t('present')}</option><option value="no">{t('absent')}</option></select></label>
        <label>{t('staffFeedback')}<select name="liked" className="admin-select" defaultValue=""><option value="">{t('noFeedback')}</option><option value="yes">{t('liked')}</option><option value="no">{t('notLiked')}</option></select></label>
        <label>{t('comment')}<textarea name="comment" className="admin-textarea" maxLength={500}/></label>
        <button type="submit" className="admin-mini-button" disabled={pending}>{t('saveDay')}</button>
      </form>}<Result state={state}/><Reload state={state}/>
    </div>
  </section>
}
export function LeadTrialProgram({lead,trial,classes,batches,canEnroll,classLabel,hasClassMatch}:{lead:string;trial:Trial|null;canEnroll:boolean;classLabel:string;hasClassMatch:boolean;classes:{id:string;name:string;year:number}[];batches:{id:string;name:string;classGroup:string;days:number[];start:string;end:string}[]}){
  const t=useTranslations('trialProgram');const locale=useLocale();const [classId,setClassId]=useState('');const [batchId,setBatchId]=useState('');
  const [from,setFrom]=useState(dhakaDay());const [picked,setPicked]=useState<string[]>([]);
  const batch=batches.find(b=>b.id===batchId);
  const latest=trialYearEnd(dhakaDay());
  const candidates=batch?trialBatchDates(batch.days,from,dhakaDay(),45):[];
  const [startState,start,pendingStart]=useActionState(startLeadTrial,initial);
  const [linkState,issue,pendingLink]=useActionState(issueTrialFeedbackLink,initial);
  const [decisionState,decide,pendingDecision]=useActionState(decideLeadTrial,initial);
  if(!trial)return <section className="admin-panel"><div className="admin-panel-body">
    <h2>{t('planTitle')}</h2><p className="admin-help">{t('chooseDays')}</p>
    <p className="notice-box trial-class-context">{t('visitorClass')}: <strong>{classLabel}</strong> · {hasClassMatch?t('severalClasses'):t('noClassMatch')}</p>
    {!batches.length&&<p className="admin-feedback error" role="status">{t('noLinkedBatch')} <Link href="/admin/batches">{t('openBatches')}</Link></p>}
    <form action={start} className="trial-form">
      <input type="hidden" name="lead" value={lead}/>
      <label>{t('classGroup')}<select name="classGroup" className="admin-select" required value={classId} onChange={event=>{setClassId(event.target.value);setBatchId('');setPicked([])}}>
        <option value="">{t('choose')}</option>{classes.filter(c=>batches.some(b=>b.classGroup===c.id)).map(c=><option key={c.id} value={c.id}>{c.name} · {c.year}</option>)}
      </select></label>
      <label>{t('regularBatch')}<select name="batch" className="admin-select" required value={batchId} onChange={event=>{setBatchId(event.target.value);setPicked([])}}>
        <option value="">{t('choose')}</option>{batches.filter(b=>b.classGroup===classId).map(b=><option key={b.id} value={b.id}>{classes.find(c=>c.id===b.classGroup)?.name} · {b.name}</option>)}
      </select></label>
      {batch&&<>
        <p className="admin-help">{t('batchHours',{start:batch.start,end:batch.end})}</p>
        <label>{t('startFrom')}<input type="date" className="admin-input" min={dhakaDay()} max={latest} required value={from} onChange={e=>{setFrom(e.target.value);setPicked([])}}/></label>
        <fieldset className="trial-batch-dates"><legend>{t('selectSessions',{count:formatNumber(picked.length,locale==='en'?'en':'bn'),max:formatNumber(MAX_TRIAL_DAYS,locale==='en'?'en':'bn')})}</legend>
          {candidates.map(date=><label key={date} className="admin-check"><input type="checkbox" name="day" value={date}
            checked={picked.includes(date)} disabled={!picked.includes(date)&&picked.length>=MAX_TRIAL_DAYS}
            onChange={event=>setPicked(current=>event.target.checked?[...current,date].sort():current.filter(day=>day!==date))}/>{date} · {batch.start}–{batch.end}</label>)}
        </fieldset>
        <p className="admin-help">{t('dateWindowHelp')}</p>
      </>}
      <button className="button button-navy" disabled={pendingStart||!batch||!picked.length}>{t('start')}</button>
    </form><Result state={startState}/><Reload state={startState}/>
  </div></section>;
  return <div className="trial-program" data-trial-status={trial.status}>
    <p className="notice-box">{t('status')}: {t(trial.status)} · {t('classGroup')}: {classes.find(group=>group.id===trial.classGroup)?.name||t('archivedClass')} · {t('regularBatch')}: {batches.find(b=>b.id===trial.batch)?.name||t('legacyTrial')} {trial.trialStart&&`· ${trial.trialStart}–${trial.trialEnd}`} · {t('trackingNote')}</p>
    {trial.days.map(day=><DayForm key={day.date} lead={lead} day={day} writable={trial.status==='active'}/>)}
    {trial.status==='active'&&<section className="admin-panel"><div className="admin-panel-body">
      <h3>{t('shareTitle')}</h3><p className="admin-help">{t('shareHelp')}</p>
      <form action={issue}><input type="hidden" name="lead" value={lead}/><input type="hidden" name="locale" value={locale}/><button type="submit" className="admin-mini-button" disabled={pendingLink}>{t('issueLink')}</button></form>
      {linkState.link&&<div className="admin-feedback"><strong>{t('shareOnce')}</strong> <a href={linkState.link} target="_blank" rel="noopener noreferrer">{linkState.link}</a> <button type="button" className="admin-mini-button" onClick={()=>void navigator.clipboard.writeText(new URL(linkState.link!,window.location.origin).href)}>{t('copyLink')}</button></div>}
      <Result state={linkState}/>
      <h3>{t('decisionTitle')}</h3><p>{t('decisionHelp')}</p>
      <form action={decide} className="trial-form"><input type="hidden" name="lead" value={lead}/>
        <label>{t('decision')}<select name="decision" className="admin-select" required defaultValue=""><option value="" disabled>{t('choose')}</option><option value="ready">{t('ready')}</option><option value="declined">{t('declined')}</option></select></label>
        <label>{t('reason')}<textarea name="reason" className="admin-textarea" maxLength={500}/></label>
        <button className="button button-navy" disabled={pendingDecision}>{t('confirmDecision')}</button></form><Result state={decisionState}/><Reload state={decisionState}/>
    </div></section>}
    {trial.status==='ready'&&<p className="notice-box">{t('enrollHelp')} {canEnroll?<Link className="button button-navy" href={`/admin/students?new=1&lead=${lead}`}>{t('enroll')}</Link>:t('enrollPermission')}</p>}
    {trial.status==='enrolled'&&trial.student&&<p><Link href={`/admin/students/${trial.student}`} className="admin-mini-button">{t('studentRecord')}</Link></p>}
  </div>
}
