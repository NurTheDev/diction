'use client';
import {useActionState,useId,useRef,useState} from 'react';
import {useTranslations} from 'next-intl';
import {Link,useRouter} from '@/i18n/navigation';
import {recordTrialDay,issueTrialFeedbackLink,reopenLeadTrial,type TrialState} from '@/actions/lead-trial';
import {isOpenTrial} from '@/lib/leads/trial-program-rules';
import type {Digits} from '@/lib/admin/format';
import {NotInterestedDialog} from './lead-handoff';
import {dayHeaders,shortDate,type Language} from '@/components/admin/list-dates';
import {TrialReload,TrialResult} from './trial-result';

const initial:TrialState={status:'idle'};
type Feedback={liked:boolean;comment:string;respondent:string};
type Day={date:string;present:boolean|null;staffFeedback:Feedback|null;selfFeedback:Feedback|null};
type Trial={status:string;days:Day[];student:string|null;time:string};
type Common={lead:string;today:string;digits:Digits;language:Language};

/** One class date, one line. Every button saves by itself; there is no separate Save. */
function DayRow({lead,day,writable,today,digits,language}:Common&{day:Day;writable:boolean}){
  const t=useTranslations('trialProgram');
  const [state,action,pending]=useActionState(recordTrialDay,initial);
  const [comment,setComment]=useState(day.staffFeedback?.comment||'');
  const [needsWhy,setNeedsWhy]=useState(false);
  const box=useRef<HTMLInputElement>(null),form=useId();
  const open=writable&&day.date<=today&&!pending,liked=day.staffFeedback?.liked;
  const date=`${dayHeaders(language)[new Date(`${day.date}T00:00:00Z`).getUTCDay()]} · ${shortDate(day.date,digits,language)}`;
  return <tr data-trial-day={day.date}>
    <td data-label={t('date')}><strong>{date}</strong>{day.date===today&&<> <span className="admin-badge pending">{t('today')}</span></>}</td>
    <td data-label={t('attendance')}><form action={action} className="trial-taps">
      <input type="hidden" name="lead" value={lead}/><input type="hidden" name="date" value={day.date}/>
      {([true,false] as const).map(value=><button key={String(value)} name="present" value={value?'yes':'no'} disabled={!open} aria-pressed={day.present===value}
        className={`trial-mark trial-${value?'present':'absent'}`}>{t(value?'present':'absent')}</button>)}
    </form></td>
    <td data-label={t('staffFeedback')}><form id={form} action={action} className="trial-taps" onSubmit={event=>{
        const no=((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value==='no',short=no&&comment.trim().length<3;
        setNeedsWhy(short);if(short){event.preventDefault();box.current?.focus()}}}>
      <input type="hidden" name="lead" value={lead}/><input type="hidden" name="date" value={day.date}/><input type="hidden" name="present" value="yes"/>
      {([true,false] as const).map(value=><button key={String(value)} name="liked" value={value?'yes':'no'} disabled={!open||!day.present} aria-pressed={liked===value}
        className={`trial-mark trial-${value?'present':'absent'}`}>{t(value?'liked':'notLiked')}</button>)}
    </form></td>
    <td data-label={t('commentShort')}>
      <input ref={box} form={form} name="comment" className="admin-input" maxLength={500} aria-label={t('comment')} aria-invalid={needsWhy||undefined} disabled={!open||!day.present}
        placeholder={needsWhy?t('whyNot'):t('commentShort')} value={comment} onChange={event=>setComment(event.target.value)}
        onKeyDown={event=>{if(event.key==='Enter'&&liked===undefined)event.preventDefault()}}
        onBlur={event=>{if(liked!==undefined&&comment.trim()!==(day.staffFeedback?.comment||''))
          event.target.form?.requestSubmit(event.target.form.querySelector<HTMLButtonElement>(`button[value="${liked?'yes':'no'}"]`))}}/>
      {day.selfFeedback&&<small className="trial-family">{t(day.selfFeedback.respondent)}: {t(day.selfFeedback.liked?'liked':'notLiked')}{day.selfFeedback.comment&&` · ${day.selfFeedback.comment}`}</small>}
      <TrialResult state={state}/><TrialReload state={state}/>
    </td>
  </tr>;
}

export function LeadTrialProgram({trial,className,batchName,canEnroll,whatsapp,...common}:Common&{trial:Trial;whatsapp:string;canEnroll:boolean;className:string;batchName:string}){
  const t=useTranslations('trialProgram');const router=useRouter();
  const [linkState,issue,pendingLink]=useActionState(issueTrialFeedbackLink,initial);
  const [reopenState,reopen,pendingReopen]=useActionState(reopenLeadTrial,initial);
  const {lead,language}=common,open=isOpenTrial(trial.status);
  const last=[...trial.days].reverse().find(day=>day.present),disliked=(last?.selfFeedback??last?.staffFeedback)?.liked===false;
  return <div className="trial-program" data-trial-status={trial.status}>
    <section className="admin-panel"><div className="admin-panel-body trial-top">
      <p><span className="admin-badge pending">{t(open?'active':trial.status)}</span> <strong>{className}</strong>{batchName&&` · ${batchName}`}{trial.time&&` · ${trial.time}`}</p>
      {open&&<div className="trial-decide">
        {canEnroll?<Link className="button button-navy" href={`/admin/students?new=1&lead=${lead}`} data-trial-admit>{t('enroll')}</Link>:<p className="admin-help">{t('enrollPermission')}</p>}
        {whatsapp&&<a className="admin-mini-button" href={whatsapp} target="_blank" rel="noopener noreferrer" title={t('whatsappHelp')} data-trial-whatsapp>{t('whatsapp')}</a>}
        <NotInterestedDialog leadId={lead} language={language} onDone={()=>router.refresh()}/>
      </div>}
      {trial.status==='declined'&&<form action={reopen}><input type="hidden" name="lead" value={lead}/>
        <button className="button button-navy" disabled={pendingReopen} data-trial-reopen>{t('reopen')}</button> <small className="admin-help">{t('reopenHelp')}</small>
        <TrialResult state={reopenState}/><TrialReload state={reopenState}/></form>}
      {trial.status==='enrolled'&&trial.student&&<Link href={`/admin/students/${trial.student}`} className="admin-mini-button">{t('studentRecord')}</Link>}
      {open&&disliked&&<p className="notice-box trial-warn" role="note">{t('lastDisliked')}</p>}
    </div></section>
    <section className="admin-panel"><div className="admin-table-wrap"><table className="admin-table admin-responsive-table trial-table">
      <thead><tr><th>{t('date')}</th><th>{t('attendance')}</th><th>{t('staffFeedback')}</th><th>{t('commentShort')}</th></tr></thead>
      <tbody>{trial.days.map(day=><DayRow key={day.date} day={day} writable={open} {...common}/>)}</tbody>
    </table></div></section>
    {open&&<details className="admin-panel trial-more"><summary>{t('more')}</summary><div className="admin-panel-body">
      <h3>{t('shareTitle')}</h3><p className="admin-help">{t('shareHelp')}</p>
      <form action={issue}><input type="hidden" name="lead" value={lead}/><input type="hidden" name="locale" value={language}/><button type="submit" className="admin-mini-button" disabled={pendingLink}>{t('issueLink')}</button></form>
      {linkState.link&&<div className="admin-feedback"><strong>{t('shareOnce')}</strong> <a href={linkState.link} target="_blank" rel="noopener noreferrer">{linkState.link}</a> <button type="button" className="admin-mini-button" onClick={()=>void navigator.clipboard.writeText(new URL(linkState.link!,window.location.origin).href)}>{t('copyLink')}</button></div>}
      <TrialResult state={linkState}/>
    </div></details>}
  </div>;
}
