import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { HOME_CARDS, homeCards, USUAL_HOME } from '../src/lib/admin/home-layout';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';
import { ROLE_HOME } from '../src/lib/role-home';
import { roles } from '../src/schemas/auth';

// Staff once had no home and went from the sign-in page back to the sign-in page.
for (const role of roles) assert.ok(existsSync(`src/app/[locale]/${ROLE_HOME[role]}/page.tsx`), `${role} lands on a page that exists`);
assert.match(readFileSync('src/app/[locale]/portal/page.tsx', 'utf8'), /ROLE_HOME\[/, 'the landing page reads the one list');

// An admin's own overview: nothing saved is the usual page, an empty choice stays empty, and a card that is gone,
// named twice or not allowed is left out.
assert.deepEqual(homeCards(undefined), [...USUAL_HOME]);
assert.deepEqual(homeCards([]), []);
assert.deepEqual(homeCards(['site', 'gone', 'numbers', 'site', 'feeYear'], (card) => card !== 'feeYear'), ['site', 'numbers']);
for (const catalog of [bn, en]) assert.deepEqual(Object.keys(catalog.homeLayout.cards).sort(), [...HOME_CARDS].sort(), 'every card has a name');
assert.match(readFileSync('src/actions/home-layout.ts', 'utf8'), /admin=await requireAdmin\(\)/, 'only an admin keeps a layout, and only their own');
console.log('role homes: ok');
