import 'server-only';
import { linkedClasses } from '@/lib/classes/class-whatsapp';
import { connectDB } from '@/lib/db';
import { clip, familyUrl, fillText, pickName, pushText, sendAll, subscribedFamilies, type PushJob } from './family';
import { pushConfigured } from './send';

/**
 * "Your class has a WhatsApp group, tap to join": once to each person for each group. It runs when a link is
 * saved and every morning, so a new student, one who changed shift, and everybody who moved up on 1 January
 * hears about the right group without anyone sending anything. Never an SMS.
 */
export async function runWhatsappInvites({ classId, deadline }: { classId?: string; deadline?: number } = {}): Promise<{ ran: false } | { ran: true; sent: number; failed: number }> {
  if (!pushConfigured()) return { ran: false };
  await connectDB();
  const classes = await linkedClasses(classId ? { _id: classId } : {});
  if (!classes.size) return { ran: true, sent: 0, failed: 0 };
  const families = await subscribedFamilies({ status: 'active', classGroup: { $in: [...classes.keys()] } });
  const jobs = families.flatMap((family): PushJob[] => {
    const group = classes.get(family.classGroup)?.(family.examShift, family.group);
    if (!group) return [];
    return family.people.map((person) => ({ user: person.id, kind: 'whatsapp', key: `whatsapp:${group.link.split('/').at(-1)}:${person.id}`, message: (locale) => ({
      title: fillText(pushText(locale).whatsappTitle, { class: group.ownName || pickName(group.name, locale) }), body: clip(pushText(locale).whatsappBody),
      url: familyUrl(locale, person.role), tag: 'whatsapp-group' }) }));
  });
  return { ran: true, ...(await sendAll(jobs, deadline)) };
}
