import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/app/[locale]/admin/center-exams/[id]/page.tsx','utf8');
const css=readFileSync('src/styles/admin/exam-workspace.css','utf8');
assert.ok(page.includes('<main className="exam-detail-page">'));
assert.ok(page.includes('<div className="exam-detail-setup">'));
for(const section of ['exam-detail-subjects','exam-detail-edit','exam-detail-marks','exam-detail-publish','exam-detail-results'])
  assert.ok(page.includes(section),`the existing ${section} stays on the page`);
for(const existing of ['<ExamShapeForm','<ExamGuestForm','<ExamMarksPanel','<PublishCenterExam','<ExamResultsTable','<ExamSummaryPanel'])
  assert.ok(page.includes(existing),`the ${existing} workflow is still mounted`);
assert.ok(!page.includes('<ExamFeePanel'),'fee and receipt management stays in the exam-only directory, not the marks page');
assert.ok(page.includes('blockIncomplete={view.strictReadiness&&!readiness.ready}'),'mixed-subject publication is gated before opening the dialog');
assert.ok(/\.exam-detail-marks \.center-exam-grid \{\s*width: 100%;\s*min-width: max-content;/.test(css),
  'a short marks grid fills its panel, while a wide one scrolls');
assert.ok(css.includes('.exam-detail-setup:has(.center-exam-edit[open])'),
  'opening the shape editor gives it the whole row');
assert.ok(/\.exam-detail-page\s+\.admin-table:not\(\.list-table\)\s+tbody\s+td:nth-child\(n \+ 4\):not\(:last-child\)/.test(css),
  'phone CSS keeps every saved result column instead of hiding grades or ranks');
console.log('Exam detail layout: scoped hierarchy, readable grid, phone result columns and existing workflows preserved.');
