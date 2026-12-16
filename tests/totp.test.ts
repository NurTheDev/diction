import assert from 'node:assert/strict';
import {base32Decode,base32Encode,hashBackupCode,newBackupCodes,newTotpSecret,openSecret,otpauthUrl,sealSecret,totpAt,totpStep,verifyTotp} from '../src/lib/totp';

// 1. RFC 6238 appendix B (SHA-1, secret "12345678901234567890"), last 6 digits of the 8-digit vectors.
const rfc=base32Encode(Buffer.from('12345678901234567890'));
assert.equal(rfc,'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
for(const [seconds,code] of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']] as const)
  assert.equal(totpAt(rfc,totpStep(new Date(seconds*1000)),8),code,`RFC vector at ${seconds}s`);
assert.equal(totpAt(rfc,1),'287082','6-digit form');
assert.deepEqual(base32Decode(rfc),Buffer.from('12345678901234567890'));
assert.equal(base32Decode(newTotpSecret()).length,20,'160-bit secrets');

// 2. Verification: ±1 step for a slow clock, never further, never twice, never a malformed code.
const now=new Date('2026-12-16T10:00:10Z'),step=totpStep(now);
assert.equal(verifyTotp(rfc,totpAt(rfc,step),now),step);
assert.equal(verifyTotp(rfc,totpAt(rfc,step-1),now),step-1,'a code from 30 s ago still works');
assert.equal(verifyTotp(rfc,totpAt(rfc,step+1),now),step+1,'a phone 30 s fast still works');
assert.equal(verifyTotp(rfc,totpAt(rfc,step-2),now),null,'a minute old is too old');
assert.equal(verifyTotp(rfc,totpAt(rfc,step),now,step),null,'the same code cannot be used twice');
assert.equal(verifyTotp(rfc,totpAt(rfc,step-1),now,step-1),null,'nor an older one after it');
const spaced=totpAt(rfc,step);assert.equal(verifyTotp(rfc,`${spaced.slice(0,3)} ${spaced.slice(3)}`,now),step,'spaces are fine');
for(const bad of ['','12345','1234567','abcdef'])assert.equal(verifyTotp(rfc,bad,now),null,bad);

// 3. Sealed at rest: opens with the server secret only; tampering is detected.
const sealed=sealSecret(rfc,'server-secret-1');
assert.notEqual(sealed.includes(rfc),true,'never in clear');
assert.equal(openSecret(sealed,'server-secret-1'),rfc);
assert.equal(openSecret(sealed,'server-secret-2'),null,'another server secret cannot open it');
const parts=sealed.split('.');parts[3]=parts[3].slice(0,-2)+(parts[3].endsWith('A')?'BB':'AA');
assert.equal(openSecret(parts.join('.'),'server-secret-1'),null,'tampered');
assert.equal(openSecret('garbage','server-secret-1'),null);

// 4. Backup codes and the app link.
const codes=newBackupCodes();assert.equal(codes.length,8);assert.equal(new Set(codes).size,8);
for(const c of codes)assert.match(c,/^[0-9a-f]{4}-[0-9a-f]{4}$/);
assert.equal(hashBackupCode('AB12-CD34'),hashBackupCode('ab12cd34'),'case and dash do not matter');
assert.match(otpauthUrl(rfc,'office@example.test'),/^otpauth:\/\/totp\/Diction%3Aoffice%40example\.test\?secret=GEZD.*&issuer=Diction&algorithm=SHA1&digits=6&period=30$/);
// 5. Wiring (contracts): sign-in asks for the code only after the right password; office roles only; turning off needs a code.
import {readFileSync} from 'node:fs';
const src=(f:string)=>readFileSync(new URL(`../src/${f}`,import.meta.url),'utf8');
const authSrc=src('lib/auth.ts');
assert.ok(authSrc.indexOf('if (!user || !matches) return null;')<authSrc.indexOf('throw new SecondStepNeeded()'),'the code is asked for only after the password matched');
assert.match(authSrc,/select\('\+passwordHash \+twoFactor\.secret \+twoFactor\.backupHashes'\)/);
const loginSrc=src('app/[locale]/login/page.tsx');
assert.match(loginSrc,/code === "totp" \? "code" : code === "totp_wrong" \? "codewrong"/);assert.match(loginSrc,/autoComplete="one-time-code"/);
const actions=src('actions/two-factor.ts');
assert.match(actions,/twoFactorRoles as readonly string\[\]\)\.includes\(user\.role\)/,'office roles only');
assert.match(actions,/if \(!\(await checkSecondStep\(who\.user\.id, account\.twoFactor/,'turning it off needs a current code');
assert.doesNotMatch(src('schemas/auth.ts').match(/twoFactorRoles=\[[^\]]*\]/)![0],/student|parent|teacher/,'never offered to portal logins');
console.log('TOTP: RFC 6238 vectors match; ±30 s tolerance, no reuse, no malformed codes; secrets sealed with AES-GCM and tamper-evident; one-time backup codes; standard otpauth link; sign-in asks after the password, office roles only, turning off needs a code.');
