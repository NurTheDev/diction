import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ROLE_HOME } from '../src/lib/role-home';
import { roles } from '../src/schemas/auth';

// Staff once had no home and went from the sign-in page back to the sign-in page.
for (const role of roles) assert.ok(existsSync(`src/app/[locale]/${ROLE_HOME[role]}/page.tsx`), `${role} lands on a page that exists`);
assert.match(readFileSync('src/app/[locale]/portal/page.tsx', 'utf8'), /ROLE_HOME\[/, 'the landing page reads the one list');
console.log('role homes: ok');
