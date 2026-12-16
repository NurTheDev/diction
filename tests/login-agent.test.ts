import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {describeAgent,deviceHash,ipPrefix,isDeviceId} from '../src/lib/login-agent';

// Roadmap #40: a short recognisable label, a coarse place, a hashed device — never the raw values.
const ua={
  android:'Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  edge:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  firefox:'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  samsung:'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36',
};
assert.equal(describeAgent(ua.android),'Chrome · Android');assert.equal(describeAgent(ua.iphone),'Safari · iPhone');
assert.equal(describeAgent(ua.edge),'Edge · Windows');assert.equal(describeAgent(ua.firefox),'Firefox · Linux');
assert.equal(describeAgent(ua.samsung),'Samsung Internet · Android');assert.equal(describeAgent(''),'?');
assert.equal(ipPrefix('103.120.44.9'),'103.120.44.x');assert.equal(ipPrefix('2401:1900:abcd:1::5'),'2401:1900:abcd:…');assert.equal(ipPrefix('unknown'),'');
assert.equal(deviceHash('a').length,32);assert.notEqual(deviceHash('a'),deviceHash('b'));assert.doesNotMatch(deviceHash('secret-id'),/secret/);
assert.equal(isDeviceId('7f0e6a1c-1b2d-4c3e-9f00-123456789abc'),true);assert.equal(isDeviceId('../etc'),false);assert.equal(isDeviceId(undefined),false);

// Wiring (contracts).
const src=(f:string)=>readFileSync(new URL(`../src/${f}`,import.meta.url),'utf8');
const auth=src('lib/auth.ts');
assert.ok(auth.indexOf('throw new SecondStepWrong()')<auth.indexOf('after(() => recordSignIn('),'only a fully successful sign-in is recorded');
const login=src('app/[locale]/login/page.tsx');
assert.match(login,/jar\.set\(DEVICE_COOKIE, device, \{ httpOnly: true, sameSite: "lax"/,'the device id is an http-only cookie');
const security=src('app/[locale]/account/security/page.tsx');
assert.match(security,/\$inc: \{ sessionVersion: 1 \}[\s\S]*audit\(current\.id, 'account\.sign_out_all'[\s\S]*signOut\(/,'sign out everywhere ends every session, is audited, then signs this one out');
assert.match(security,/LoginEvent\.find\(\{ user: user\.id \}\)/,'a person sees only their own sign-ins');
console.log('Sign-ins: short browser label, coarse address, hashed device id; only full sign-ins are recorded; the device cookie is http-only; sign-out-everywhere bumps the session version, is audited, and shows only the person\'s own list.');
