import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/app/[locale]/admin/leads/[id]/page.tsx','utf8');
const shared=readFileSync('src/components/admin/leads-ui.tsx','utf8');
const css=readFileSync('src/styles/admin/ux-focused-pages.css','utf8');
const en=JSON.parse(readFileSync('src/messages/en.json','utf8'));
const bn=JSON.parse(readFileSync('src/messages/bn.json','utf8'));

assert.match(page,/className="visitor-profile-layout"/);
assert.match(page,/className="admin-panel visitor-profile-record"/);
assert.match(page,/className="admin-panel visitor-profile-work"/);
assert.match(page,/data-visitor-trial-main/);
assert.match(page,/<LeadDetailInline[^>]+ page\//);
assert.match(page,/<LeadRowControls[^>]+ profile\//);
assert.match(shared,/page \? \(\s*<div className="visitor-profile-data">/);
assert.match(shared,/fields\.slice\(0, 5\)/,'ID and date are still present in the record');
assert.match(shared,/fields\.slice\(5\)/);
assert.match(shared,/\) : \(\s*<dl>\s*\{fields\.filter/,'the drawer still has its own field list');
assert.match(shared,/!page&&<Link className="admin-mini-button" href=\{`\/admin\/leads\/\$\{seed\.id\}`\}/,'the drawer keeps its full-page link');
assert.match(shared,/<LeadHandoff\s+leadId=\{seed\.id\}/,'the drawer keeps its hand-off buttons');
assert.match(readFileSync('src/components/admin/lead-handoff.tsx','utf8'),/data-handoff-open="trial" href=\{`\/admin\/leads\/\$\{leadId\}\/trial`\}/,'and the trial link is one of them');
assert.match(css,/\.visitor-profile-layout\s*\{[^}]*align-items:start;/);
assert.match(css,/@media \(max-width:760px\)[^\n]*\.visitor-profile-layout \{ grid-template-columns:minmax\(0,1fr\); \}/);
assert.match(css,/@media \(max-width:520px\)[^\n]*\.visitor-profile-data-section dl \{ grid-template-columns:minmax\(0,1fr\); \}/);
for(const catalog of [en,bn]) for(const key of ['profileAbout','profileJourney']) {
  assert.ok(catalog.leads[key],`${key} must be translated`);
}
console.log('Visitor profile: grouped information, compact non-stretching work rail, mobile stacking and drawer controls remain separate.');
