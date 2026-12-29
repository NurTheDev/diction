import 'server-only';
import { CenterSettings } from '@/models/CenterRecords';
import { Editorial } from '@/models/Editorial';
import { PracticeTest } from '@/models/PracticeTest';
import { PublicSheet } from '@/models/PublicSheet';

/**
 * Ready-made articles, notices, practice tests and PDF sheets (src/data/starter). An administrator adds them with
 * one press. Each is offered once: what was added, or turned down, is remembered in the center settings, so a
 * deleted one never comes back and one the owner changed is never written over.
 */
export const STARTER_KINDS = ['blogs', 'notices', 'tests', 'sheets'] as const;
export type StarterKind = typeof STARTER_KINDS[number];
export type StarterCounts = Record<StarterKind, number>;

const load = async () => {
  const [blogs, notices, tests, sheets] = await Promise.all([import('@/data/starter/blogs.json'), import('@/data/starter/notices.json'), import('@/data/starter/tests.json'), import('@/data/starter/sheets.json')]);
  return { blogs: blogs.default, notices: notices.default, tests: tests.default, sheets: sheets.default };
};
async function waiting() {
  const [all, settings] = await Promise.all([load(), CenterSettings.findOne({ key: 'main' }).select('starterSeen').lean<{ starterSeen?: string[] } | null>()]);
  const seen = new Set(settings?.starterSeen);
  const left = <T extends { slug: string }>(kind: StarterKind, rows: T[]) => rows.filter((row) => !seen.has(`${kind}/${row.slug}`));
  return { blogs: left('blogs', all.blogs), notices: left('notices', all.notices), tests: left('tests', all.tests), sheets: left('sheets', all.sheets) };
}
export async function starterCounts(): Promise<StarterCounts> {
  const left = await waiting();
  return { blogs: left.blogs.length, notices: left.notices.length, tests: left.tests.length, sheets: left.sheets.length };
}
export const starterTotal = (counts: StarterCounts) => STARTER_KINDS.reduce((sum, kind) => sum + counts[kind], 0);

/** Puts everything still waiting on the website, or (`skip`) only remembers that it is not wanted. */
export async function addStarter(userId: string, skip = false, now = new Date()): Promise<StarterCounts> {
  const left = await waiting(), added: StarterCounts = { blogs: 0, notices: 0, tests: 0, sheets: 0 };
  if (!skip) {
    await Promise.all([Editorial.init(), PracticeTest.init(), PublicSheet.init()]);
    // One second apart, so the lists keep the order of the files.
    let second = 0;
    const at = () => { const time = new Date(now.getTime() - 1000 * second++); return { createdAt: time, updatedAt: time }; };
    const put = async (kind: StarterKind, work: () => Promise<unknown>) => {
      // The slug is unique, also against the Recycle Bin: a second press at the same moment adds nothing.
      try { await work(); added[kind]++; } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
    };
    const files = left.sheets.length ? (await import('@/data/starter/sheet-files.json')).default as Record<string, string> : {};
    // Sheets first: two articles link to them.
    for (const { slug, title, description, className, subject } of left.sheets) {
      const data = Buffer.from(files[slug], 'base64');
      await put('sheets', () => PublicSheet.create({ slug, title, description, className, subject, data, bytes: data.length, published: true, createdBy: userId, ...at() }));
    }
    for (const blog of left.blogs) await put('blogs', () => Editorial.create({ ...blog, kind: 'blog', published: true, ...at() }));
    for (const notice of left.notices) await put('notices', () => Editorial.create({ ...notice, kind: 'notice', published: true, ...at() }));
    for (const test of left.tests) await put('tests', () => PracticeTest.create({ ...test, published: true, createdBy: userId, ...at() }));
  }
  const keys = STARTER_KINDS.flatMap((kind) => left[kind].map((row) => `${kind}/${row.slug}`));
  await CenterSettings.updateOne({ key: 'main' }, { $addToSet: { starterSeen: { $each: keys } } }, { upsert: true });
  return added;
}
