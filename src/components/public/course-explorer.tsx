'use client';

import {useEffect,useState} from 'react';
import {useTranslations,useLocale} from 'next-intl';
import {Link} from '@/i18n/navigation';
import {ArrowRight,Atom,BookOpen,Calculator,CalendarDays,GraduationCap,Info,Languages,Layers,Shapes,Users,Wallet} from 'lucide-react';
import {offeredGrades} from '@/lib/classes/class-catalog';
import {subjectValues} from '@/lib/subjects';
import {
  COURSE_REGULAR_GRADES,
  courseBatchOptions,
  COURSE_SUBJECT_VALUES,
  COURSE_GRADE_LABEL_KEYS,
  formatCourseGrade,
  formatCourseSubject,
  isBuiltInCourseSubject,
} from '@/lib/content/course-catalog';
import type {PublicCourse} from '@/lib/content/course';

const subjectIcons=[BookOpen,Languages,Calculator,Atom,Shapes];

/** The bundled guide is only used when no database is configured; configured sites show published courses. */
export function CourseExplorer({status,courses,initialGrade='all',initialSubject='all'}:{status:'guide'|'ready'|'error';courses:PublicCourse[];initialGrade?:string;initialSubject?:string}){
  const t=useTranslations('pages'),cc=useTranslations('courseCms'),nav=useTranslations('nav');
  const locale=useLocale()==='en'?'en':'bn';
  const [grade,setGrade]=useState(initialGrade);
  const [subject,setSubject]=useState(initialSubject);
  useEffect(()=>{setGrade(initialGrade);setSubject(initialSubject)},[initialGrade,initialSubject]);
  const names=t.raw('subjects') as string[];
  const descriptions=t.raw('subjectDetails') as string[];
  const number=(n:number)=>new Intl.NumberFormat(locale==='bn'?'bn-BD':'en').format(n);
  const customSubjects=Array.from(
    courses.reduce((map,c)=>{
      if(!isBuiltInCourseSubject(c.subject)&&!map.has(c.subject)){
        map.set(c.subject,{key:c.subject,label:formatCourseSubject(c.subject,c.customSubject,locale,cc)});
      }
      return map;
    },new Map<string,{key:string;label:string}>()).values()
  );
  const filtered=courses.filter(c=>(grade==='all'||c.grade===grade)&&(subject==='all'||c.subject===subject));
  return <div className="course-explorer">
    <div className="filter-bar" role="group" aria-label={t('coursesTag')}>
      <div className="filter-field"><label htmlFor="grade"><GraduationCap size={17} aria-hidden="true"/>{t('filterClass')}</label><select id="grade" value={grade} onChange={e=>setGrade(e.target.value)}><option value="all">{t('all')}</option><optgroup label={cc('gradeGroupRegular')}>{offeredGrades(...courses.map(course=>course.grade)).map(g=><option key={g} value={g}>{formatCourseGrade(g,locale,t('class'),cc)}</option>)}</optgroup><optgroup label={cc('gradeGroupBatches')}>{courseBatchOptions(courses.map(course=>course.grade)).map(g=><option key={g} value={g}>{cc(COURSE_GRADE_LABEL_KEYS[g])}</option>)}</optgroup></select></div>
      <div className="filter-field"><label htmlFor="subject"><BookOpen size={17} aria-hidden="true"/>{t('filterSubject')}</label><select id="subject" value={subject} onChange={e=>setSubject(e.target.value)}><option value="all">{t('all')}</option>{COURSE_SUBJECT_VALUES.map(value=><option key={value} value={value}>{cc(`subjectLabels.${value}`)}</option>)}{customSubjects.map(cs=><option key={cs.key} value={cs.key}>{cs.label}</option>)}</select></div>
    </div>
    {status==='guide'&&<div className="info-line course-guide-note"><Info size={18} aria-hidden="true"/><span>{t('courseGuideNote')}</span></div>}
    <h2 className="content-heading course-list-heading">{t('single')}</h2>
    {status==='guide'?<div className="public-card-grid course-grid">{names.map((name,i)=>{const Icon=subjectIcons[i]||BookOpen;return (subject==='all'||subject===subjectValues[i])&&<article className={`public-card course-card course-subject-${i}`} key={name}><div className="card-icon"><Icon size={24} aria-hidden="true"/></div><div className="card-kicker">{grade==='all'?`${t('class')} ${number(4)}–${number(12)}`:formatCourseGrade(grade,locale,t('class'),cc)}</div><h3>{name}</h3><p>{descriptions[i]}</p><Link href="/contact" className="text-link">{t('contactUs')} <ArrowRight size={16} aria-hidden="true"/></Link></article>})}</div>:status==='error'?<div className="empty-state course-empty" role="status"><p>{cc('error')}</p></div>:filtered.length?<div className="public-card-grid course-grid">{filtered.map(course=>{const baseIdx=subjectValues.indexOf(course.subject as typeof subjectValues[number]);const styleIdx=baseIdx>=0?baseIdx:4;const Icon=subjectIcons[styleIdx]||BookOpen;return <article className={`public-card course-card course-subject-${styleIdx}`} key={course.id}><div className="card-icon"><Icon size={24} aria-hidden="true"/></div><div className="card-kicker">{formatCourseGrade(course.grade,locale,t('class'),cc)} · {formatCourseSubject(course.subject,course.customSubject,locale,cc)}</div><h3>{course.title}</h3><p>{course.description}</p>{course.schedule&&<p className="course-meta"><CalendarDays size={16} aria-hidden="true"/><span><strong>{cc('schedule')}:</strong> {course.schedule}</span></p>}{course.fee&&<p className="course-meta"><Wallet size={16} aria-hidden="true"/><span><strong>{cc('fee')}:</strong> {course.fee}</span></p>}{course.seatsLeft!==null&&<p className={`course-meta course-seats${course.seatsLeft?'':' is-full'}`} data-seats-left={course.seatsLeft}><Users size={16} aria-hidden="true"/><span>{course.seatsLeft?cc('seatsLeft',{count:number(course.seatsLeft)}):cc('seatsFull')}</span></p>}<Link href="/contact" className="text-link">{cc('contactForDetails')} <ArrowRight size={16} aria-hidden="true"/></Link></article>})}</div>:<div className="empty-state course-empty" role="status"><p>{cc('empty')}</p><Link href="/contact" className="text-link">{cc('contactForDetails')} <ArrowRight size={16} aria-hidden="true"/></Link></div>}
    <div className="package-card course-package"><div className="card-icon"><Layers size={23} aria-hidden="true"/></div><div><span className="card-kicker">{t('coursesTag')}</span><h3>{t('package')}</h3><p>{t('packageDesc')}</p></div><div className="course-next"><Link href={(COURSE_REGULAR_GRADES as readonly string[]).includes(grade)?`/trial-class?grade=${grade}`:'/trial-class'} className="button button-red" data-course-trial>{nav('trialShort')} <ArrowRight size={16} aria-hidden="true"/></Link><Link href="/admission" className="button button-navy">{t('enroll')}</Link></div></div>
  </div>
}
