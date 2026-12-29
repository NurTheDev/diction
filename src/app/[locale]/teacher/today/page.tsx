import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { Check } from 'lucide-react';
import { addHomework } from '@/actions/homework';
import { DayInput } from '@/components/admin/popover';
import { RollPage } from '@/components/attendance/roll-page';
import { LessonForms } from '@/components/family/lesson-form';
import { PortalHero } from '@/components/portal/learner';
import { Link } from '@/i18n/navigation';
import { pickedMessages } from '@/i18n/client-namespaces';
import { formatDigits } from '@/lib/admin/format';
import { dhakaDay } from '@/lib/admin/today';
import { teacherClasses } from '@/lib/homework/data';
import { lessonClasses, lessonSlots } from '@/lib/lessons/data';
import { getPortalUser } from '@/lib/portal-guard';
import { weekDay } from '@/lib/portal/completed-week';
import { teacherCan } from '@/lib/portal/teacher-record-access';
import { progressScope } from '@/lib/progress/data';
import { teacherSchedule } from '@/lib/routine/read';
import { CenterAttendance } from '@/models/CenterAttendance';
import { CenterHomework } from '@/models/CenterHomework';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** A teacher's whole class hour on one page: today's classes in order, and for each the roll, what was taught, the homework. */
export default async function TeacherToday({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ class?: string; day?: string; saved?: string; error?: string }> }) {
  const { locale } = await params, query = await searchParams, user = await getPortalUser('teacher');
  if (!user) redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/today`);
  const scope = await progressScope();
  if (!scope || scope.role !== 'teacher') redirect(`/${locale}/teacher`);
  const language = locale === 'en' ? 'en' : 'bn', today = dhakaDay(), [t, hw] = await Promise.all([getTranslations('familyClass'), getTranslations('homework')]);
  const [own, schedule] = await Promise.all([teacherClasses(user.id, locale), teacherSchedule(user.id, language).catch(() => null)]);
  // Today's classes by the clock; on a day without any, every class of this teacher.
  const periods = schedule?.today.rows || [], mine = new Set(own.map((row) => row.id));
  const list = periods.length ? [...new Set(periods.map((row) => row.classId))].map((id) => ({ id, name: periods.find((row) => row.classId === id)!.className,
    time: periods.filter((row) => row.classId === id).map((row) => `${row.start}–${row.end}`).join(', ') })) : own.map((row) => ({ ...row, time: '' }));
  const chosen = list.find((row) => row.id === query.class) || own.find((row) => row.id === query.class) || list[0];
  const day = query.day && /^\d{4}-\d{2}-\d{2}$/.test(query.day) && query.day <= today ? query.day : today;
  const ids = list.map((row) => row.id);
  const [rolls, written, homework, slots, messages] = await Promise.all([
    CenterAttendance.distinct('classGroup', { classGroup: { $in: ids }, day: today }), lessonClasses(user.id, today),
    chosen ? CenterHomework.countDocuments({ classGroup: chosen.id, createdBy: user.id, createdAt: { $gte: new Date(`${today}T00:00:00+06:00`) } }) : 0,
    chosen ? lessonSlots(user.id, chosen.id, day) : [], getMessages(),
  ]);
  const rolled = new Set(rolls.map(String)), step = (n: number, title: string, done: boolean) => <h2 className="today-step" data-done={done}><b>{done ? <Check size={18} aria-hidden="true" /> : formatDigits(String(n), language)}</b>{title}</h2>;
  return <><PortalHero title={t('todayTitle')} name={user.name} />
    <section className="portal-area"><div className="wrap portal-container" data-teacher-today>
      {!chosen ? <p className="portal-empty">{hw('noClasses')}</p> : <>
        <nav className="today-classes" aria-label={t('todayClasses')}>{list.map((row) => <Link key={row.id} href={`/teacher/today?class=${row.id}`} aria-current={row.id === chosen.id ? 'page' : undefined} data-today-class={row.id}>
          <strong>{row.name}</strong>{row.time && <span>{formatDigits(row.time, language)}</span>}
          <small>{rolled.has(row.id) && <><Check size={14} aria-hidden="true" />{t('rollDone')}</>} {written.has(row.id) && <><Check size={14} aria-hidden="true" />{t('lessonDone')}</>}</small></Link>)}</nav>
        {query.saved && <p className="notice-box" role="status">{hw('saved')}</p>}
        {query.error && <p className="notice-box notice-error" role="alert">{hw('error')}</p>}
        {mine.has(chosen.id) && <section className="portal-card portal-wide">{step(1, t('stepRoll'), rolled.has(chosen.id))}
          <NextIntlClientProvider messages={pickedMessages(messages, ['attendance'])}><RollPage scope={scope} section="teacher" locale={locale} canCall={teacherCan('students', user.featurePermissions)} query={{ class: chosen.id, day }} home={`/teacher/today?class=${chosen.id}`} /></NextIntlClientProvider></section>}
        {day >= weekDay(today, -7) && <section className="portal-card portal-wide">{step(2, t('stepLesson'), slots.length > 0 && slots.every((row) => row.text))}
          <p className="admin-help">{t('lessonHelp')}</p>
          <NextIntlClientProvider messages={pickedMessages(messages, ['familyClass'])}><LessonForms slots={slots} classId={chosen.id} day={day} /></NextIntlClientProvider></section>}
        {mine.has(chosen.id) && day === today && <section className="portal-card portal-wide">{step(3, t('stepHomework'), homework > 0)}
          <form action={addHomework} className="homework-form" data-homework-form>
            <input type="hidden" name="classGroup" value={chosen.id} /><input type="hidden" name="from" value="today" />
            <label>{hw('title')}<input name="title" required maxLength={120} /></label>
            <label>{hw('dueDate')}<DayInput name="dueDate" required defaultValue={weekDay(today, 1)} /></label>
            <label className="homework-wide">{hw('details')}<textarea name="details" rows={2} maxLength={2000} /></label>
            <button type="submit" className="button button-navy">{hw('post')}</button>
          </form></section>}
      </>}
    </div></section></>;
}
