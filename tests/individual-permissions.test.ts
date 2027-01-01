import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { baseFeatureAccess, canChangeArchivedKind, canWriteScopedExam, featureAccess, featureOffered } from '../src/lib/admin/individual-permissions';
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
assert.equal(featureAccess('teacher',undefined,'visitors','read'),false,'visitor numbers stay closed until the owner opens them');
assert.equal(featureAccess('teacher',{visitors:'read'},'visitors','read'),true);
assert.equal(featureAccess('teacher',{visitors:'read'},'visitors','write'),false);
assert.equal(featureAccess('teacher',{visitors:'write'},'visitors','write'),true);
assert.equal(featureAccess('parent',{visitors:'write'},'visitors','read'),false);
assert.equal(featureAccess('staff',undefined,'visitors','write'),true,'the front desk always has the visitors');
assert(featureOffered('teacher','visitors')&&!featureOffered('staff','visitors')&&!featureOffered('teacher','content'),'the page offers a switch only where it changes something');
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
assert.equal(permitted('centerStudents','staff',{exams:'write',content:'write'}),false,'unrelated grants do not expose student records');
assert.equal(permitted('centerStudents','staff',{students:'read'}),true,'explicit student grant opens records');
assert.equal(featureAccess('teacher',{students:'write'},'students','write'),true,'teacher record grant is served by class-scoped portal');
assert.equal(featureAccess('teacher',{payments:'read'},'payments','write'),false);
assert.equal(featureAccess('teacher',{sms:'write'},'sms','write'),true);
assert.equal(featureAccess('teacher',{blog:'write'},'blog','read'),false,'unscoped admin content remains closed to teachers');
assert.equal(canChangeArchivedKind('staff',{blog:'none'},'editorial','blog'),false);
assert.equal(canChangeArchivedKind('staff',{blog:'none'},'editorial','notice'),true);

