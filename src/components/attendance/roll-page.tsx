import { getTranslations } from 'next-intl/server';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { connectDB } from '@/lib/db';
import { dhakaDay } from '@/lib/admin/today';
import { rollSheet } from '@/lib/attendance/data';
import { rollDayAllowed } from '@/lib/attendance/rules';
import type { ProgressScope } from '@/lib/progress/data';
import { classChoices } from '@/lib/classes/class-choices';
import { RollCallForm } from './roll-call';
import {absentCallList,type AbsentCall} from '@/lib/attendance/absent-calls';
import {AbsentCallList} from './absent-call-list';
import {trialsForClass} from '@/lib/leads/trial-roll';
import {TrialRoll} from './trial-roll';

const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86400000).toISOString().slice(0, 10);

/** The roll-call screen shared by the office (`/admin/students/attendance`) and a teacher (`/teacher/attendance`). */
export async function RollPage({ scope, section, locale, query, canCall, home }: { scope: ProgressScope; section: 'admin' | 'teacher'; locale: string; query: { class?: string; day?: string }; canCall: boolean;
  /** A class's own page: the class is fixed, and the day buttons stay on that page. */ home?: string }) {
  const t = await getTranslations('attendance');
  await connectDB();
  const classes = await classChoices('', scope.classes ? { _id: { $in: scope.classes } } : {}, { keep: query.class });
  if (!classes.length) return <p className="portal-empty" data-roll-no-classes>{t('noClasses')}</p>;
  const classId = classes.some((c) => String(c._id) === query.class) ? String(query.class) : String(classes[0]._id);
  const today = dhakaDay();
  const day = query.day && /^\d{4}-\d{2}-\d{2}$/.test(query.day) && query.day <= today ? query.day : today;
  const [sheet, trials] = await Promise.all([rollSheet(classId, day), trialsForClass(classId, day)]);
  let callRows:AbsentCall[]=[];let callFailed=false;
  if(canCall&&day===today&&sheet?.revision!==undefined&&sheet.revision>=0)try{callRows=await absentCallList(classId,day)}catch{callFailed=true}
  const base = section === 'teacher' ? '/teacher/attendance' : '/admin/students/attendance';
  const href = (d: string) => home ? `${home}&day=${d}` : `${base}?class=${classId}&day=${d}`;
  const label = (c: { name: { bn: string; en?: string } }) => (locale === 'en' && c.name.en) || c.name.bn;
  const dayText = new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`));
  return (
    <section className="roll-page" data-roll-page>
      {!home && <form method="get" action={`/${locale}${base}`} className="roll-pick">
        <label>{t('class')}
          <select name="class" defaultValue={classId} className="admin-input">
            {classes.map((c) => <option key={String(c._id)} value={String(c._id)}>{label(c)}</option>)}
          </select>
        </label>
        <input type="hidden" name="day" value={day} />
        <button className="admin-mini-button">{t('show')}</button>
      </form>}
      <nav className="roll-days" aria-label={t('title')}>
        <Link className="admin-mini-button" href={href(shift(day, -1))} aria-label={t('prevDay')}><ChevronLeft size={16} aria-hidden="true" /></Link>
        <strong data-roll-day={day}>{dayText}</strong>
        {day < today && <Link className="admin-mini-button" href={href(shift(day, 1))} aria-label={t('nextDay')}><ChevronRight size={16} aria-hidden="true" /></Link>}
        {day !== today && <Link className="admin-mini-button" href={href(today)}>{t('today')}</Link>}
      </nav>
      {sheet && <>
        <TrialRoll rows={trials} classId={classId} day={day} section={section} locale={locale} editable={rollDayAllowed(day, today, scope.role)} />
        <p className="roll-state">{sheet.revision >= 0 ? t('taken') : t('notTaken')}</p>
        <RollCallForm key={`${classId}:${day}`} sheet={sheet} section={section} locale={locale}
          editable={rollDayAllowed(day, today, scope.role)} />
        {canCall&&day===today&&sheet.revision>=0&&(callFailed?<p role="alert">{t('calls.failed')}</p>
          :<AbsentCallList rows={callRows} classId={classId} day={day} section={section} locale={locale}/>)}
      </>}
    </section>
  );
}
