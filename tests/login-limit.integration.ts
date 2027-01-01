/** Sign-in limits: a shared address, one name typed at many addresses, and a known device. Needs a MongoDB. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { preflight, testDbName } from './helpers/env-preflight';
import '../src/lib/db';
import { databaseName } from '../src/lib/center/data-mode';
import { collectBackup, backupSheets } from '../src/lib/admin/backup';
import { LoginEvent } from '../src/models/LoginEvent';
import { deviceHash } from '../src/lib/login-agent';
import { accountTry, LOGIN_LIMITS, loginTry, loginTryOk } from '../src/lib/login-limit';

async function run() {
  await preflight({ mongo: true, test: 'tests/login-limit.integration.ts — needs a MongoDB' });
  process.env.NEXTAUTH_SECRET ||= 'login-limit-test-only';
  const shared = process.env.TEST_MONGO_URI || null;
  const mongo = shared ? { getUri: () => shared, stop: async () => {} } : await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: testDbName() });
  Object.assign((globalThis as unknown as { mongooseCache: object }).mongooseCache, { conn: mongoose, promise: Promise.resolve(mongoose), dbName: databaseName() });
  try {
    // 1. A classroom signs in over one Wi-Fi address: right passwords never use the address up.
    for (let n = 0; n < LOGIN_LIMITS.address * 2; n++) {
      assert.equal(await loginTry(`student${n}`, 'wifi'), true, `student ${n} may sign in`);
      await loginTryOk(`student${n}`, 'wifi', `student${n}`);
    }
    // 2. Wrong passwords do: 8 for one name, 40 for the address.
    for (let n = 0; n < LOGIN_LIMITS.accountAtAddress; n++) assert.equal(await loginTry('owner', 'wifi'), true);
    assert.equal(await loginTry('owner', 'wifi'), false, 'the ninth wrong try for one name');
    assert.equal(await loginTry('owner', 'elsewhere'), true, 'another address is not stopped by it');
    for (let n = 0; n < LOGIN_LIMITS.address; n++) await loginTry(`guess${n}`, 'wifi');
    assert.equal(await loginTry('anyone', 'wifi'), false, 'an address full of wrong tries waits');
    // 3. Changing the address does not give new guesses at one account.
    const owner = String(new mongoose.Types.ObjectId()), phone = '11111111-1111-4111-8111-111111111111';
    await LoginEvent.create({ user: owner, at: new Date(), device: deviceHash(phone), agent: 'Chrome', ipPrefix: '' });
    for (let n = 0; n < LOGIN_LIMITS.account; n++) assert.equal(await accountTry(owner, owner), true);
    assert.equal(await accountTry(owner, owner), false, 'the account itself has a limit');
    assert.equal(await accountTry(owner, owner, '22222222-2222-4222-8222-222222222222'), false, 'a new device waits');
    assert.equal(await accountTry(owner, owner, phone), true, "the owner's own phone still gets in");
    assert.equal(await accountTry('nobody', undefined, phone), true, 'a name without an account is counted the same way');

    // 4. The downloaded backup: every collection, no secret, no file bytes, no cell Excel refuses.
    const db = mongoose.connection.db!;
    await db.collection('users').insertOne({ name: 'Owner', passwordHash: 'SECRET-1', twoFactor: { secret: 'SECRET-2' }, resetTokenHash: 'SECRET-3' });
    await db.collection('centerexpenses').insertOne({ amount: 500, paidOn: '2027-01-01' });
    await db.collection('achievementrecords').insertOne({ slug: 'a', photo: Buffer.alloc(9000, 7) });
    await db.collection('mediafiles').insertOne({ data: Buffer.alloc(9000, 7), name: 'x.png' });
    await db.collection('editorials').insertOne({ body: 'x'.repeat(40_000) });
    const { collections } = await collectBackup();
    const names = collections.map((c) => c.name), text = JSON.stringify(collections);
    for (const name of ['users', 'students', 'payments', 'centerexpenses', 'achievementrecords']) assert.ok(names.includes(name), name);
    assert.ok(!names.includes('ratelimits') && !names.includes('loginevents'));
    assert.ok(!text.includes('SECRET-'), 'no way to sign in leaves with the file');
    assert.ok(text.includes('[file, 9000 bytes, not in this copy]') && text.length < 60_000, 'a picture is named, not copied');
    const cells = backupSheets(collections).flatMap((sheet) => sheet.rows.flat());
    assert.ok(cells.every((cell) => String(cell).length <= 32_767), 'Excel can open every cell');
    console.log('sign-in limits and downloaded backup: ok');
  } finally {
    await mongoose.connection.db!.dropDatabase();
    await mongoose.disconnect();
    await mongo.stop();
  }
}
run().catch((error) => { console.error(error); process.exit(1); });
