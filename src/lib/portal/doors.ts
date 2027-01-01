/**
 * Every page of the three portals, once. The home tiles draw the whole list; the phone's bottom bar
 * (and the tab row on a computer) draws the few marked `bar`, in this order.
 * A door is presentation only: each page still checks its own reader.
 */
export type PortalRole = 'student' | 'parent' | 'teacher';
export type DoorKey =
  | 'home' | 'examRoutine' | 'results' | 'homework' | 'fees' | 'progress' | 'weekly' | 'history' | 'notices'
  | 'materials' | 'study' | 'modelTests' | 'practice' | 'ai' | 'meetings' | 'videos' | 'voice'
  | 'lessons' | 'suggest' | 'today' | 'rollCall' | 'marks' | 'classResults' | 'routine' | 'tasks' | 'records' | 'unpaid' | 'visitors' | 'classTime';
/** Colour says what kind of page it is: class work, results, money, talking to people. */
export type DoorTone = 'class' | 'result' | 'money' | 'talk';
export type PortalDoor = { key: DoorKey; href: string; tone: DoorTone; bar?: boolean };

export const PORTAL_HOME: Record<PortalRole, string> = { student: '/dashboard', parent: '/parent', teacher: '/teacher' };

export const PORTAL_DOORS: Record<PortalRole, PortalDoor[]> = {
  student: [
    { key: 'homework', href: '/dashboard/homework', tone: 'class', bar: true },
    { key: 'results', href: '/dashboard/results', tone: 'result', bar: true },
    { key: 'examRoutine', href: '/dashboard/exam-routine', tone: 'class', bar: true },
    { key: 'fees', href: '/dashboard/fees', tone: 'money', bar: true },
    { key: 'lessons', href: '/dashboard/lessons', tone: 'class' },
    { key: 'materials', href: '/dashboard/materials', tone: 'class' },
    { key: 'study', href: '/dashboard/study', tone: 'class' },
    { key: 'modelTests', href: '/dashboard/model-tests', tone: 'result' },
    { key: 'practice', href: '/dashboard/practice-history', tone: 'result' },
    { key: 'ai', href: '/study-buddy', tone: 'talk' },
    { key: 'progress', href: '/dashboard/progress', tone: 'result' },
    { key: 'weekly', href: '/dashboard/weekly', tone: 'result' },
    { key: 'history', href: '/dashboard/history', tone: 'class' },
    { key: 'notices', href: '/dashboard/notices', tone: 'talk' },
  ],
  parent: [
    { key: 'fees', href: '/parent/fees', tone: 'money', bar: true },
    { key: 'results', href: '/parent/results', tone: 'result', bar: true },
    { key: 'homework', href: '/parent/homework', tone: 'class', bar: true },
    { key: 'notices', href: '/parent/notices', tone: 'talk', bar: true },
    { key: 'lessons', href: '/parent/lessons', tone: 'class' },
    { key: 'weekly', href: '/parent/weekly', tone: 'result' },
    { key: 'progress', href: '/parent/progress', tone: 'result' },
    { key: 'history', href: '/parent/history', tone: 'class' },
    { key: 'examRoutine', href: '/parent/exam-routine', tone: 'class' },
    { key: 'meetings', href: '/parent/meetings', tone: 'talk' },
    { key: 'voice', href: '/parent/voice-notes', tone: 'talk' },
    { key: 'suggest', href: '/parent/suggest', tone: 'talk' },
    { key: 'materials', href: '/parent/materials', tone: 'class' },
    { key: 'videos', href: '/parent/videos', tone: 'class' },
    { key: 'ai', href: '/study-buddy', tone: 'talk' },
  ],
  teacher: [
    { key: 'today', href: '/teacher/today', tone: 'class', bar: true },
    { key: 'homework', href: '/teacher/homework', tone: 'class', bar: true },
    { key: 'marks', href: '/teacher/exams', tone: 'result', bar: true },
    { key: 'routine', href: '/teacher/routine', tone: 'class', bar: true },
    { key: 'classTime', href: '/teacher/class-time', tone: 'money' },
    { key: 'rollCall', href: '/teacher/attendance', tone: 'class' },
    { key: 'classResults', href: '/teacher/results', tone: 'result' },
    { key: 'progress', href: '/teacher/progress', tone: 'result' },
    { key: 'examRoutine', href: '/teacher/exam-routine', tone: 'class' },
    { key: 'materials', href: '/teacher/materials', tone: 'class' },
    { key: 'notices', href: '/teacher/notices', tone: 'talk' },
    { key: 'meetings', href: '/teacher/meetings', tone: 'talk' },
    { key: 'voice', href: '/teacher/voice-notes', tone: 'talk' },
    { key: 'tasks', href: '/teacher/tasks', tone: 'class' },
    { key: 'visitors', href: '/teacher/visitors', tone: 'talk' },
    { key: 'records', href: '/teacher/records', tone: 'talk' },
    { key: 'unpaid', href: '/teacher/monthly-unpaid', tone: 'money' },
    { key: 'ai', href: '/study-buddy', tone: 'talk' },
  ],
};
