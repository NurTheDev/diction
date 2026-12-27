'use client';
import {useEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import {Phone,MessageCircle,CalendarCheck} from 'lucide-react';
import {PublicLoading} from '@/components/layout/public-loading';
import {isPrivateRoute} from '@/lib/motion/private-route';

const reducedMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Progressive enhancement: content is visible before JS; only the hydrated public wrapper animates.
 *
 * UX-F: `.private-motion-disabled` marks private workspaces so public marketing effects (page-enter
 * slide, scroll progress, floating quick-chat bars, decorative loops and button lifts) stay off,
 * while functional workspace motion (spinners, skeletons, popovers, hover/focus feedback) works and
 * still yields to `prefers-reduced-motion: reduce`.
 */
export function PublicEnhancements({children,phone}:{children:React.ReactNode;phone:string}){
 const intl=`880${phone.replace(/\D/g,'').replace(/^(?:880|0)/,'')}`;
 const ref=useRef<HTMLDivElement>(null),lastPath=useRef<string|null>(null),path=usePathname()||'';
 const [navigating,setNavigating]=useState(false);
 const timers=useRef<ReturnType<typeof setTimeout>[]>([]);
 const t=useTranslations('quickChat');
 const nav=useTranslations('nav');
 const pages=useTranslations('pages');
 const privatePage=isPrivateRoute(path);
 useEffect(()=>{for(const timer of timers.current)clearTimeout(timer);timers.current=[];setNavigating(false)},[path]);
 /* #31 · self-hosted page-view count: public pages only, no cookies, fire-and-forget. */
 useEffect(()=>{if(privatePage||!path)return;try{navigator.sendBeacon?.('/api/pv',new Blob([JSON.stringify({path})],{type:'application/json'}))}catch{}},[path,privatePage]);
 useEffect(()=>{
  if(privatePage)return;
  const click=(event:MouseEvent)=>{
   if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const anchor=(event.target as Element).closest?.('a[href]') as HTMLAnchorElement|null;
   if(!anchor||anchor.target||anchor.hasAttribute('download')||anchor.classList.contains('hero-demo-link'))return;
   const url=new URL(anchor.href,window.location.href);
   if(url.origin!==location.origin||url.pathname===location.pathname)return;
   /* Entering a workspace from a public page must not flash the marketing loading screen over it. */
   if(isPrivateRoute(url.pathname))return;
   for(const timer of timers.current)clearTimeout(timer);
   timers.current=[setTimeout(()=>setNavigating(true),250),setTimeout(()=>setNavigating(false),10000)];
  };
  document.addEventListener('click',click,true);
  return ()=>{document.removeEventListener('click',click,true);for(const timer of timers.current)clearTimeout(timer);timers.current=[]};
 },[privatePage]);
 useEffect(()=>{
  const first=lastPath.current===null;
  lastPath.current=path;
  if(first||privatePage||!ref.current||reducedMotion())return;
  const element=ref.current;
  const animation=element.animate(
   [{opacity:.88,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],
   {duration:420,easing:'cubic-bezier(.22,1,.36,1)'},
  );
  return ()=>animation.cancel();
 },[path,privatePage]);
 return <>
  {navigating&&!privatePage&&<div className="route-loading-indicator"><PublicLoading/></div>}
  <div
   className={`public-motion-root${privatePage?' private-motion-disabled':''}`}
   data-motion={privatePage?'private':'public'}
   ref={ref}
  >{children}</div>
  {!privatePage&&<a className="quick-whatsapp" href={`https://wa.me/${intl}`} aria-label={t('label')} title={t('label')}><svg viewBox="0 0 32 32" width="25" height="25" fill="currentColor" aria-hidden="true"><path d="M16 2.5C8.6 2.5 2.6 8.4 2.6 15.8c0 2.4.7 4.7 1.9 6.7L2.4 30l7.8-2c1.8 1 3.8 1.5 5.8 1.5 7.4 0 13.4-6 13.4-13.4S23.4 2.5 16 2.5Zm0 24.5c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.6 1.2 1.2-4.5-.3-.5a11 11 0 1 1 9.4 5.4Zm6-8.2c-.3-.2-1.9-1-2.2-1.1s-.5-.2-.7.2c-.2.3-.9 1.1-1.1 1.3-.2.2-.4.3-.7.1-.3-.1-1.4-.5-2.7-1.6-1-.9-1.7-2-1.9-2.3-.2-.3 0-.5.1-.7l.5-.6.3-.5c.1-.2 0-.4 0-.6l-1-2.3c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.7s1.2 3.2 1.3 3.4c.2.2 2.4 3.7 5.8 5.1.8.3 1.5.5 2 .7.8.2 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.8.3-1.4.2-1.5-.1-.2-.3-.3-.7-.5Z"/></svg><span>{t('button')}</span></a>}
  {!privatePage&&<nav className="mobile-quick-bar" aria-label={pages('contactUs')}><Link className="mobile-quick-trial" href="/trial-class"><CalendarCheck size={18}/>{nav('trialShort')}</Link><a href={`tel:+${intl}`}><Phone size={18}/><span>{pages('call')}</span></a><a href={`https://wa.me/${intl}`} aria-label={t('label')}><MessageCircle size={18}/><span>WhatsApp</span></a></nav>}
 </>;
}
