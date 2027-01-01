'use client';
import {useRef,useState,useTransition} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {CalendarPlus,Eye,EyeOff,Plus,Trash2,Undo2} from 'lucide-react';
import {saveHomeCards} from '@/actions/home-cards';
import {formatNumber} from '@/lib/admin/format';
import {daysLeft,nearEvents,nextYearEvent,type HomeAdmission,type HomeCards,type HomeEvent,type HomeText} from '@/lib/content/home-season';
import {shortDate} from '@/components/admin/list-dates';
import {DayField} from '@/components/admin/popover';

/** Pages a button may open, offered by name; anything else is typed. */
const PAGES={ssc:'/courses?grade=ssc-model-test',hsc:'/courses?grade=hsc-model-test',courses:'/courses',admission:'/admission',trial:'/trial-class',notices:'/notices',results:'/results',gallery:'/gallery',contact:'/contact'} as const;
const PRESETS=['ssc','hsc','admissionTest','modelTest','program','own'] as const;
const LINKS:Record<typeof PRESETS[number],string>={ssc:PAGES.ssc,hsc:PAGES.hsc,admissionTest:PAGES.contact,modelTest:PAGES.courses,program:PAGES.notices,own:''};
type Row=HomeEvent&{key:number};

/** Bangla always, English folded: an empty English shows the Bangla words. */
function Words({label,value,max,hint,required,onChange}:{label:string;value:HomeText;max:number;hint?:string;required?:boolean;onChange:(value:HomeText)=>void}){
  const t=useTranslations('homeCards');
  return <div className="hc-words"><label>{label}<input className="admin-input" value={value.bn} maxLength={max} placeholder={hint} required={required} minLength={required?2:undefined} onChange={event=>onChange({...value,bn:event.target.value})}/></label>
    <label>{t('english')}<input className="admin-input" value={value.en} maxLength={max} onChange={event=>onChange({...value,en:event.target.value})}/></label></div>;
}
function LinkChoice({value,onChange,usual}:{value:string;onChange:(value:string)=>void;usual?:boolean}){
  const t=useTranslations('homeCards'),known=Object.entries(PAGES).find(([,href])=>href===value)?.[0],[own,setOwn]=useState(!!value&&!known);
  return <div className="hc-words"><label>{t('link')}<select className="admin-select" value={own?'other':known||''} onChange={event=>{const key=event.target.value;setOwn(key==='other');onChange(key==='other'?'https://':key?PAGES[key as keyof typeof PAGES]:'')}}>
      <option value="">{t(usual?'usualLink':'noLink')}</option>{Object.keys(PAGES).map(key=><option key={key} value={key}>{t(`pages.${key}`)}</option>)}<option value="other">{t('otherLink')}</option></select></label>
    {own&&<label>{t('address')}<input className="admin-input" value={value} maxLength={300} placeholder="https://" pattern="(/|https://).*" onChange={event=>onChange(event.target.value)}/></label>}</div>;
}

