import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { baseFeatureAccess, canChangeArchivedKind, canWriteScopedExam, featureAccess } from '../src/lib/admin/individual-permissions';
import { permitted } from '../src/components/admin/nav-items';

assert.equal(baseFeatureAccess('teacher','exams'),'write');
assert.equal(baseFeatureAccess('teacher','content'),'none');
assert.equal(baseFeatureAccess('staff','exams'),'read');
assert.equal(featureAccess('staff',undefined,'content','read'),true,'legacy staff view stays intact');
assert.equal(featureAccess('staff',undefined,'content','write'),false,'legacy staff cannot author');
assert.equal(featureAccess('exam_manager',undefined,'exams','write'),true,'existing manager authoring stays intact');
assert.equal(featureAccess('teacher',{exams:'none'},'exams','read'),false,'explicit denial wins over default role');
assert.equal(featureAccess('teacher',{exams:'read'},'exams','write'),false,'teacher may view own exams without writing');
assert.equal(canWriteScopedExam('staff',undefined),true,'existing staff routine and marks authoring remains');
assert.equal(canWriteScopedExam('staff',{exams:'inherit'}),true);
assert.equal(canWriteScopedExam('staff',{exams:'read'}),false,'explicit read mode removes staff scoped writes');
assert.equal(canWriteScopedExam('staff',{exams:'none'}),false);
assert.equal(featureAccess('staff',{exams:'write'},'exams','write'),true,'explicit grant allows staff to author exam work');
assert.equal(featureAccess('staff',{content:'write'},'content','write'),true);
assert.equal(featureAccess('staff',{content:'none'},'content','read'),false);
assert.equal(featureAccess('admin',{exams:'none'},'exams','write'),true,'the editor cannot strip administrator access');
assert.equal(featureAccess('student',{content:'write'},'content','read'),false,'student cannot enter staff screens even with a malformed grant');
assert.equal(featureAccess('teacher',{content:'write'},'content','read'),false,'teacher grants cannot open unscoped admin content');
assert.equal(canChangeArchivedKind('staff',undefined,'modelTest'),true,'old staff archiving remains available');
assert.equal(canChangeArchivedKind('staff',{exams:'read'},'modelTest'),false,'explicit read-only revokes archiving');
assert.equal(canChangeArchivedKind('staff',{content:'none'},'editorial'),false);
assert.equal(permitted('centerExams','exam_manager',{exams:'none'}),false);
assert.equal(permitted('blog','content_editor',{content:'none'}),false);
assert.equal(canChangeArchivedKind('staff',undefined,'modelTest'),true,'old staff archiving remains available');
assert.equal(canChangeArchivedKind('staff',{exams:'read'},'modelTest'),false,'explicit read-only revokes archiving');
assert.equal(canChangeArchivedKind('staff',{content:'none'},'editorial'),false);
assert.equal(permitted('centerExams','staff',{exams:'write'}),true);
assert.equal(permitted('centerStudents','staff',{exams:'write',content:'write'}),false,'no grant for private student records');

assert.equal(permitted('examRoutine','staff',{exams:'none'}),false,'revoked exam navigation includes routine');
assert.equal(permitted('notice','staff',{content:'none'}),false,'content query variants are hidden too');
assert.equal(permitted('faculty','staff',{content:'none'}),false);
assert.equal(permitted('blog','content_editor',{content:'read'}),true);
assert.equal(permitted('practice','exam_manager',{exams:'read'}),true);
for (const [file,pattern] of [
  ['src/actions/hero.ts', /requireStaffPermission\('content'\)/],
  ['src/actions/faculty.ts', /requireStaffPermission\('content'\)/],
  ['src/components/exams/monthly-routine.tsx', /scope\.write&&<section/],
  ['src/app/[locale]/teacher/exams/[id]/page.tsx', /canWrite=\{scope\.write===true/],
  ['src/app/[locale]/admin/recycle-bin/page.tsx', /canRestore=\{canChangeArchivedKind/],
] as const) assert.match(readFileSync(file,'utf8'),pattern,`${file} must not offer writes to read-only people`);

const action=readFileSync('src/actions/individual-permissions.ts','utf8');
assert.match(action,/requireAdmin\(\)/);
assert.match(action,/role:\{\$in:\['teacher','staff','content_editor','exam_manager'\]\}/,'admin accounts are not editable via this action');
assert.match(action,/individualFeatures\.includes\(feature\)/,'reject arbitrary field keys');
assert.match(action,/id===actor\.id/,'no self escalation');
const auth=readFileSync('src/lib/current-user.ts','utf8');
assert.match(auth,/mustChangePassword featurePermissions/,'read the live DB setting for each request');
const exam=readFileSync('src/lib/exams/exam-actor.ts','utf8');
assert.match(exam,/teacherClassGroups\(base\.userId\)/,'teacher access stays class scoped');
const marks=readFileSync('src/actions/center-exams.ts','utf8');
assert.match(marks,/scope\(scope_=>scope_\.write===true\)/,'marks writes must check individual permission');
console.log('Individual permission defaults, explicit revocations/grants, scoped marks and server guards passed.');
