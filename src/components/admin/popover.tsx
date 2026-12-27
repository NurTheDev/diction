'use client';
/**
 * The reference list's two floating surfaces: a small popover anchored to whatever opened it, and a
 * calendar that is NOT the browser's date box.
 *
 * The native `type="date"` input paints mm/dd/yyyy in some locales and a spinner in others, so a
 * follow-up promised for a Dhaka day can be read back as a different day than the one that was picked.
 * The calendar here is ours: it names its months and its weekday headers through `Intl` in the
 * account's language — no hardcoded Bangla anywhere in src/ — reads a picked day back as dd/mm/yyyy in
 * the operator's digits or as "15 Nov 2026", opens on Dhaka's own month and rings Dhaka's own today, and
 * closes on Escape or a click outside.
 */
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {dhakaDay} from '@/lib/admin/today';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {CalendarDays} from 'lucide-react';
import {useLocale,useTranslations} from 'next-intl';
import {dateDigits,dayHeaders,monthWord,readDay,shortDate,typedDay,withSlash,type Language} from './list-dates';
/**
 * The digits a date is read in. A Bangla screen uses the digits the operator chose; an English screen
 * uses English digits, because that is what the rest of an English date already does — `shortDate`
 * writes "15 Nov 2026" there whatever the account's digit setting says. Without this the calendar head
 * announced "November 2026" in Bangla digits over cells that read back in English ones.
 */
export function useOutsideClose(onClose:()=>void){
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const down=(event:MouseEvent)=>{if(ref.current&&!ref.current.contains(event.target as Node))onClose()};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape')onClose()};
    document.addEventListener('mousedown',down);document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('mousedown',down);document.removeEventListener('keydown',key)};
  },[onClose]);
  return ref;
}

/**
 * A labelled anchor button and the surface it opens. One tap in, one tap (or Escape) out.
 *
 * The surface is `position:fixed` and placed from the anchor's own rectangle, for two reasons that a
 * list row makes unavoidable: an `overflow:auto` table wrap clips an absolutely positioned child (the
 * last row's menu would be cut off), and a menu in the last column would hang past the viewport. Fixed
 * positioning escapes the wrap's clipping, the placement keeps the surface inside the window, it flips
 * upwards when there is no room below, and on a phone the stylesheet turns it into a bottom sheet
 * instead — so `place()` sets no inline box at all under 761px.
 *
 * It is shown in the browser's top layer (`showPopover`), because `z-index` alone was not enough: a
 * scrolling row under the panel swallowed the clicks of the calendar's last week. The element stays where
 * it is in the document, so the outside-click test, the form and the label around it work as before.
 */
