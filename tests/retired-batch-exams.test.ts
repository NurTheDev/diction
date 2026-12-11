import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(path:string)=>readFileSync(path,'utf8');
const batches=read('src/app/[locale]/admin/batches/page.tsx');
assert.match(batches,/query\.view === "portal-exams"\) redirect/,'old bookmarked tab redirects');
assert.doesNotMatch(batches,/ExamForm|PublicationForm|Exam\.find|portalExamsTab/);
const forms=read('src/components/admin/academic-forms.tsx');
const actions=read('src/actions/academic.ts');
assert.doesNotMatch(forms,/\bExamForm\b|\bPublicationForm\b|\bcreateExam\b|\bpublishExam\b/);
assert.doesNotMatch(actions,/\bcreateExam\b|\bpublishExam\b|\bsaveMarks\b|Result\.findOneAndUpdate/,
  'retired action endpoints cannot still write batch exams or marks');
const teacher=read('src/app/[locale]/teacher/page.tsx');
const teacherForms=read('src/components/portal/teacher-forms.tsx');
assert.doesNotMatch(teacher,/\bExam\.find\b|\bexams: exams\b/);
assert.doesNotMatch(teacherForms,/\bsaveMarks\b|recordMarks|id="results"/);
assert.match(teacherForms,/saveAttendance/,'batch attendance remains');
const learner=read('src/lib/academic-read.ts');
const history=read('src/components/academic-history/history.tsx');
assert.doesNotMatch(learner,/\bExam\.find\b|\bResult\.find\b/);
assert.doesNotMatch(history,/\bResult\b|\bExam\b|tab=results/);
for(const role of ['dashboard','parent']){
 const route=read(`src/app/[locale]/${role}/history/page.tsx`);
 assert.match(route,/search\.tab==='results'\)redirect/);
 assert.ok(route.includes(`/${role}/results`),'old results-history bookmarks use the main exam results');
}
assert.match(read('src/lib/admin/recycle.ts'),/kind:'exam'/,
  'historical records remain recoverable; retiring this UI must not delete stored results');
assert.match(read('src/models/Academic.ts'),/export const Exam=/);
assert.match(read('src/app/[locale]/admin/center-exams/page.tsx'),/ExamShapeForm/,
  'the main exam system remains available');
console.log('Retired batch exams: no duplicate admin form, write action or portal marks/results; attendance, main exams and historical data preserved.');
