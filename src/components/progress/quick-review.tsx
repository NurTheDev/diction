'use client';
import {useState,type ReactNode} from 'react';
import {useFormStatus} from 'react-dom';
import {useTranslations} from 'next-intl';
import {writeClassProgress} from '@/actions/center-progress';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {AREA_KEYS,type Area,type Ratings} from '@/lib/progress/rules';

export type QuickRow={id:string;name:string;roll:string;revision:number;ratings:Ratings;last:Ratings|null;status:'published'|'draft'|'notStarted';
  facts:string[];change:ReactNode;care:boolean;detail:string};

/** The whole class in one table: attendance, exams and homework are already in it, four taps a student are left. */
export function QuickReview({rows,labels,hidden,publish,digits}:{rows:QuickRow[];labels:string[];hidden:Record<string,string>;publish:boolean;digits:Digits}){
  const t=useTranslations('progress'),q=useTranslations('progress.quick');
  const [ratings,setRatings]=useState<Record<string,Ratings>>(()=>Object.fromEntries(rows.map(row=>[row.id,row.ratings])));
  const set=(id:string,key:Area,value:string)=>setRatings(current=>({...current,[id]:{...current[id],[key]:value?Number(value):null}}));
  /** Fills only the empty boxes: a rating somebody chose is never overwritten by a shortcut. */
  const fill=(from:(row:QuickRow)=>Ratings|null)=>setRatings(current=>Object.fromEntries(rows.map(row=>{const give=from(row),own=current[row.id];
    return [row.id,Object.fromEntries(AREA_KEYS.map(key=>[key,own[key]??give?.[key]??null])) as Ratings]})));
  const done=rows.filter(row=>AREA_KEYS.every(key=>ratings[row.id][key]!==null)).length,left=rows.length-done;
  return <form action={writeClassProgress} className="qr" data-quick-review>
    {Object.entries(hidden).map(([name,value])=><input key={name} type="hidden" name={name} value={value}/>)}
    <div className="qr-tools">
      <label>{q('fillAll')}<select className="admin-select" value="" onChange={event=>{const value=Number(event.target.value);if(value)fill(()=>({homework:value,focus:value,behavior:value,writing:value}))}} data-quick-all>
        <option value="">{q('choose')}</option>{labels.map((label,index)=><option key={index} value={index+1}>{label}</option>)}</select></label>
      {rows.some(row=>row.last)&&<button type="button" className="admin-mini-button" onClick={()=>fill(row=>row.last)} data-quick-last>{q('fromLast')}</button>}
      <small>{q('onlyEmpty')}</small>
    </div>
    <ul className="qr-rows">{rows.map(row=><li key={row.id} data-quick-row={row.id} data-care={row.care||undefined}>
      <div className="qr-who"><strong>{row.roll&&<small>{row.roll}</small>} {row.name}</strong><p>{row.facts.join(' · ')} {row.change}</p></div>
      <input type="hidden" name={`revision:${row.id}`} value={row.revision}/>
      <div className="qr-rate">{AREA_KEYS.map(key=><label key={key}>{t(key)}
        <select className="admin-select" name={`${key}:${row.id}`} value={ratings[row.id][key]??''} onChange={event=>set(row.id,key,event.target.value)}>
          <option value="">—</option>{labels.map((label,index)=><option key={index} value={index+1}>{label}</option>)}</select></label>)}</div>
      <div className="qr-end"><span className="progress-status">{t(row.status)}</span><a className="text-link" href={row.detail}>{q('comment')}</a></div>
    </li>)}</ul>
    <Foot publish={publish} ready={done>0} left={left} words={left?q('left',{count:formatNumber(left,digits)}):q('ready')}/>
  </form>;
}
function Foot({publish,ready,left,words}:{publish:boolean;ready:boolean;left:number;words:string}){
  const q=useTranslations('progress.quick'),{pending}=useFormStatus();
  return <div className="qr-foot"><span data-quick-left={left}>{words}</span>
    <button type="submit" className={publish?'admin-mini-button':'button button-navy'} name="operation" value="save" disabled={pending} data-quick-save>{q('save')}</button>
    {publish&&<button type="submit" className="button button-navy" name="operation" value="publish" disabled={pending||!ready} data-quick-publish>{q('publish')}</button>}
  </div>;
}
