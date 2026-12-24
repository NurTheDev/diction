import 'server-only';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { connectDB } from '@/lib/db';
import { CenterSettings } from '@/models/CenterRecords';
import { User } from '@/models/User';
import { pushConfigured, pushToUsers } from './send';

export type OfficeEvent = 'admission' | 'trial' | 'message' | 'practice' | 'callback';
const PAGES: Record<OfficeEvent, string> = { admission: 'admissions?status=pending', trial: 'messages', message: 'messages', practice: 'leads', callback: 'leads' };

/**
 * A family is waiting for the office: tell everyone who can open that screen (super admin, admin, front
 * desk) and has notifications on. No name or number travels to a lock screen. Never throws, never an SMS;
 * call it inside `after()` so the family's own form is not slowed.
 */
export async function notifyOffice(event: OfficeEvent): Promise<void> {
  if (!pushConfigured()) return;
  try {
    await connectDB();
    const disabled = (await CenterSettings.findOne({ key: 'main' }).select('disabledRoles').lean<{ disabledRoles?: string[] } | null>())?.disabledRoles || [];
    const staff = await User.find({ role: { $in: ['superadmin', 'admin', 'staff'].filter((role) => !disabled.includes(role)) }, active: true, mustChangePassword: { $ne: true } })
      .select('_id').limit(100).lean();
    await pushToUsers(staff.map((person) => String(person._id)), (locale) => {
      const text = (locale === 'en' ? en : bn).push.office;
      return { title: text.title, body: text[event], url: `/${locale}/admin/${PAGES[event]}`, tag: `office-${event}` };
    });
  } catch (error) {
    console.error('[push] office alert failed:', (error as Error).message);
  }
}
