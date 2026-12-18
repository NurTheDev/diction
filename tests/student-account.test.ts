/**
 * UX-A · Student account auto-provisioning — pure rules, schema validation and security invariants.
 *
 * Run: npm run test:student:account (also wired into `npm test` / `test:unit:core`)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  duplicateAccountField,
  generateTemporaryPassword,
  preferredIdentifier,
  studentLoginId,
} from '../src/lib/center/student-account';
import { centerStudentSchema, centerStudentEditSchema } from '../src/schemas/center';
import { loginSchema } from '../src/schemas/auth';
import { securePassword } from '../src/schemas/recovery';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const read = (file: string): string => readFileSync(file, 'utf8');

// ── 1. Temporary passwords: unique, CSPRNG-shaped, unambiguous, always all three classes ──────────
const seen = new Set<string>();
for (let i = 0; i < 500; i += 1) {
  const password = generateTemporaryPassword();
  assert.match(password, /^[ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789]{4}$/);
  assert.match(password, /[ABCDEFGHJKMNPQRSTUVWXYZ]/, 'carries an uppercase letter');
  assert.match(password, /[abcdefghjkmnpqrstuvwxyz]/, 'carries a lowercase letter');
  assert.match(password, /[23456789]/, 'carries a digit');
  assert.ok(!/[0O1lI]/.test(password), 'no ambiguous glyph a parent could misread');
  assert.ok(Buffer.byteLength(password, 'utf8') <= 72, 'fits bcrypt\'s 72-byte ceiling');
  assert.ok(loginSchema.shape.password.safeParse(password).success, 'accepted at sign-in');
  assert.ok(securePassword.safeParse(password).success, 'meets the 12+ character rule too');
  seen.add(password);
}
assert.equal(seen.size, 500, '500 generated passwords are 500 distinct secrets — never a shared default');

/* Even a degenerate RNG pinned at either edge still yields upper + lower + digit because the three
   guaranteed slots are written after the draw. */
for (const pick of [() => 0, (max: number) => max - 1]) {
  const password = generateTemporaryPassword(pick);
  assert.match(password, /[ABCDEFGHJKMNPQRSTUVWXYZ]/);
  assert.match(password, /[abcdefghjkmnpqrstuvwxyz]/);
  assert.match(password, /[23456789]/);
}

// ── 2. Sign-in identifier selection: email → own phone → student ID, including shared phones ───────
assert.deepEqual(
  preferredIdentifier({ email: '  Rahim@Example.COM ', studentPhone: '01712345678', studentId: 'DC-10000001' }),
  { kind: 'email', value: 'rahim@example.com' },
);
assert.deepEqual(
  preferredIdentifier({ email: '', studentPhone: '01712345678', studentId: 'DC-10000001' }),
  { kind: 'phone', value: '01712345678' },
);
assert.deepEqual(
  preferredIdentifier({ email: '', studentPhone: '01712345678', phoneUsable: false, studentId: 'DC-10000001' }),
  { kind: 'studentId', value: 'DC-10000001' },
  'a sibling\'s shared phone never becomes the sign-in id when it could not be stored',
);
assert.deepEqual(
  preferredIdentifier({ email: '', studentPhone: '', studentId: 'DC-10000001' }),
  { kind: 'studentId', value: 'DC-10000001' },
  'a student with neither email nor phone still gets working credentials',
);
assert.equal(studentLoginId(' DC-12345678 '), 'dc-12345678', 'loginId matches authorize() lowercasing');

// ── 3. Duplicate-key mapping names the field the operator can fix ─────────────────────────────────
assert.equal(duplicateAccountField({ code: 11000, keyPattern: { email: 1 } }), 'email');
assert.equal(duplicateAccountField({ code: 11000, keyPattern: { phone: 1 } }), 'studentPhone');
assert.equal(duplicateAccountField({ code: 11000, keyPattern: { centerStudent: 1 } }), 'portalAccount');
assert.equal(duplicateAccountField({ code: 11000, message: 'E11000 duplicate key error index: email_1' }), 'email');
assert.equal(duplicateAccountField(new Error('network')), null);

// ── 4. Schema: email optional and backwards compatible, normalized, validated ─────────────────────
const baseStudent = {
  nameBn: 'রাহিম উদ্দিন',
  nameEn: 'Rahim Uddin',
  classGroup: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  roll: '',
  school: '',
  guardianName: 'করিম উদ্দিন',
  guardianPhone: '01712345678',
  studentPhone: '',
  altPhone: '',
  address: '',
  admissionDate: '2026-12-06',
  startYear: '2026',
  startMonth: '12',
  monthlyFee: '1500',
  notes: '',
};
const withoutEmail = centerStudentSchema.safeParse(baseStudent);
assert.ok(withoutEmail.success && withoutEmail.data.email === '', 'older callers without email still parse');
const withEmail = centerStudentSchema.safeParse({ ...baseStudent, email: '  Student@Example.COM ' });
assert.ok(withEmail.success && withEmail.data.email === 'student@example.com');
const badEmail = centerStudentSchema.safeParse({ ...baseStudent, email: 'not-an-email' });
assert.ok(!badEmail.success && badEmail.error.issues.some((i) => i.path[0] === 'email'));
const editParsed = centerStudentEditSchema.safeParse({
  nameBn: baseStudent.nameBn,
  nameEn: baseStudent.nameEn,
  guardianName: baseStudent.guardianName,
  guardianPhone: baseStudent.guardianPhone,
  studentPhone: '',
  altPhone: '',
  roll: '',
  school: '',
  address: '',
  notes: '',
  admissionDate: '',
});
assert.ok(editParsed.success && editParsed.data.email === '', 'edit schema also defaults email to empty');

