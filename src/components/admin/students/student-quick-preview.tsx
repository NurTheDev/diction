'use client';
import {createPortal} from 'react-dom';
import {useEffect,useRef,useState,type ReactNode,type MouseEvent} from 'react';
import {useTranslations} from 'next-intl';
import {formatDigits,formatNumber,type Digits} from '@/lib/admin/format';
import {phoneContactLinks} from '@/lib/center/phone';
import type {StudentQuickCard} from '@/lib/center/student-quick-card';

/** Lazy private preview. Hover/focus or a deliberate long press; a normal click on the wrapped
 * name keeps its existing behavior. Dues and attendance are supplied only by the guarded server. */
export function StudentQuickPreview({kind,id,children,digits='en',language='en'}:{kind:'student'|'lead';id:string;children:ReactNode;digits?:Digits;language?:'en'|'bn'}){
 const t=useTranslations('attendance.quickCard');
 const anchor=useRef<HTMLSpanElement>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),closing=useRef<ReturnType<typeof setTimeout>|null>(null),longPressed=useRef(false),controller=useRef<AbortController|null>(null);
 const [card,setCard]=useState<StudentQuickCard|null>(null),[open,setOpen]=useState(false),[loading,setLoading]=useState(false),[position,setPosition]=useState({top:0,left:0});
 const clear=(ref:typeof timer)=>{if(ref.current){clearTimeout(ref.current);ref.current=null}};
 const close=()=>{clear(timer);clear(closing);controller.current?.abort();setOpen(false)};
 useEffect(()=>()=>{clear(timer);clear(closing);controller.current?.abort()},[]);
 useEffect(()=>{if(!open)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[open]);
 const show=async()=>{
  if(!anchor.current)return;
  clear(closing);const box=anchor.current.getBoundingClientRect();
  setPosition({top:Math.min(window.innerHeight-260,box.bottom+8)<8?8:Math.min(window.innerHeight-260,box.bottom+8),left:Math.max(8,Math.min(box.left,window.innerWidth-344))});
  setOpen(true);
  if(card)return;
  controller.current?.abort();const abort=new AbortController();controller.current=abort;setLoading(true);
  try{const response=await fetch('/api/admin/students/quick-card',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind,id}),signal:abort.signal,cache:'no-store'});
   if(!abort.signal.aborted){if(response.ok)setCard(await response.json() as StudentQuickCard);else setOpen(false)}
  }catch{if(!abort.signal.aborted)setOpen(false)}finally{if(!abort.signal.aborted)setLoading(false)}
 };
 const schedule=(delay:number)=>{clear(timer);clear(closing);timer.current=setTimeout(()=>{timer.current=null;void show()},delay)};
 const delayedClose=()=>{clear(timer);clear(closing);closing.current=setTimeout(close,260)};
 const phone=card?.guardianPhone?phoneContactLinks(card.guardianPhone):null;
 return <span ref={anchor} className="student-quick-anchor" data-student-quick-anchor tabIndex={0}
  onMouseEnter={()=>schedule(300)} onMouseLeave={delayedClose} onFocus={()=>schedule(0)} onBlur={delayedClose}
  onTouchStart={()=>{longPressed.current=false;schedule(550)}} onTouchEnd={()=>{if(timer.current)clear(timer);else if(open)longPressed.current=true}}
  onTouchCancel={()=>clear(timer)} onContextMenu={e=>{if(open)e.preventDefault()}}
  onClickCapture={(event:MouseEvent)=>{if(longPressed.current){event.preventDefault();event.stopPropagation();longPressed.current=false}}}>
  {children}
  {open&&typeof document!=='undefined'&&createPortal(<aside className="student-quick-card" data-student-quick-card
    style={{top:position.top,left:position.left}} onMouseEnter={()=>clear(closing)} onMouseLeave={delayedClose}
    onFocus={()=>clear(closing)} onBlur={delayedClose} aria-label={t('title')}>
    <button type="button" className="student-quick-close" onClick={close} aria-label={t('close')}>×</button>
    {loading&&!card?<p>{t('loading')}</p>:card&&<>
      <div className="student-quick-identity">{card.photo?/* eslint-disable-next-line @next/next/no-img-element */<img src={card.photo} alt=""/>:<span aria-hidden="true">{(language==='en'?card.name.en:card.name.bn)?.slice(0,1)}</span>}
       <div><strong>{(language==='en'&&card.name.en)||card.name.bn}</strong><small>{(language==='en'&&card.className.en)||card.className.bn}</small></div>
      </div>
      <p>{t('guardian')}: {phone?<a href={phone.tel}>{formatDigits(card.guardianPhone!,digits)}</a>:t('notAvailable')}</p>
      {card.dues!==null&&<p>{t('dues')}: <strong data-quick-dues={card.dues}>{formatNumber(card.dues,digits)}</strong></p>}
      <p>{t('attendance')}: {card.lastAttendance?`${formatDigits(card.lastAttendance.day,digits)} · ${t(card.lastAttendance.status)}`:t('notAvailable')}</p>
    </>}
  </aside>,document.body)}
 </span>;
}
