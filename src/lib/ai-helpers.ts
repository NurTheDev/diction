/**
 * #47 · AI helpers on the Gemini free tier. Off unless AI_HELPERS_ENABLED=true (and the existing AI
 * settings are ready); a daily cap counted in MongoDB; the answer is only ever a draft a person edits.
 * Phone numbers and e-mail addresses are removed from what staff type before it leaves the server.
 */
import { aiConfig, chatRequestBody, type AIConfig, type AIMessage } from './ai';
import { dhakaDay } from './admin/today';
import { AiDailyUse } from '@/models/AiDailyUse';

export const DEFAULT_DAILY_CAP = 30;

export function aiHelpersEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.AI_HELPERS_ENABLED === 'true';
}

export function dailyCap(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.AI_HELPERS_DAILY_CAP);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : DEFAULT_DAILY_CAP;
}

export function stripContacts(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/(?:\+?\d[\d\s().-]{6,}\d)/g, '[number]');
}

/** One use of today's allowance, atomically; false once the cap is reached. */
export async function claimAiUse(cap: number, now = new Date()): Promise<boolean> {
  const day = dhakaDay(now);
  // The unique day index is what turns a capped upsert into a refusal, so it must exist first.
  await AiDailyUse.init();
  try {
    const res = await AiDailyUse.updateOne({ day, count: { $lt: cap } }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + 40 * 86400000) } }, { upsert: true });
    return res.modifiedCount === 1 || res.upsertedCount === 1;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
}

export type DraftKind = 'notice' | 'sms';

export function draftMessages(kind: DraftKind, lang: 'bn' | 'en', topic: string): AIMessage[] {
  const language = lang === 'bn' ? 'Bangla' : 'English';
  const shape = kind === 'sms'
    ? 'one SMS of at most 300 characters, plain text, no links, no emoji'
    : 'a short notice for parents and students: a title line, then two to five short sentences, plain text';
  return [
    { role: 'system', content: `You write for Diction Coaching Center, a coaching centre in Bangladesh. Write ${shape} in ${language}. Be polite, clear and factual. Do not invent dates, fees or phone numbers: if one is needed and not given, write a blank like ___ for staff to fill in.` },
    { role: 'user', content: stripContacts(topic).slice(0, 400) },
  ];
}

export type DraftResult = { status: 'ok'; text: string } | { status: 'off' | 'cap' | 'provider' };
type Call = (config: AIConfig, body: Record<string, unknown>) => Promise<string | null>;

/** The one non-streaming provider call; injected in tests so they never reach the network. */
export const callProvider: Call = async (config, body) => {
  const r = await fetch(`${config.base}/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, stream: false }), signal: AbortSignal.timeout(25000) });
  if (!r.ok) return null;
  const data = await r.json().catch(() => null) as { choices?: { message?: { content?: string } }[] } | null;
  return data?.choices?.[0]?.message?.content?.trim() || null;
};

export async function draftText(kind: DraftKind, lang: 'bn' | 'en', topic: string, deps: { config?: AIConfig | null; call?: Call; env?: Record<string, string | undefined> } = {}): Promise<DraftResult> {
  const env = deps.env || process.env;
  const config = deps.config === undefined ? aiConfig() : deps.config;
  if (!aiHelpersEnabled(env) || !config) return { status: 'off' };
  if (!await claimAiUse(dailyCap(env))) return { status: 'cap' };
  const text = await (deps.call || callProvider)(config, chatRequestBody(config, draftMessages(kind, lang, topic), 1024));
  return text ? { status: 'ok', text: text.slice(0, kind === 'sms' ? 600 : 2000) } : { status: 'provider' };
}
