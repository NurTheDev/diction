'use client';
import {useEffect,useRef,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import {ArrowRight,Play,X} from 'lucide-react';
import {
  COURSE_REGULAR_GRADES,
  COURSE_SPECIAL_GRADES,
  COURSE_SUBJECT_VALUES,
  COURSE_GRADE_LABEL_KEYS,
  formatCourseGrade,
} from '@/lib/content/course-catalog';
import type {AnimationPlaybackControls} from 'motion';

/** Native GET form works with JavaScript disabled; values are validated by the destination UI. */
export function BatchFinder(){
 const rawLocale=useLocale(),p=useTranslations('pages'),cc=useTranslations('courseCms');
 const locale=rawLocale==='en'?'en':'bn';
 const gradeOptions=[
  {key:'all',value:'all',label:p('filterClass')},
  ...COURSE_REGULAR_GRADES.map(g=>({key:`grade-${g}`,value:g,label:formatCourseGrade(g,locale,p('class'),cc)})),
  ...COURSE_SPECIAL_GRADES.map(g=>({key:`grade-${g}`,value:g,label:cc(COURSE_GRADE_LABEL_KEYS[g])})),
 ];
 const subjectOptions=[
  {key:'all',value:'all',label:p('filterSubject')},
  ...COURSE_SUBJECT_VALUES.map(value=>({key:`subject-${value}`,value,label:cc(`subjectLabels.${value}`)})),
 ];
 return <form className="batch-finder" action={`/${locale}/courses`} method="get">
  <div className="batch-finder-label"><span className="batch-finder-dot"/>{p('coursesTag')}</div>
  <div className="batch-finder-fields">
   <label className="batch-select"><span className="sr-only">{p('filterClass')}</span>
    <select name="grade" defaultValue="all">{gradeOptions.map(option=><option key={option.key} value={option.value}>{option.label}</option>)}</select>
   </label>
   <label className="batch-select"><span className="sr-only">{p('filterSubject')}</span>
    <select name="subject" defaultValue="all">{subjectOptions.map(option=><option key={option.key} value={option.value}>{option.label}</option>)}</select>
   </label>
   <button className="batch-find-button" type="submit">{p('explore')} <ArrowRight size={16}/></button>
  </div>
 </form>;
}

/** The normal link is the fallback before hydration and without JavaScript. */
export function HeroVideo({videoId}:{videoId:string|null}){const t=useTranslations('pages'),v=useTranslations('channelVideo');const locale=useLocale();const dialog=useRef<HTMLDialogElement>(null);const [playing,setPlaying]=useState(false);function open(e:React.MouseEvent<HTMLAnchorElement>){if(!videoId)return;e.preventDefault();setPlaying(true);dialog.current?.showModal()}return <><a className="button hero-demo-link" href={`/${locale}/demo-classes`} onClick={open}><span className="hero-play-icon"><Play size={15} fill="currentColor"/></span>{t('homeDemoButton')} <ArrowRight size={16}/></a><dialog className="hero-video-dialog" ref={dialog} onClose={()=>setPlaying(false)} aria-label={t('homeDemoButton')}><div className="hero-video-dialog-head"><strong>{t('homeDemoButton')}</strong><button type="button" onClick={()=>dialog.current?.close()} aria-label={t('close')}><X size={20}/></button></div>{playing&&videoId&&<div className="hero-video-player"><iframe title={t('homeDemoButton')} src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`} allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/></div>}<p>{v('privacy')}</p></dialog></>}

/** Decorative movement stays inside an already hydrated client boundary. */
export function HeroArtwork({children}:{children:React.ReactNode}){const ref=useRef<HTMLDivElement>(null);useEffect(()=>{const el=ref.current;if(!el||!matchMedia('(hover:hover) and (pointer:fine)').matches||matchMedia('(prefers-reduced-motion: reduce)').matches)return;let frame=0;const move=(e:PointerEvent)=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const r=el.getBoundingClientRect();el.style.setProperty('--art-x',`${((e.clientX-r.left)/r.width-.5)*10}px`);el.style.setProperty('--art-y',`${((e.clientY-r.top)/r.height-.5)*10}px`)})};const reset=()=>{el.style.setProperty('--art-x','0px');el.style.setProperty('--art-y','0px')};el.addEventListener('pointermove',move);el.addEventListener('pointerleave',reset);return ()=>{cancelAnimationFrame(frame);el.removeEventListener('pointermove',move);el.removeEventListener('pointerleave',reset);reset()}},[]);return <div className="hero-art" ref={ref}>{children}</div>}

export function CountYears({years}:{years:number}){const locale=useLocale();const ref=useRef<HTMLSpanElement>(null);const [value,setValue]=useState(years);useEffect(()=>{if(matchMedia('(prefers-reduced-motion: reduce)').matches||!ref.current)return;const el=ref.current;let motion:AnimationPlaybackControls|undefined;let cancelled=false;const observer=new IntersectionObserver(entries=>{if(!entries[0]?.isIntersecting)return;observer.disconnect();void import('motion').then(({animate})=>{if(!cancelled)motion=animate(0,years,{duration:1.1,ease:'easeOut',onUpdate:n=>setValue(Math.round(n))})})},{threshold:.5});observer.observe(el);return ()=>{cancelled=true;observer.disconnect();motion?.stop()}},[years]);return <span ref={ref}>{new Intl.NumberFormat(locale==='bn'?'bn-BD':'en').format(value)}+</span>}