export function Popover({label,className='',bodyClass='',children,title}:{label:ReactNode;className?:string;bodyClass?:string;children:ReactNode|((close:()=>void)=>ReactNode);title?:string}){
  const [open,setOpen]=useState(false);
  const anchor=useRef<HTMLButtonElement>(null);
  const surface=useRef<HTMLDivElement>(null);
  const [box,setBox]=useState<{top:number;left:number}|null>(null);
  const ref=useOutsideClose(()=>setOpen(false));
  useEffect(()=>{
    if(!open)return;
    if(!surface.current?.matches(':popover-open'))surface.current?.showPopover?.();
    /* Placed from the anchor's rectangle and then corrected against the surface's OWN measured size.
       A guessed height is what leaves a tall calendar or a six-item menu hanging past the fold, and a
       fixed box below the fold is on screen but unreachable: nothing can scroll it into view. So the
       surface is measured, flipped upwards only when it does not fit below and fits better above, and
       clamped inside the window either way — pinned to the edge, over the anchor if it must, rather
       than off the screen. The upward flip moves `top` and never uses a transform, because a transformed
       box becomes the containing block of anything fixed inside it: the calendar opens from inside a
       menu, and a transform on the menu would place the calendar against the menu instead of the window
       and drop it off the screen. */
    const place=()=>{
      if(window.innerWidth<=760){setBox(null);return}
      const rect=anchor.current?.getBoundingClientRect();
      if(!rect)return;
      const gap=6,edge=8;
      const wide=surface.current?.offsetWidth||Math.min(330,window.innerWidth-2*edge);
      const tall=surface.current?.offsetHeight||280;
      const below=window.innerHeight-rect.bottom-gap-edge;
      const above=rect.top-gap-edge;
      const up=tall>below&&above>below;
      const top=up
        ?Math.max(edge,rect.top-gap-tall)
        :Math.min(rect.bottom+gap,Math.max(edge,window.innerHeight-edge-tall));
      const left=Math.max(edge,Math.min(rect.left,window.innerWidth-wide-edge));
      setBox(previous=>previous&&previous.top===top&&previous.left===left?previous:{top,left});
    };
    place();
    const frame=requestAnimationFrame(place);
    /* Menu forms can grow after opening (validation hints, month pickers, translated copy).
       Reposition when the actual surface changes size, not only when the viewport scrolls. */
    const observer=new ResizeObserver(place);
    if(surface.current)observer.observe(surface.current);
    window.addEventListener('scroll',place,true);window.addEventListener('resize',place);
    return()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('scroll',place,true);window.removeEventListener('resize',place)};
  },[open]);
  return <div className={`pop ${className}`} ref={ref}>
    <button type="button" className="pop-anchor" ref={anchor} aria-expanded={open} aria-label={title} title={title} onClick={()=>setOpen(value=>!value)}>{label}</button>
    {open&&<div popover="manual" className={`pop-body ${bodyClass}`} ref={surface} style={box?{top:box.top,left:box.left}:undefined}>
      {typeof children==='function'?children(()=>setOpen(false)):children}</div>}
  </div>;
}

