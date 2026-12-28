/** The locked files, the packed rows and the owner's Google script, without a database or a network. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { DRIVE_URL } from '../src/lib/cloud/drive-script';
import { lineOf, pack, parts, PART_TEXT, unpack } from '../src/lib/cloud/rows';
import { open, seal, sha256 } from '../src/lib/cloud/seal';
import { bytesUsed } from '../src/lib/center/database-usage';
import { fakeDrive } from './fake-drive';

async function main() {
  // Locked files: the file's own key opens it, so does the server secret, and nothing else.
  const data = Buffer.from('শিক্ষার্থী'), { blob, key } = seal(data, 'server secret');
  assert.ok(!blob.includes(data), 'nothing readable leaves the site');
  assert.deepEqual(open(blob, { key }), data);
  assert.deepEqual(open(blob, { secret: 'server secret' }), data, 'a lost database can be rebuilt with the secret alone');
  assert.throws(() => open(blob, { secret: 'another secret' }));
  const changed = Buffer.from(blob); changed[changed.length - 1] ^= 1;
  assert.throws(() => open(changed, { key }), 'one changed bit is noticed');
  assert.throws(() => open(Buffer.from('a PDF'), { key }));
  assert.notEqual(seal(data, 's').blob.toString('hex'), seal(data, 's').blob.toString('hex'), 'the same file never looks the same');

  // Rows keep their types, and a big table is cut into files of a safe size without losing or repeating a row.
  const row = { _id: new mongoose.Types.ObjectId(), at: new Date('2026-12-29T00:00:00Z'), amount: 1500, half: 12.5, name: { bn: 'রহিম\n"করিম"' }, none: null };
  const [back] = unpack(pack([lineOf('centerstudents', row)]));
  assert.equal(back.c, 'centerstudents'); assert.deepEqual(JSON.stringify(back.d), JSON.stringify(row));
  assert.ok(back.d._id instanceof mongoose.Types.ObjectId && back.d.at instanceof Date);
  const big = Array.from({ length: 9 }, (_, i) => ({ _id: i, text: 'x'.repeat(PART_TEXT / 4) }));
  const files = []; for await (const part of parts('t', (async function* () { yield* big; })())) files.push(part);
  assert.ok(files.length >= 3, `${files.length} files`);
  assert.deepEqual(files.flatMap((file) => unpack(file.data).map((line) => line.d._id)), big.map((item) => item._id));
  assert.deepEqual(files.flatMap((file) => file.ids), big.map((item) => item._id));

  // The script answers only its own password and only for files in its own folder.
  const drive = fakeDrive('right'), ask = (body: Record<string, unknown>) => JSON.parse(drive.post(JSON.stringify({ token: 'right', ...body })));
  assert.deepEqual(ask({ token: 'wrong', action: 'put', name: 'a', data: '' }), { ok: false, error: 'token' });
  assert.equal(drive.files.size, 0);
  const { id } = ask({ action: 'put', name: 'a.dcb', data: blob.toString('base64') });
  assert.equal(sha256(Buffer.from(ask({ action: 'get', id }).data, 'base64')), sha256(blob));
  drive.files.set('private', { id: 'private', name: 'my own file', bytes: Buffer.from('x'), folder: 'elsewhere', trashed: false });
  for (const action of ['get', 'remove']) assert.equal(ask({ action, id: 'private' }).ok, false, `${action} cannot touch the owner's other files`);
  assert.ok(drive.files.has('private'));
  assert.equal(ask({ action: 'remove', id }).ok, true); assert.equal(ask({ action: 'get', id }).ok, false);
  assert.equal(ask({ action: 'explode' }).ok, false); assert.equal(drive.post('not json').includes('"ok":false'), true);
  assert.equal(drive.folders(), 1, 'one folder, however often it is asked');

  for (const good of ['https://script.google.com/macros/s/AKfycbx1234567890abcdefghij_-/exec']) assert.match(good, DRIVE_URL);
  for (const bad of ['http://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec', 'https://script.google.com.evil.com/macros/s/AKfycbx1234567890abcdefghij/exec', 'https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/dev', 'http://169.254.169.254/exec', 'https://evil.com/?https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec']) assert.doesNotMatch(bad, DRIVE_URL);

  // Atlas counts a free cluster before compression.
  assert.equal(bytesUsed({ dataSize: 300, storageSize: 100, indexSize: 20 }), 320);
  assert.equal(bytesUsed({ storageSize: 100, indexSize: 20 }), 120);
  console.log('Cloud files: locked and opened exactly, rows keep their types across files, the Drive script answers only its own password and folder.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