// ── 5. Security & atomicity invariants in the write/auth path ─────────────────────────────────────
const actions = read('src/actions/center-students.ts');
const createDoor = actions.slice(actions.indexOf('export async function createCenterStudent('), actions.indexOf('export async function updateCenterStudent('));
assert.ok(createDoor.includes('session.withTransaction'), 'student + account are written in one transaction');
const txBody = createDoor.slice(createDoor.indexOf('await session.withTransaction('), createDoor.indexOf('refresh();refreshClass(p.classGroup)'));
assert.ok(txBody.indexOf('CenterStudent.create(') < txBody.indexOf('User.create('), 'both writes sit inside the same transaction');
assert.ok(txBody.includes('mustChangePassword:true'), 'new accounts must change password on first login');
assert.ok(txBody.includes("action:'student.account.create'"), 'account creation is logged');
const logLines = txBody.split('\n').filter((line) => line.includes('CenterActivityLog.create'));
assert.ok(logLines.every((line) => !line.includes('temporaryPassword') && !line.includes('passwordHash')), 'no plaintext or hash ever reaches the activity log');
assert.ok(actions.includes('export async function provisionStudentAccount('), 'older students without a login have a provisioning door');

const auth = read('src/lib/auth.ts');
assert.ok(auth.includes('{ loginId: identifier }') && auth.includes('mustChangePassword: user.mustChangePassword === true'));
const config = read('src/lib/auth.config.ts');
assert.ok(config.includes('token.mustChangePassword') && config.includes('mustChangePassword = token.mustChangePassword === true'));
const proxy = read('src/proxy.ts');
assert.ok(proxy.includes('user?.mustChangePassword') && proxy.includes('/account/security') && proxy.includes("searchParams.set('forced', '1')"));
const portalGuard = read('src/lib/portal-guard.ts');
assert.ok(portalGuard.includes('!user.mustChangePassword'), 'server actions/pages fail closed behind a temp password');
const adminGuard = read('src/lib/admin/guard.ts');
assert.ok(adminGuard.includes('user.mustChangePassword'), 'admin guard also refuses forced-change sessions');
const change = read('src/actions/change-password.ts');
assert.ok(change.includes('mustChangePassword: false'), 'changing the password clears the forced flag');
assert.ok(change.includes('bcrypt.compare(v.data.password, user.passwordHash)'), 're-using the temporary password is refused');
// Roadmap #3 · an admission form becomes a student in the same transaction, once, and only by an admin.
assert.ok(createDoor.includes("const sourceAdmission=sourceLead?'':String(form.get('sourceAdmission')||'')"), 'an admission source is ignored on the staff trial path');
assert.ok(createDoor.includes("sourceLead?await getFeaturePermission('students','write'):await requireAdmin()"), 'so enrolling from an admission stays admin-only');
assert.ok(txBody.includes("Admission.updateOne({_id:sourceAdmission,status:{$in:['pending','contacted','approved']}},{$set:{status:'enrolled'}},{session})"), 'the admission is claimed inside the transaction, and only from an open status');
assert.ok(txBody.indexOf('CenterStudent.create(') < txBody.indexOf('Admission.updateOne('), 'after the student exists, so a failed claim rolls the student back');
assert.ok(txBody.includes("throw new Error('ADMISSION_CHANGED')") && createDoor.includes("if(message==='ADMISSION_CHANGED')return {status:'conflict',fields:['sourceAdmission']}"), 'a second enrolment of the same form is refused, not doubled');
const studentsPage = read('src/app/[locale]/admin/students/page.tsx');
assert.ok(studentsPage.includes("query.admission&&['admin','superadmin'].includes(admin.role)") && studentsPage.includes("status:{$in:['pending','contacted','approved','enrolled']}"), 'the handoff is admin-only; an enrolled source remains readable so a post-save refresh does not erase one-time credentials');
const formSource = read('src/components/admin/center-forms.tsx');
assert.ok(formSource.includes("sourceAdmission?.status==='enrolled'") && formSource.includes('data-admission-already-enrolled'),
  'a reopened enrolled source clearly cannot be submitted again; only the action claims open admissions');
assert.ok(formSource.includes('name="sourceAdmission"') && formSource.includes('{!sourceLead&&!sourceAdmission&&<'), 'the form carries the admission and hides "add another" so one form cannot claim it twice');
assert.ok(formSource.includes('StudentCredentialsCard') && formSource.includes('state.credentials'), 'credentials are shown once after creation');

// ── 6. Both catalogs carry the account door and forced-change words ───────────────────────────────
for (const [lang, catalog] of [['bn', bn], ['en', en]] as const) {
  assert.ok(Object.keys(catalog.center.account).length >= 35, `${lang} carries the account copy`);
  assert.ok(catalog.recovery.forcedTitle && catalog.recovery.forcedDesc, `${lang} carries the forced-change notice`);
}
assert.deepEqual(Object.keys(bn.center.account).sort(), Object.keys(en.center.account).sort());

console.log(
  'Student account: 500 unique unambiguous CSPRNG temporary passwords (all three character classes, ≤72 bytes), ' +
    'email → phone → student-ID sign-in fallback (including shared family phones), duplicate-key field mapping, ' +
    'backwards-compatible optional email schema, single-transaction account creation with no secret in logs, ' +
    'and forced first-login password change across JWT, middleware, guards and change-password.',
);
