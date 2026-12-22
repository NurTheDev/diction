'use client';
import {useActionState} from 'react';
import {useTranslations} from 'next-intl';
import {saveTrialMark,type RollState} from '@/actions/center-attendance';
import {formatNumber} from '@/lib/admin/format';
import type {TrialRollRow} from '@/lib/leads/trial-roll';

type Common={classId:string;day:string;section:'admin'|'teacher';editable:boolean;locale:string};

/** Visitors on a free trial, above the normal roll. They are never counted in it. */
export function TrialRoll({rows,...common}:Common&{rows:TrialRollRow[]}){
  const t=useTranslations('attendance');
  if(!rows.length)return null;
  return <section className="trial-roll" data-trial-roll>
    <h2>{t('trial.title',{count:formatNumber(rows.length,common.locale==='en'?'en':'bn')})}</h2>
    <p className="roll-note">{t('trial.help')}</p>
    <ul className="roll-list">{rows.map(row=><TrialRow key={row.id} row={row} {...common}/>)}</ul>
  </section>;
}
function TrialRow({row,classId,day,section,editable,locale}:Common&{row:TrialRollRow}){
  const t=useTranslations('attendance'),n=(value:number)=>formatNumber(value,locale==='en'?'en':'bn');
  const [state,action,pending]=useActionState(saveTrialMark,{status:'idle'} as RollState);
  return <li className="roll-row" data-trial-row={row.id}>
    <span className="roll-name">{row.name} <span className="admin-badge pending">{row.dayNumber?t('trial.day',{day:n(row.dayNumber),total:n(row.total)}):t('trial.badge')}</span></span>
    <form action={action} className="roll-choices">
      <input type="hidden" name="trialId" value={row.id}/><input type="hidden" name="classId" value={classId}/>
      <input type="hidden" name="day" value={day}/><input type="hidden" name="section" value={section}/>
      {([true,false] as const).map(present=><button key={String(present)} name="present" value={present?'yes':'no'} disabled={!editable||pending}
        aria-pressed={row.mark===present} className={`trial-mark trial-${present?'present':'absent'}`}>{t(present?'present':'absent')}</button>)}
    </form>
    {state.status!=='idle'&&!pending&&<span role="status" className={state.status==='ok'?'trial-saved':'trial-saved error'}>{t(state.status==='ok'?'trial.saved':'trial.failed')}</span>}
  </li>;
}
