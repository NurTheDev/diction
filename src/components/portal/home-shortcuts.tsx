import { ArrowUpRight, CalendarDays, UserCheck, ClipboardCheck, ListChecks, BookOpen, Wallet, Bell, TrendingUp, NotebookPen, Handshake, Mic, type LucideIcon } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getLocale, getTranslations } from 'next-intl/server';

type Door = { href: string; title: string; description: string; icon: LucideIcon; count?: number };

/** A small first screen for the four things a person is most likely to do next.
 * Links remain within the same role's guarded pages; no permission is inferred from a task. */
export async function PortalHomeShortcuts({ role, taskCount = 0, marksCount = 0, examCount = 0, canExams = true, canStudy = true }:
  { role: 'teacher'|'student'; taskCount?: number; marksCount?: number; examCount?: number; canExams?: boolean; canStudy?: boolean }) {
  const [t, locale] = await Promise.all([getTranslations('portalShortcuts'), getLocale()]);
  const doors: Door[] = role === 'teacher' ? [
    { href:'/teacher/tasks', title:t('teacherTasks'), description:t('teacherTasksHelp'), icon:ListChecks, count:taskCount },
    { href:'/teacher/attendance', title:t('teacherAttendance'), description:t('teacherAttendanceHelp'), icon:UserCheck },
    { href:'/teacher/homework', title:t('teacherHomework'), description:t('teacherHomeworkHelp'), icon:NotebookPen },
    { href:'/teacher/voice-notes', title:t('teacherVoice'), description:t('teacherVoiceHelp'), icon:Mic },
    { href:'/teacher/meetings', title:t('teacherMeetings'), description:t('teacherMeetingsHelp'), icon:Handshake },
    { href:'/teacher/routine', title:t('teacherRoutine'), description:t('teacherRoutineHelp'), icon:CalendarDays },
    { href:'/teacher/exams', title:t('teacherMarks'), description:t('teacherMarksHelp'), icon:ClipboardCheck, count:marksCount },
    { href:'/teacher/results', title:t('teacherResults'), description:t('teacherResultsHelp'), icon:TrendingUp },
    { href:'/teacher/notices', title:t('notices'), description:t('noticesHelp'), icon:Bell },
  ].filter(door => canExams || (door.href !== '/teacher/exams' && door.href !== '/teacher/results')) : [
    { href:'/dashboard/exam-routine', title:t('studentRoutine'), description:t('studentRoutineHelp'), icon:CalendarDays },
    { href:'/dashboard/results', title:t('studentResults'), description:t('studentResultsHelp'), icon:ClipboardCheck, count:examCount },
    { href:'/dashboard/homework', title:t('studentHomework'), description:t('studentHomeworkHelp'), icon:NotebookPen },
    { href:'/dashboard/fees', title:t('studentFees'), description:t('studentFeesHelp'), icon:Wallet },
    { href:'/dashboard/study', title:t('studentStudy'), description:t('studentStudyHelp'), icon:BookOpen },
  ].filter(door => canStudy || door.href !== '/dashboard/study');
  return <section className="portal-shortcuts" aria-label={t('title')} data-portal-shortcuts>
    <div className="portal-shortcuts-head"><span className="portal-shortcuts-overline">{t('eyebrow')}</span><h2>{t('title')}</h2><p>{t(role === 'teacher' ? 'teacherIntro' : 'studentIntro')}</p></div>
    <div className="portal-shortcuts-grid">{doors.map(({href,title,description,icon:Icon,count},i) =>
      <Link href={href} key={href} className={`portal-shortcut portal-shortcut--${i + 1}`}>
        <span className="portal-shortcut-icon"><Icon size={21} aria-hidden="true" /></span>
        <span className="portal-shortcut-copy"><strong>{title}</strong><small>{description}</small></span>
        {count !== undefined && count > 0 && <span className="portal-shortcut-count">{new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en').format(count)}</span>}
        <ArrowUpRight className="portal-shortcut-arrow" size={18} aria-hidden="true" />
      </Link>)}
    </div>
  </section>;
}
