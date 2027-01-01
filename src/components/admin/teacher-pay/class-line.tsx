import {getTranslations} from 'next-intl/server';
import {ChevronDown,Clock} from 'lucide-react';
import {decideClassAction,markClassAction,saveClassAction,voidClassAction} from '@/actions/teacher-pay';
import {formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import {writeTime} from '@/lib/routine/sheet-grid';
import {dayHeading,dayWord,type Language} from '@/lib/routine/time';
import {clockAt,type BoardRow} from '@/lib/teacher-pay/data';
import {dhakaDay} from '@/lib/admin/today';

export const timeWord=(clock:string,digits:Digits)=>clock?formatDigits(writeTime(clock),digits):'';
/** One class: what was planned, what happened, what it is worth, and everything about it open to correction. */
export async function ClassLine({item,day,write,back,digits,language,currency,showDay=false}:{item:BoardRow;day:string;write:boolean;back:string;digits:Digits;language:Language;currency:string;showDay?:boolean}){
  const t=await getTranslations('teacherPay'),{row,planned}=item,n=(value:number)=>formatNumber(value,digits),taka=(value:number)=>`${currency}${n(value)}`;
  const time=(clock:string)=>timeWord(clock,digits),today=day===dhakaDay(),judged=row?.judged,flags=(judged?.flags||[]).filter(flag=>flag!=='noStart');
  const began=!!row?.startedAt,ended=!!row?.endedAt,waits=!!row&&judged?.pay===null&&!flags.includes('running')&&(began||flags.length>0),locked=!!row?.payment;
  const same=<><input type="hidden" name="back" value={back}/><input type="hidden" name="teacher" value={item.teacher}/><input type="hidden" name="day" value={day}/><input type="hidden" name="planned" value={item.start}/>{row&&<input type="hidden" name="id" value={row.id}/>}</>;
  const mark=(act:'start'|'end'|'absent',main:boolean)=><form action={markClassAction}>{same}<input type="hidden" name="act" value={act}/><button type="submit" className={main?'button button-navy':'admin-mini-button'} data-mark={act}>{t(`mark.${act}`)}</button></form>;
  return <li className="tp-line" data-class-line={`${item.teacher}~${item.start}`} data-waits={waits||undefined} data-paid={locked||undefined}>
    <div className="tp-line-main">
      <div className="tp-when"><strong>{time(item.start)}{item.end&&` – ${time(item.end)}`}</strong>{showDay&&<span>{dayHeading(day,digits,language)}</span>}</div>
      <div className="tp-what"><strong>{showDay?(row?.className||planned?.className||t('extraClass')):item.teacherName}</strong>
        <span>{[showDay?'':row?.className||planned?.className||t('extraClass'),row?.subject||planned?.subject].filter(Boolean).join(' · ')}</span></div>
      <div className="tp-real">
        {row?.absent?<b className="admin-badge rejected">{t('absent')}</b>:began?<span data-real><Clock size={14} aria-hidden="true"/>{time(row.startedAt)} – {ended?time(row.endedAt):'…'}{ended&&<> · {t('taught',{n:n(judged!.taught)})}</>}</span>
          :<span className="tp-quiet">{t('notStarted')}</span>}
        {flags.map(flag=><b key={flag} className={`admin-badge ${flag==='running'?'':'pending'}`} data-flag={flag}>{flag==='late'?t('flag.late',{n:n(judged!.late)}):flag==='short'?t('flag.short',{n:n(judged!.taught),m:n(judged!.planned)}):t(`flag.${flag}`)}</b>)}
      </div>
      <div className="tp-pay">{locked?<><strong>{taka(row.judged.pay||0)}</strong><small>{t('paid')}</small></>:judged&&judged.pay!==null?<strong data-pay={judged.pay}>{taka(judged.pay)}</strong>:waits?<small className="tp-wait">{t('waiting')}</small>:null}</div>
    </div>
    {write&&!locked&&<div className="tp-buttons">
      {!row?.absent&&!began&&today&&mark('start',true)}
      {began&&!ended&&today&&mark('end',true)}
      {!row?.absent&&!began&&mark('absent',false)}
      {waits&&row&&(['full','half','none'] as const).map(part=><form key={part} action={decideClassAction}>{same}<input type="hidden" name="part" value={part}/>
        <button type="submit" className="admin-mini-button" data-decide={part}>{t(`decide.${part}`)}{judged!.full!==null&&` ${taka(part==='full'?judged!.full:part==='half'?Math.round(judged!.full/2):0)}`}</button></form>)}
    </div>}
    {write&&<details className="tp-edit"><summary data-edit-class>{t('edit')}<ChevronDown size={14} aria-hidden="true"/></summary>
      {locked?<p>{t('lockedHelp')}</p>:<form action={saveClassAction} className="tp-form">{same}{(row?.extra||!row&&!planned)&&<input type="hidden" name="extra" value="1"/>}
        {row?.extra&&<label>{t('field.label')}<input className="admin-input" name="label" maxLength={200} defaultValue={row.className}/></label>}
        <label>{t('field.start')}<input className="admin-input" name="start" required defaultValue={time(item.start)}/></label>
        <label>{t('field.end')}<input className="admin-input" name="end" defaultValue={time(item.end)}/></label>
        <label>{t('field.startedAt')}<input className="admin-input" name="startedAt" defaultValue={time(row?.startedAt||'')} placeholder={time('16:05')}/></label>
        <label>{t('field.endedAt')}<input className="admin-input" name="endedAt" defaultValue={time(row?.endedAt||'')} placeholder={time('16:50')}/></label>
        <label>{t('field.pay')}<input className="admin-input" name="pay" inputMode="numeric" defaultValue={row?.decided===null||row?.decided===undefined?'':formatDigits(String(row.decided),digits)} placeholder={t('byRules')}/></label>
        <label>{t('field.note')}<input className="admin-input" name="note" maxLength={300} defaultValue={row?.note}/></label>
        <label className="tp-check"><input type="checkbox" name="absent" defaultChecked={row?.absent}/>{t('absent')}</label>
        <button type="submit" className="button button-navy">{t('save')}</button></form>}
      {row&&<p className="tp-quiet">{[['startedAt',row.startScan],['endedAt',row.endScan]].map(([field,scan])=>scan&&typeof scan==='object'?`${t(`field.${field as 'startedAt'}`)}: ${t(`via.${scan.via}`)}${scan.wifi===null?'':` · ${t(scan.wifi?'wifiYes':'wifiNo')}`}${scan.metres===null?'':` · ${t('metres',{n:n(scan.metres)})}`}`:'').filter(Boolean).join(' | ')}</p>}
      {!!row?.changes.length&&<ul className="tp-changes">{row.changes.map((entry,at)=><li key={at}>{dayWord(entry.at.slice(0,10),digits,language)} {time(clockAt(new Date(entry.at)))} · {entry.byName} · {t(`field.${entry.field as 'pay'}`)}: {(['from','to'] as const).map(side=>/^\d\d:\d\d$/.test(entry[side])?time(entry[side]):entry.field==='absent'?t(entry[side]?'yes':'no'):formatDigits(entry[side],digits)||'—').join(' → ')}</li>)}</ul>}
      {row&&!locked&&<form action={voidClassAction} className="tp-inline">{same}<input className="admin-input" name="reason" required maxLength={500} placeholder={t('voidWhy')} aria-label={t('voidWhy')}/><button type="submit" className="admin-mini-button">{t('void')}</button></form>}
    </details>}
  </li>;
}
