import 'server-only';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { parentUserIds } from '@/lib/attendance/notify';
import { pushConfigured, pushToUsers } from '@/lib/push/send';

/** #48 · Free web push to the student's parents who opted in. Never SMS; failures are logged, not thrown. */
export async function notifyVoiceNote(student: { _id: unknown; name: { bn: string; en?: string }; guardianPhone?: string; altPhone?: string }) {
  if (!pushConfigured()) return;
  try {
    const parents = await parentUserIds(student);
    if (!parents.length) return;
    await pushToUsers(parents, (locale) => {
      const text = (locale === 'en' ? en : bn).voiceNotes;
      const name = (locale === 'en' && student.name.en) || student.name.bn;
      return { title: text.pushTitle, body: text.pushBody.replace('{name}', name), url: `/${locale}/parent/voice-notes`, tag: `voice-${String(student._id)}` };
    });
  } catch (error) { console.error('[voice-notes] push failed:', (error as Error).message); }
}
