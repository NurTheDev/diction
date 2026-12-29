'use client';
import {useActionState,useEffect} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from '@/i18n/navigation';
import {saveAbsentCall,type CallState} from '@/actions/center-attendance';
import {phoneContactLinks} from '@/lib/center/phone';
import {formatDate,formatTime} from '@/lib/admin/format';
import type {AbsentCall} from '@/lib/attendance/absent-calls';
const idle:CallState={status:'idle'};
function Row({row,classId,day,section,locale}:{row:AbsentCall;classId:string;day:string;section:'admin'|'teacher';locale:string}){
  const t=useTranslations('attendance.calls'),a=useTranslations('attendance'),router=useRouter();
  const [state,action,pending]=useActionState(saveAbsentCall,idle);
  useEffect(()=>{if(state.status==='ok')router.refresh()},[state,router]);
  const dial=phoneContactLinks(row.phone);
  return <li data-absent-call={row.id} className="roll-call-card">
    <div><strong>{row.roll&&`${row.roll} · `}{(locale==='en'&&row.name.en)||row.name.bn}</strong>
      {row.outcome&&<small>{t(row.outcome)} · {row.by||t('unknown')} · {row.at?`${formatDate(row.at,locale==='bn'?'bn':'en',locale==='bn'?'bn':'en')} ${formatTime(row.at,locale==='bn'?'bn':'en',locale==='bn'?'bn':'en')}`:''}</small>}
    </div>
    {row.leave&&<span data-absent-told>{a('toldLeave',{reason:a(`reason.${row.leave.reason}`)})}{row.leave.note&&`, ${row.leave.note}`} · {t('told')}</span>}
    {row.leave?null:dial?<a href={dial.tel} className="admin-mini-button" data-absent-dial>{t('call')}</a>:<span>{t('noPhone')}</span>}
    {!row.leave&&<form action={action} className="roll-call-outcomes">
      <input type="hidden" name="classId" value={classId}/><input type="hidden" name="studentId" value={row.id}/>
      <input type="hidden" name="day" value={day}/><input type="hidden" name="section" value={section}/>
      <button name="outcome" value="called" type="submit" disabled={pending} aria-pressed={row.outcome==='called'}>{t('called')}</button>
      <button name="outcome" value="no_answer" type="submit" disabled={pending} aria-pressed={row.outcome==='no_answer'}>{t('no_answer')}</button>
    </form>}
    {state.status==='error'&&<span role="alert">{t(state.code==='UNAUTHORIZED'?'unauthorized':state.code==='CONFLICT'?'conflict':'saveFailed')}</span>}
  </li>;
}
export function AbsentCallList({rows,classId,day,section,locale}:{rows:AbsentCall[];classId:string;day:string;section:'admin'|'teacher';locale:string}){
  const t=useTranslations('attendance.calls');
  return <section data-absent-call-list className="roll-call-list"><h2>{t('title',{count:rows.length})}</h2>
    <p>{t('help')}</p>{rows.length?<ol>{rows.map(row=><Row key={row.id} row={row} classId={classId} day={day} section={section} locale={locale}/>)}</ol>:<p>{t('none')}</p>}
  </section>;
}
