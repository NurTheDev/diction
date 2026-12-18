import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page=readFileSync('src/app/[locale]/admin/center-exams/[id]/page.tsx','utf8');
const css=readFileSync('src/styles/admin/exam-workspace.css','utf8');
assert.ok(page.includes('<main className="exam-detail-page">'));
assert.ok(page.includes('<div className="exam-detail-setup">'));
for(const section of ['exam-detail-subjects','exam-detail-edit','exam-detail-marks','exam-detail-publish','exam-detail-results'])
  assert.ok(page.includes(section),`the existing ${section} stays on the page`);
for(const existing of ['<ExamShapeForm','<ExamGuestForm','<ExamMarksPanel','<ExamFeePanel','<PublishCenterExam','<ExamResultsTable','<ExamSummaryPanel'])
  assert.ok(page.includes(existing),`the ${existing} workflow is still mounted`);
assert.ok(css.includes('.exam-detail-marks .center-exam-grid { width: 100%; min-width: max-content; }'),
  'a short marks grid fills its panel, while a wide one scrolls');
assert.ok(css.includes('.exam-detail-setup:has(.center-exam-edit[open])'),
  'opening the shape editor gives it the whole row');
assert.ok(css.includes('.exam-detail-page .admin-table:not(.list-table) tbody td:nth-child(n + 4):not(:last-child)'),
  'phone CSS keeps every saved result column instead of hiding grades or ranks');
console.log('Exam detail layout: scoped hierarchy, readable grid, phone result columns and existing workflows preserved.');
