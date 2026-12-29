'use client';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, Compass, MessageCircle, RotateCcw } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { FINDER_NEEDS, FINDER_TIMES, fittingGrade, type FinderNeed, type FinderTime } from '@/lib/content/class-finder';
import { COURSE_REGULAR_GRADES, formatCourseGrade } from '@/lib/content/course-catalog';
import { admissionYear } from '@/lib/content/home-season';
import type { PublicCourse } from '@/lib/content/course';

/** "Which class fits my child?": one question at a time, then the class, what it offers and the free class. */
export function ClassFinder({ courses, whatsapp }: { courses: PublicCourse[]; whatsapp: string }) {
  const t = useTranslations('classFinder'), pages = useTranslations('pages'), cc = useTranslations('courseCms'), locale = useLocale() === 'en' ? 'en' : 'bn';
  const [grade, setGrade] = useState(''), [need, setNeed] = useState<FinderNeed | ''>(''), [time, setTime] = useState<FinderTime | ''>('');
  // From November to February families choose for the coming year, not for the class that is ending.
  const year = admissionYear();
  const step = !grade ? 1 : !need ? 2 : !time ? 3 : 4, digit = (value: string) => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en').format(Number(value));
  const fits = need ? fittingGrade(grade, need) : grade, name = fits && formatCourseGrade(fits, locale, pages('class'), cc), offered = courses.filter((course) => course.grade === fits).slice(0, 4);
  const again = () => { setGrade(''); setNeed(''); setTime(''); };
  const text = step === 4 ? t('message', { grade: digit(grade), need: t(`need.${need as FinderNeed}`), time: t(`time.${time as FinderTime}`) }) : '';
  return <section className="finder" id="find" data-finder={step} aria-labelledby="finder-title">
    <header><Compass size={26} aria-hidden="true" /><div><h2 id="finder-title">{t('title')}</h2><p>{step < 4 ? t('step', { step: digit(String(step)) }) : t('resultHelp')}</p></div>
      {step > 1 && <button type="button" className="text-link" onClick={again}><RotateCcw size={15} aria-hidden="true" /> {t('again')}</button>}</header>
    {step === 1 && <fieldset><legend>{year ? t('askGradeNext', { year: new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en', { useGrouping: false }).format(year) }) : t('askGrade')}</legend><div className="finder-grades">{COURSE_REGULAR_GRADES.map((value) => <button key={value} type="button" onClick={() => setGrade(value)} data-finder-grade={value} aria-label={`${pages('class')} ${digit(value)}`}>{digit(value)}</button>)}</div></fieldset>}
    {step === 2 && <fieldset><legend>{t('askNeed')}</legend><div>{FINDER_NEEDS.map((value) => <button key={value} type="button" onClick={() => setNeed(value)} data-finder-need={value}>{t(`need.${value}`)}</button>)}</div></fieldset>}
    {step === 3 && <fieldset><legend>{t('askTime')}</legend><div>{FINDER_TIMES.map((value) => <button key={value} type="button" onClick={() => setTime(value)} data-finder-time={value}>{t(`time.${value}`)}</button>)}</div></fieldset>}
    {step === 4 && <div className="finder-result" role="status" data-finder-result={fits}>
      <p>{t('fits')}</p><h3>{name}</h3><p>{t(`why.${need as FinderNeed}`)} {time !== 'any' && t('timeNote', { time: t(`time.${time as FinderTime}`) })}</p>
      {offered.length > 0 && <ul>{offered.map((course) => <li key={course.id}><strong>{course.title}</strong>{course.schedule && <span>{course.schedule}</span>}</li>)}</ul>}
      <div><Link className="button button-red" href={`/trial-class?grade=${grade}`}>{t('trial')} <ArrowRight size={16} aria-hidden="true" /></Link>
        {whatsapp && <a className="button button-navy" href={`${whatsapp}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> {t('ask')}</a>}
        <Link className="text-link" href={`/courses?grade=${fits}`} onClick={() => document.getElementById('grade')?.scrollIntoView({ block: 'center' })}>{t('details')}</Link></div></div>}
  </section>;
}