/** The countdowns and the admission card of the front page: add, change, hide, or bring back next year. */
export function HomeCardsForm({initial}:{initial:HomeCards}){
  const t=useTranslations('homeCards'),a=useTranslations('admin'),language=useLocale()==='en'?'en':'bn';
  const [rows,setRows]=useState<Row[]>(()=>initial.events.map((event,key)=>({...event,key}))),[admission,setAdmission]=useState(initial.admission),[open,setOpen]=useState(-1);
  const [gone,setGone]=useState<Row|null>(null),[answer,setAnswer]=useState<'ok'|'error'|''>(''),[busy,start]=useTransition(),next=useRef(initial.events.length);
  const change=(key:number,set:Partial<HomeEvent>)=>{setAnswer('');setRows(old=>old.map(row=>row.key===key?{...row,...set}:row))};
  const add=(event:HomeEvent)=>{const key=next.current++;setAnswer('');setRows(old=>[...old,{...event,key}]);setOpen(key)};
  const shown=new Set(nearEvents(rows.filter(row=>row.day)).map(row=>(row as HomeEvent&{left:number}&Row).key));
  const state=(row:Row):'hidden'|'noDay'|'over'|'shown'|'waits'=>!row.on?'hidden':!row.day?'noDay':daysLeft(row.day)<0?'over':shown.has(row.key)?'shown':'waits';
  const words=(key:typeof PRESETS[number]):HomeEvent=>({title:{bn:t(`preset.${key}.title`),en:''},day:'',text:{bn:key==='own'?'':t(`preset.${key}.text`),en:''},button:{bn:key==='own'?'':t(`preset.${key}.button`),en:''},link:LINKS[key],on:true});
  const save=()=>start(async()=>{
    const reply=await saveHomeCards({events:rows.map(({key:_,...event})=>event),admission}).catch(()=>({ok:false}));
    setAnswer(reply.ok?'ok':'error');if(reply.ok){setOpen(-1);setGone(null)}
  });
  const set=(value:Partial<HomeAdmission>)=>{setAnswer('');setAdmission(old=>({...old,...value}))};
  return <form className="hc" onSubmit={event=>{event.preventDefault();save()}} data-home-cards>
    <h2>{t('title')}</h2><p className="admin-help">{t('help')}</p>
    <ul>{rows.map(row=>{const now=state(row),left=row.day?daysLeft(row.day):0,editing=open===row.key||now==='noDay';return <li key={row.key} data-state={now} data-home-event>
      <div className="hc-row"><div><strong>{row.title.bn||t('untitled')}</strong>
          <span>{row.day&&`${shortDate(row.day,language,language)} · `}{now==='shown'||now==='waits'?left?t(`state.${now}`,{count:formatNumber(left,language)}):t('state.today'):t(`state.${now}`)}</span></div>
        <div className="hc-actions">
          {now==='over'&&<button type="button" className="button button-navy" onClick={()=>{change(row.key,nextYearEvent(row));setOpen(row.key)}} data-next-year><CalendarPlus size={16} aria-hidden="true"/>{t('nextYear')}</button>}
          <button type="button" className="admin-mini-button" aria-expanded={editing} onClick={()=>setOpen(editing?-1:row.key)} data-edit>{t(editing?'close':'edit')}</button>
          <button type="button" className="admin-mini-button" aria-pressed={!row.on} onClick={()=>change(row.key,{on:!row.on})}>{row.on?<EyeOff size={16} aria-hidden="true"/>:<Eye size={16} aria-hidden="true"/>}{t(row.on?'hide':'show')}</button>
          <button type="button" className="admin-mini-button" aria-label={t('remove',{name:row.title.bn})} title={t('remove',{name:row.title.bn})} onClick={()=>{setRows(old=>old.filter(one=>one.key!==row.key));setGone(row);setAnswer('')}} data-remove><Trash2 size={16} aria-hidden="true"/></button></div></div>
      {editing&&<div className="hc-fields">
        <Words label={t('name')} value={row.title} max={80} required onChange={title=>change(row.key,{title})}/>
        <label>{t('day')}<DayField name={`day-${row.key}`} value={row.day} placeholder={t('day')} clearLabel={t('clear')} digits={language} language={language} required onChange={day=>{if(day)change(row.key,{day})}}/></label>
        <Words label={t('before')} hint={t('beforeHint')} value={row.text} max={120} onChange={text=>change(row.key,{text})}/>
        <LinkChoice value={row.link} onChange={link=>change(row.key,{link})}/>
        {row.link&&<Words label={t('button')} value={row.button} max={40} required onChange={button=>change(row.key,{button})}/>}
      </div>}</li>})}</ul>
    {gone&&<p className="notice-box" role="status">{t('removed',{name:gone.title.bn})} <button type="button" className="admin-mini-button" onClick={()=>{setRows(old=>[...old,gone]);setGone(null)}}><Undo2 size={16} aria-hidden="true"/>{t('undo')}</button></p>}
    {rows.length<12&&<fieldset className="hc-add"><legend>{t('add')}</legend>{PRESETS.map(key=><button key={key} type="button" className="admin-mini-button" onClick={()=>add(words(key))} data-add={key}><Plus size={15} aria-hidden="true"/>{t(`preset.${key}.name`)}</button>)}</fieldset>}

    <h2>{t('admission.title')}</h2>
    <fieldset className="cw-who"><legend>{t('admission.when')}</legend>{(['auto','on','off'] as const).map(key=><label key={key}><input type="radio" name="admission-show" checked={admission.show===key} onChange={()=>set({show:key})}/>{t(`admission.${key}`)}</label>)}</fieldset>
    {admission.show!=='off'&&<details className="hc-more"><summary>{t('admission.words')}</summary><div className="hc-fields"><p className="admin-help">{t('admission.empty')}</p>
      <Words label={t('name')} value={admission.title} max={80} onChange={title=>set({title})}/>
      <Words label={t('admission.text')} value={admission.text} max={200} onChange={text=>set({text})}/>
      <Words label={t('button')} value={admission.button} max={40} onChange={button=>set({button})}/>
      <LinkChoice usual value={admission.link} onChange={link=>set({link})}/></div></details>}

    <div className="hc-save"><button className="button button-navy" disabled={busy}>{busy?a('saving'):a('save')}</button>
      {answer&&<p className={`admin-feedback ${answer==='ok'?'success':'error'}`} role="status">{t(answer==='ok'?'saved':'failed')}</p>}</div>
  </form>;
}
