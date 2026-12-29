/** The ready-made website content (src/data/starter) passes the same rules as what an administrator types. */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import blogs from '../src/data/starter/blogs.json';
import notices from '../src/data/starter/notices.json';
import tests from '../src/data/starter/tests.json';
import sheets from '../src/data/starter/sheets.json';
import files from '../src/data/starter/sheet-files.json';
import { OLD_NOTICE_DAYS, oldNoticeAge, oldNoticeFilter } from '../src/lib/content/old-notices';
import { cleanHtml } from '../src/lib/sanitize';
import { editorialSchema } from '../src/schemas/editorial';
import { practiceTestSchema } from '../src/schemas/practice-test';
import { isPublicPdf, MAX_PUBLIC_SHEET_BYTES, publicSheetSchema } from '../src/schemas/public-sheet';
import { DEFAULT_EXAM_DAYS } from '../src/lib/content/home-season';

const bangla = /[\u0980-\u09ff]/;
for (const row of [...blogs, ...notices] as { slug: string; title: Text; summary: Text; body?: Text; category?: Text; tags?: string[]; imageUrl?: string; sheetSlug?: string }[]) {
  const body = row.body || { bn: '', en: '' }, category = row.category || { bn: '', en: '' };
  const parsed = editorialSchema.safeParse({ kind: row.body ? 'blog' : 'notice', slug: row.slug, titleBn: row.title.bn, titleEn: row.title.en, summaryBn: row.summary.bn, summaryEn: row.summary.en, bodyBn: body.bn, bodyEn: body.en,
    categoryBn: category.bn, categoryEn: category.en, tags: (row.tags || []).join(', '), imageUrl: row.imageUrl || '', sheetSlug: row.sheetSlug || '', videoUrl: '', order: 0, published: true });
  assert.ok(parsed.success, `${row.slug}: ${parsed.error}`);
  for (const text of [row.title, row.summary, ...(row.body ? [row.body, category] : [])]) { assert.match(text.bn, bangla, row.slug); assert.ok(text.en && !bangla.test(text.en), `${row.slug}: the English text is English`); }
  // Nothing the page would throw away, and every link stays in its own language.
  for (const locale of ['bn', 'en'] as const) {
    assert.equal(cleanHtml(body[locale]).replaceAll(' rel="noopener noreferrer"', '').replace(/&amp;/g, '&'), body[locale].replace(/&amp;/g, '&'), `${row.slug} ${locale}`);
    for (const [, href] of body[locale].matchAll(/href="([^"]+)"/g)) assert.ok(href.startsWith(`/${locale}/`), href);
  }
  if (row.body) assert.ok(row.imageUrl && existsSync(`public${row.imageUrl}`), `${row.slug} has its picture`);
  if (row.sheetSlug) assert.ok(sheets.some((sheet) => sheet.slug === row.sheetSlug), row.sheetSlug);
}
type Text = { bn: string; en: string };
// The article, the notice and the countdown of the front page name the same first day.
assert.equal(DEFAULT_EXAM_DAYS.ssc, '2027-03-14');
for (const text of [blogs.find((row) => row.slug.startsWith('ssc-2027'))!.body.en, notices.find((row) => row.slug.startsWith('ssc-2027'))!.summary.en]) assert.ok(text.includes('14 March'));

const right = [0, 0, 0, 0];
for (const { slug, ...test } of tests) {
  const parsed = practiceTestSchema.safeParse(test);
  assert.ok(parsed.success, `${slug}: ${parsed.error}`);
  for (const question of test.questions) { assert.equal(new Set(question.options).size, 4, question.prompt); assert.ok(question.explanation, question.prompt); right[question.correct]++; }
}
assert.ok(Math.max(...right) - Math.min(...right) <= tests.length, `the right answer sits in every place about equally often: ${right}`);
for (const grade of ['4', '5', '6', '7', '8', '9', '10', '11', '12']) assert.ok(tests.some((test) => test.grade === grade), `class ${grade} has a test`);

for (const sheet of sheets) {
  const { slug, title, description, className, subject } = sheet;
  assert.ok(publicSheetSchema.safeParse({ titleBn: title.bn, titleEn: title.en, descriptionBn: description.bn, descriptionEn: description.en, className, subject }).success, slug);
  const bytes = Buffer.from((files as Record<string, string>)[slug], 'base64');
  assert.ok(isPublicPdf(bytes) && bytes.length < MAX_PUBLIC_SHEET_BYTES, slug);
}
for (const rows of [blogs, notices, tests, sheets]) assert.equal(new Set(rows.map((row) => row.slug)).size, rows.length);

// Old notices: two months without a touch; drafts and articles never.
const now = new Date('2027-03-31T06:00:00Z'), ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
assert.equal(oldNoticeAge({ kind: 'notice', published: true, updatedAt: ago(OLD_NOTICE_DAYS) }, now), 0);
assert.equal(oldNoticeAge({ kind: 'notice', published: true, updatedAt: ago(OLD_NOTICE_DAYS + 15) }, now), OLD_NOTICE_DAYS + 15);
assert.equal(oldNoticeAge({ kind: 'notice', published: false, updatedAt: ago(400) }, now), 0);
assert.equal(oldNoticeAge({ kind: 'blog', published: true, updatedAt: ago(400) }, now), 0);
assert.deepEqual(oldNoticeFilter(now), { kind: 'notice', published: true, updatedAt: { $lt: ago(OLD_NOTICE_DAYS) } });
console.log(`starter content: ok (${blogs.length} articles, ${notices.length} notices, ${tests.length} tests, ${sheets.length} sheets)`);
