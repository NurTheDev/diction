/**
 * Roadmap #42 contract: the weekly off-site backup only reads production, proves every copy restorable,
 * never lets an unencrypted dump leave the runner, and the drill doc decrypts with the same settings.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const flow = read('.github/workflows/offsite-backup.yml');
const drill = read('docs/RESTORE-DRILL.md');

// Production is only ever read: its URI appears in exactly one command, and that command is mongodump.
const uses = flow.split('\n').filter((line) => line.includes('$BACKUP_MONGODB_URI') && !line.includes('-z'));
assert.equal(uses.length, 1, 'the production URI is used once');
assert.match(uses[0], /mongodump/);
assert.doesNotMatch(flow, /mongorestore[^\n]*BACKUP_MONGODB_URI/, 'nothing is ever restored into production');
assert.match(flow, /mongorestore --uri="mongodb:\/\/127\.0\.0\.1:27017"/, 'the drill restores into the throwaway service');
assert.match(flow, /quit\(1\)/, 'an empty restore fails the run');

// Order: dump → drill → encrypt and delete plain → upload only the encrypted file.
const at = (needle: string) => { const i = flow.indexOf(needle); assert.ok(i >= 0, needle); return i; };
assert.ok(at('mongodump') < at('mongorestore'));
assert.ok(at('mongorestore') < at('openssl enc -aes-256-cbc'));
assert.ok(at('rm -f work/db.archive.gz') < at('actions/upload-artifact'));
const upload = flow.slice(at('actions/upload-artifact'));
assert.doesNotMatch(upload, /work\//, 'the plain dump is never uploaded');
assert.match(upload, /retention-days: 90/);
assert.match(flow, /permissions:\n\s+contents: read/);
assert.match(flow, /schedule:/);

// The drill decrypts with exactly the settings the workflow encrypted with.
const cipher = flow.match(/openssl enc (-aes-256-cbc -pbkdf2 -iter \d+)/)![1];
assert.ok(drill.includes(`openssl enc -d ${cipher}`), 'drill doc decrypts with the workflow\'s cipher settings');
for (const s of ['BACKUP_MONGODB_URI', 'BACKUP_PASSPHRASE', '--nsTo', 'sha256sum -c'])
  assert.ok(drill.includes(s), `drill doc covers ${s}`);
assert.match(read('docs/DEPLOYMENT.md'), /RESTORE-DRILL\.md/, 'deployment guide points to the drill');

console.log('Off-site backup: production is only read, every copy is restored and counted before it is kept, only the encrypted file leaves the runner (90 days), and the drill doc decrypts with the same settings.');
