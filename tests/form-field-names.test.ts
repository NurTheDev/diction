/** A field named `reset` or `submit` hides the form's own method. React calls form.reset() after a server
 *  action, so the page crashed and the dialog stayed open (new temporary password, December 2026). */
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

const files=(readdirSync('src',{recursive:true}) as string[]).filter(name=>name.endsWith('.tsx'));
const named=/\bname=(?:\{\s*)?["'`](?:reset|submit|requestSubmit)["'`]/;
assert.ok(named.test('<input type="hidden" name="reset" value="1"/>')&&!named.test('<input name="resetPassword"/>'));
assert.deepEqual(files.filter(name=>named.test(readFileSync(join('src',name),'utf8'))),[],'no field hides a form method');
console.log(`Form field names: ${files.length} files, none hides form.reset() or form.submit().`);
