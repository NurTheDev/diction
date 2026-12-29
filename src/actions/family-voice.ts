'use server';
/** A guardian writes to the owner; only a super admin reads it and answers. */
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import mongoose from 'mongoose';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { getAdmin } from '@/lib/admin/guard';
import { getPortalUser } from '@/lib/portal-guard';
import { pushToUsers } from '@/lib/push/send';
import { checkRateLimit } from '@/lib/rate-limit';
import { VOICE_KINDS, type VoiceKind } from '@/lib/family/voice-kinds';
import { FamilyVoice } from '@/models/FamilyVoice';
import { User } from '@/models/User';

const refresh = () => { for (const lang of ['bn', 'en']) for (const page of ['parent/suggest', 'admin/family-voice', 'admin']) revalidatePath(`/${lang}/${page}`); };

/** With `hidden` the name is not stored anywhere, so nobody can look it up later and no answer can come back. */
export async function sendVoice(input: { kind: string; text: string; hidden: boolean }): Promise<boolean> {
  try {
    const user = await getPortalUser('parent'), text = String(input.text || '').trim();
    if (!user || !VOICE_KINDS.includes(input.kind as VoiceKind) || text.length < 5 || text.length > 1500 || !await checkRateLimit(`voice:${user.id}`, 5)) return false;
    const own = input.hidden ? null : await User.findById(user.id).select('name phone').lean<{ name?: string; phone?: string } | null>();
    await FamilyVoice.create({ kind: input.kind as VoiceKind, text, ...(own ? { by: user.id, name: own.name || '', phone: own.phone || '' } : {}) });
    after(async () => {
      const owners = await User.find({ role: 'superadmin', active: true }).select('_id').limit(20).lean();
      // The lock screen says that somebody wrote, never who or what.
      await pushToUsers(owners.map((one) => String(one._id)), (locale) => ({ title: (locale === 'en' ? en : bn).push.office.title, body: (locale === 'en' ? en : bn).push.office.voice, url: `/${locale}/admin/family-voice`, tag: 'family-voice' }));
    });
    refresh();
    return true;
  } catch (error) { console.error('VOICE_FAILED', error instanceof Error ? error.name : ''); return false; }
}

async function owner() { const user = await getAdmin(); return user?.role === 'superadmin' ? user : null; }
export async function answerVoice(id: string, reply: string): Promise<boolean> {
  try {
    const text = String(reply || '').trim();
    if (!await owner() || !mongoose.isValidObjectId(id) || !text || text.length > 1000) return false;
    const done = await FamilyVoice.findOneAndUpdate({ _id: id, by: { $exists: true } }, { $set: { reply: text, repliedAt: new Date(), done: true } }).select('by').lean<{ by?: unknown } | null>();
    if (!done?.by) return false;
    after(() => pushToUsers([String(done.by)], (locale) => ({ title: (locale === 'en' ? en : bn).push.voiceReply, body: '', url: `/${locale}/parent/suggest`, tag: `voice-${id}` })));
    refresh();
    return true;
  } catch (error) { console.error('VOICE_REPLY_FAILED', error instanceof Error ? error.name : ''); return false; }
}
export async function closeVoice(id: string, done: boolean): Promise<boolean> {
  try {
    if (!await owner() || !mongoose.isValidObjectId(id)) return false;
    const result = await FamilyVoice.updateOne({ _id: id }, { $set: { done: done === true } });
    refresh();
    return result.matchedCount === 1;
  } catch { return false; }
}
