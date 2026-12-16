/** #33 · share a result: only the student's own card, only a stored grade, never an absent one, both languages. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const card=readFileSync('src/components/exams/report-card.tsx','utf8');
assert.ok(card.includes('{!result.absent&&<ShareResult'),'an absent result has nothing to share');
assert.ok(/shareText',\{name:student\.name,exam:result\.name,grade:result\.grade/.test(card),'the line quotes stored facts only');
const button=readFileSync('src/components/exams/share-result.tsx','utf8');
assert.ok(button.includes('navigator.share')&&button.includes('clipboard.writeText'),'share sheet, else copy');
for(const m of [bn,en] as unknown as {exams:{report:Record<string,string>}}[]){
  for(const k of ['share','shareCopied','shareText'])assert.ok(m.exams.report[k],`exams.report.${k}`);
  for(const p of ['{name}','{grade}','{percent}','{exam}','{brand}'])assert.ok(m.exams.report.shareText.includes(p),`shareText has ${p}`);
}
console.log('share-result: ok');