assert.equal(permitted('examRoutine','staff',{exams:'none'}),false,'revoked exam navigation includes routine');
assert.equal(permitted('notice','staff',{content:'none'}),false,'content query variants are hidden too');
assert.equal(permitted('faculty','staff',{content:'none'}),false);
assert.equal(permitted('blog','content_editor',{content:'read'}),true);
assert.equal(permitted('practice','exam_manager',{exams:'read'}),true);
for (const [file,pattern] of [
  ['src/actions/hero.ts', /requireFeaturePermission\('hero'\)/],
  ['src/actions/faculty.ts', /requireFeaturePermission\('faculty'\)/],
  ['src/components/exams/monthly-routine.tsx', /scope\.write&&<section/],
  ['src/app/[locale]/teacher/exams/[id]/page.tsx', /canWrite=\{scope\.write===true/],
  ['src/app/[locale]/admin/recycle-bin/page.tsx', /canRestore=\{canChangeArchivedKind/],
] as const) assert.match(readFileSync(file,'utf8'),pattern,`${file} must not offer writes to read-only people`);

const action=readFileSync('src/actions/individual-permissions.ts','utf8');
assert.match(action,/requireAdmin\(\)/);
assert.match(action,/role:\{\$in:\['teacher','staff','content_editor','exam_manager'\]\}/,'admin accounts are not editable via this action');
// Money reports: closed below admin, open to whoever is given them; a fee taker keeps only the daily page for their own drawer.
const reports=['reportsHub','reportsDaily','reportsMonthly','reportsAudit','reportsYear','reportsProfit','reportsMonthEnd'];
for(const key of reports){
  assert(permitted(key,'admin')&&!permitted(key,'staff')&&!permitted(key,'exam_manager'),`${key} is an admin's page`);
  assert(permitted(key,'staff',{reports:'read'})&&permitted(key,'content_editor',{reports:'read'}),`${key} opens with the grant`);
  assert.equal(permitted(key,'staff',{payments:'write'}),key==='reportsDaily');
  assert(!permitted(key,'teacher',{reports:'write'})&&!permitted(key,'teacher',{payments:'write'}),'never the teacher portal');
}
assert(!featureAccess('staff',{reports:'read'},'reports','write')&&featureAccess('staff',{reports:'write'},'reports','write'));
// What teachers are paid: the same, and never the teacher's own login.
assert(permitted('teacherPay','admin')&&!permitted('teacherPay','staff')&&!permitted('teacherPay','staff',{payments:'write',reports:'write'})&&permitted('teacherPay','staff',{teacherPay:'read'}));
assert(!permitted('teacherPay','teacher',{teacherPay:'write'}));
for(const page of ['','qr/','screen/','print/'])assert.match(readFileSync(`src/app/[locale]/admin/teacher-pay/${page}page.tsx`,'utf8'),/requireFeaturePage\('teacherPay'\)/);
for(const page of ['','year/','monthly/','receipt-audit/','profit/','month-end/'])
  assert.match(readFileSync(`src/app/[locale]/admin/reports/${page}page.tsx`,'utf8'),/await requireFeaturePage\('reports'\)|requireFeaturePage\('reports'\)/);
assert.match(readFileSync('src/app/[locale]/admin/reports/daily/page.tsx','utf8'),/!reader \? admin\.id/,'without the grant the day shows one drawer');
assert.match(action,/individualFeatures\.includes\(feature\)/,'reject arbitrary field keys');
assert.match(action,/id===actor\.id/,'no self escalation');
const auth=readFileSync('src/lib/current-user.ts','utf8');
assert.match(auth,/mustChangePassword featurePermissions/,'read the live DB setting for each request');
const exam=readFileSync('src/lib/exams/exam-actor.ts','utf8');
assert.match(exam,/teacherClassGroups\(base\.userId\)/,'teacher access stays class scoped');
const marks=readFileSync('src/actions/center-exams.ts','utf8');
assert.match(marks,/scope\(scope_=>scope_\.write===true\)/,'marks writes must check individual permission');
const teacherPage=readFileSync('src/app/[locale]/teacher/records/page.tsx','utf8');
const teacherBoundary=readFileSync('src/lib/portal/teacher-record-access.ts','utf8');
const teacherActions=readFileSync('src/actions/teacher-records.ts','utf8');
const cash=readFileSync('src/lib/center/cash-batch.ts','utf8');
const sms=readFileSync('src/app/api/admin/sms/send/route.ts','utf8');
assert.match(teacherPage,/classGroup:\{\$in:classes\}/,'a teacher list cannot enumerate other classes');
assert.match(teacherPage,/\{\.\.\.filter,_id:query\.student\}/,'a forged profile id stays in the class filter');
assert.match(teacherBoundary,/CenterStudent\.findOne\(\{_id:id,classGroup:\{\$in:groups\},status:/,'every teacher action checks the live student/class relation');
assert.match(teacherActions,/CenterStudent\.updateOne\(\{_id:id,classGroup:\{\$in:groups\},status:/,'contact writes repeat the class check atomically');
assert.match(cash,/scopeTeacher&&!await CenterClassGroup\.exists\(\{_id:student\.classGroup,teachers:scopeTeacher\}\)\.session\(session\)/,'payment transactions enforce live class assignment');
assert.match(sms,/input\.source!=='student'\|\|input\.mode==='retry'\|\|input\.templateKey!=='custom'/,'teachers cannot send to whole classes or retry someone else’s batch');
assert.match(sms,/requireTeacherStudent\('sms',input\.id,'write'\)/,'a teacher SMS must address an assigned student');
const proxy=readFileSync('src/proxy.ts','utf8');
assert.match(proxy,/admin: \['superadmin', 'admin', 'staff', 'content_editor', 'exam_manager'\]/,'the teacher portal cannot enter the admin workspace');
console.log('Individual permissions: defaults, granular grants, server guards and assigned-class teacher boundaries passed.');