/** The calendar popover: month grid, today ringed, `‹ ›` for the months, one tap picks a day. */
export function DatePopover({onPick,digits,language,label,min,max,start,title}:{onPick:(iso:string)=>void;digits:Digits;language:Language;label:ReactNode;/** The first and the last day that may be picked. */min?:string;max?:string;/** The day already chosen: its month opens first. */start?:string;title?:string}){
  /* Dhaka's own day, not the machine's: the operator's midnight is six hours ahead of UTC, so a calendar
     built from `new Date()` rings yesterday's date for six hours every evening — and near a month's end
     it opens on the wrong month. `dhakaDay` is what the rule layer stores a follow-up with, so the
     calendar and the record agree about when "today" is. */
  const today=dhakaDay();
  const todayYear=Number(today.slice(0,4)),todayMonth=Number(today.slice(5,7)),todayDay=Number(today.slice(8,10));
  const [cursor,setCursor]=useState(start?{year:Number(start.slice(0,4)),month:Number(start.slice(5,7))}:{year:todayYear,month:todayMonth});
  const first=new Date(Date.UTC(cursor.year,cursor.month-1,1)).getUTCDay();
  const length=new Date(Date.UTC(cursor.year,cursor.month,0)).getUTCDate();
  const iso=(day:number)=>`${cursor.year}-${String(cursor.month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  const back=()=>setCursor(c=>c.month===1?{year:c.year-1,month:12}:{year:c.year,month:c.month-1});
  const forward=()=>setCursor(c=>c.month===12?{year:c.year+1,month:1}:{year:c.year,month:c.month+1});
  return <Popover label={label} title={title} className="pop-date" bodyClass="pop-calendar">
    {close=><>
      <div className="pop-cal-head">
        <button type="button" onClick={back} data-cal-back="" aria-label="‹">‹</button>
        <strong data-cal-month="">{monthWord(cursor.year,cursor.month,digits,language)}</strong>
        <button type="button" onClick={forward} data-cal-forward="" aria-label="›">›</button>
      </div>
      <div className="pop-cal-grid" role="grid">
        {dayHeaders(language).map((head,index)=><span key={`${head}${index}`} className="pop-cal-dayhead" role="columnheader">{head}</span>)}
        {Array.from({length:first},(_,index)=><span key={`pad${index}`}/>)}
        {Array.from({length:length},(_,index)=>index+1).map(day=>{
          const isToday=day===todayDay&&cursor.month===todayMonth&&cursor.year===todayYear;
          return <button key={day} type="button" role="gridcell" data-cal-day={iso(day)}
            className={`pop-cal-day${isToday?' today':''}${iso(day)===start?' picked':''}`} aria-current={isToday?'date':undefined} disabled={!!min&&iso(day)<min||!!max&&iso(day)>max}
            onClick={()=>{onPick(iso(day));close()}}>{formatNumber(day,dateDigits(digits,language))}</button>;
        })}
      </div>
    </>}
  </Popover>;
}

/**
 * One day field: type the day (28/12/2026, 28-12-26, 28122026 or 28/12, in Bangla or English digits) or
 * pick it from the calendar. The value travels in a hidden input under the name the query or the action
 * already reads. A half-typed or impossible day keeps the form from being sent and says why.
 */
export function DayField({name,value,placeholder,buttonLabel,clearLabel,digits,language,min,max,required=false,onChange}:{
  name:string;value:string;placeholder:string;buttonLabel?:string;clearLabel:string;digits:Digits;language:Language;min?:string;max?:string;required?:boolean;
  onChange?:(value:string)=>void;
}){
  const t=useTranslations('common.dayField');
  const [day,setDay]=useState(value);
  const [text,setText]=useState(value?typedDay(value,dateDigits(digits,language)):'');
  const box=useRef<HTMLInputElement>(null);
  const save=(next:string,shown:string,problem=''):void=>{
    setText(shown);box.current?.setCustomValidity(problem);
    if(next!==day){setDay(next);onChange?.(next)}
  };
  const pick=(next:string):void=>save(next,next?typedDay(next,dateDigits(digits,language)):'');
  const type=(raw:string):void=>{
    const shown=raw.length>text.length?withSlash(raw):raw;
    const read=readDay(shown,dhakaDay(),min);
    if(!shown.trim())save('','');
    else if(!read)save('',shown,t('invalid'));
    else if(min&&read<min)save('',shown,t('tooEarly',{day:shortDate(min,digits,language)}));
    else if(max&&read>max)save('',shown,t('tooLate',{day:shortDate(max,digits,language)}));
    else save(read,shown);
  };
  /* Inside a <label>, a click on the calendar's own background would press the first control again and shut it. */
  return <span className="pop-day-field" data-day-field={name} onClick={event=>event.preventDefault()}>
    <input type="hidden" name={name} value={day}/>
    <input ref={box} type="text" inputMode="numeric" autoComplete="off" maxLength={14} className="admin-input pop-day-view" data-day-text={name}
      placeholder={t('format')} aria-label={placeholder} required={required} value={text} onChange={event=>type(event.target.value)}
      onBlur={()=>{if(day)setText(typedDay(day,dateDigits(digits,language)))}}/>
    <DatePopover key={day} digits={digits} language={language} min={min} max={max} start={day} title={buttonLabel||placeholder}
      label={<span className="admin-mini-button" data-day-pick={name}><CalendarDays size={18} aria-hidden="true"/></span>} onPick={pick}/>
    {text&&!required&&<button type="button" className="admin-mini-button" data-day-clear={name} onClick={()=>pick('')}>{clearLabel}</button>}
  </span>;
}

/** The same box for a plain form: the reader's language, and nothing else to hand over. */
export function DayInput({name,defaultValue='',min,max,required}:{name:string;defaultValue?:string;min?:string;max?:string;required?:boolean}){
  const language:Language=useLocale()==='en'?'en':'bn',t=useTranslations('common.dayField');
  return <DayField key={defaultValue} name={name} value={defaultValue} min={min} max={max} required={required}
    digits={language} language={language} placeholder={t('pick')} clearLabel={t('clear')}/>;
}
