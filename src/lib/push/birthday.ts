import 'server-only';
import { dhakaDay } from '@/lib/admin/today';
import { connectDB } from '@/lib/db';
import { parentUserIds } from '@/lib/attendance/notify';
import { CenterStudent } from '@/models/CenterRecords';
import { User } from '@/models/User';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { birthdaysOn } from './rules';
import { claimPush, pushConfigured, pushToUsers } from './send';

/**
 * Roadmap #51 · each morning (07:05 job), a free push wishing every active student whose date of birth is
 * today a happy birthday: to the student's own login and to their parents. Once per student per person
 * per year (`PushLedger`). Students without a date of birth are simply skipped. Never SMS.
 */
export async function runBirthdays(options: { now?: Date } = {}): Promise<{ ran: false } | { ran: true; students: number; sent: number }> {
  if (!pushConfigured()) return { ran: false };
  await connectDB();
  const today = dhakaDay(options.now || new Date()), year = today.slice(0, 4);
  const pattern = new RegExp(`^\\d{4}-(${birthdaysOn(today).join('|')})$`);
  const students = await CenterStudent.find({ status: 'active', dob: pattern }).select('name guardianPhone altPhone').limit(300)
    .lean<{ _id: unknown; name: { bn: string; en?: string }; guardianPhone?: string; altPhone?: string }[]>();
  let sent = 0;
  for (const student of students) {
    const id = String(student._id);
    try {
      const own = await User.find({ role: 'student', active: true, centerStudent: student._id }).select('_id').limit(5).lean();
      const people = [...own.map((u) => ({ id: String(u._id), home: 'dashboard' })), ...(await parentUserIds(student)).map((u) => ({ id: u, home: 'parent' }))];
      for (const person of people) {
        if (!(await claimPush(`birthday:${year}:${id}:${person.id}`, person.id, 'birthday'))) continue;
        const result = await pushToUsers([person.id], (locale) => {
          const text = (locale === 'en' ? en : bn).push;
          const name = (locale === 'en' && student.name.en) || student.name.bn;
          return { title: text.birthdayTitle.replace('{name}', name), body: text.birthdayBody, url: `/${locale}/${person.home}`, tag: `birthday-${id}` };
        });
        sent += result.sent;
      }
    } catch (error) {
      console.error('[push] birthday wish failed for one student:', (error as Error).message);
    }
  }
  return { ran: true, students: students.length, sent };
}
