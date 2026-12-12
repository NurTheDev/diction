'use client';
import {useActionState,useEffect,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {useRouter} from '@/i18n/navigation';
import {startLeadTrial,recordTrialDay,issueTrialFeedbackLink,decideLeadTrial,type TrialState} from '@/actions/lead-trial';
import {Link} from '@/i18n/navigation';
import {MAX_TRIAL_DAYS} from '@/lib/leads/trial-program-rules';
import {formatNumber} from '@/lib/admin/format';

const initial:TrialState={status:'idle'};
type Feedback={liked:boolean;comment:string;respondent:string;at:string};
type Trial={status:string;classGroup:string;days:{date:string;present:boolean|null;staffFeedback:Feedback|null;selfFeedback:Feedback|null}[];student:string|null};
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
export function LeadTrialProgram({lead,trial,classes,canEnroll,classLabel,hasClassMatch}:{lead:string;trial:Trial|null;canEnroll:boolean;classLabel:string;hasClassMatch:boolean;classes:{id:string;name:string;year:number}[]}){
  const t=useTranslations('trialProgram');const locale=useLocale();const [count,setCount]=useState(0);
  const [startState,start,pendingStart]=useActionState(startLeadTrial,initial);
  const [linkState,issue,pendingLink]=useActionState(issueTrialFeedbackLink,initial);
  const [decisionState,decide,pendingDecision]=useActionState(decideLeadTrial,initial);
  if(!trial)return <section className="admin-panel"><div className="admin-panel-body">
    <h2>{t('planTitle')}</h2><p className="admin-help">{t('chooseDays')}</p>
    <p className="notice-box trial-class-context">{t('visitorClass')}: <strong>{classLabel}</strong> · {classes.length===1&&hasClassMatch?t('usingClass',{name:classes[0].name}):hasClassMatch?t('severalClasses'):t('noClassMatch')}</p>
    <form action={start} className="trial-form">
      <input type="hidden" name="lead" value={lead}/>
      {classes.length===1&&hasClassMatch?<input type="hidden" name="classGroup" value={classes[0].id}/>:
        <label>{t('classGroup')}<select name="classGroup" className="admin-select" required defaultValue=""><option value="" disabled>{t('choose')}</option>{classes.map(group=><option key={group.id} value={group.id}>{group.name} · {group.year}</option>)}</select></label>}
      <label>{t('duration')}<input type="number" className="admin-input" min={1} max={MAX_TRIAL_DAYS} step={1} required value={count||''} onChange={e=>setCount(Number(e.target.value)||0)}/><small className="admin-help">{t('durationHelp',{max:formatNumber(MAX_TRIAL_DAYS,locale==='en'?'en':'bn')})}</small></label>
      {Array.from({length:Math.min(MAX_TRIAL_DAYS,Math.max(0,count))},(_,i)=><label key={i}>{t('dayNumber',{number:formatNumber(i+1,locale==='en'?'en':'bn')})}<input type="date" className="admin-input" name="day" required/></label>)}
      <button className="button button-navy" disabled={pendingStart||!classes.length||count<1||count>MAX_TRIAL_DAYS}>{t('start')}</button>
    </form><Result state={startState}/><Reload state={startState}/>
  </div></section>;
  return <div className="trial-program" data-trial-status={trial.status}>
    <p className="notice-box">{t('status')}: {t(trial.status)} · {t('classGroup')}: {classes.find(group=>group.id===trial.classGroup)?.name||t('archivedClass')} · {t('trackingNote')}</p>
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
