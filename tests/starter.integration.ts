/** Adding the ready-made content: once, never over the owner's own, never back from the bin. */
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { addStarter, starterCounts, starterTotal } from '../src/lib/content/starter';
import { oldNoticeFilter } from '../src/lib/content/old-notices';
import { Editorial } from '../src/models/Editorial';
import { PracticeTest } from '../src/models/PracticeTest';
import { PublicSheet } from '../src/models/PublicSheet';

async function main() {
  const mongo = await MongoMemoryServer.create();
  try {
    await mongoose.connect(mongo.getUri(), { dbName: 'starter-test' });
    const user = String(new mongoose.Types.ObjectId()), all = await starterCounts();
    assert.ok(all.blogs && all.notices && all.tests && all.sheets);
    // The owner already wrote something under one of the slugs: it stays exactly as it is.
    await Editorial.create({ kind: 'blog', slug: 'sleep-and-exams', title: { bn: 'নিজের লেখা', en: 'My own' }, published: false }); // i18n-scan-allow: test data
    // Two presses at the same moment.
    const [first, second] = await Promise.all([addStarter(user), addStarter(user)]);
    assert.equal(starterTotal(first) + starterTotal(second), starterTotal(all) - 1);
    assert.equal(await Editorial.countDocuments({ kind: 'blog', published: true }), all.blogs - 1);
    assert.equal(await Editorial.countDocuments({ kind: 'notice', published: true }), all.notices);
    assert.equal(await PracticeTest.countDocuments({ published: true }), all.tests);
    assert.equal((await PublicSheet.findOne({ slug: 'maths-formulas' }).select('+data').lean())!.bytes > 5, true);
    assert.equal((await Editorial.findOne({ slug: 'sleep-and-exams' }).lean())!.title.en, 'My own');
    // The list keeps the order of the file: the SSC article is the newest.
    assert.equal((await Editorial.findOne({ kind: 'blog', published: true }).sort({ createdAt: -1 }).lean())!.slug, 'ssc-2027-routine-and-plan');
    assert.equal(starterTotal(await starterCounts()), 0);
    // Deleted for good: it is not offered again.
    await PracticeTest.collection.deleteMany({});
    assert.equal(starterTotal(await starterCounts()), 0);
    assert.equal(starterTotal(await addStarter(user)), 0);
    // Fresh notices ask nothing; two months later they do.
    assert.equal(await Editorial.countDocuments(oldNoticeFilter()), 0);
    assert.equal(await Editorial.countDocuments(oldNoticeFilter(new Date(Date.now() + 61 * 86_400_000))), all.notices);
    // "Not needed" adds nothing and closes the offer.
    await mongoose.connection.dropDatabase();
    assert.equal(starterTotal(await addStarter(user, true)), 0);
    assert.equal(await Editorial.countDocuments({}), 0);
    assert.equal(starterTotal(await starterCounts()), 0);
    console.log('starter content db: ok');
  } finally { await mongoose.disconnect(); await mongo.stop(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
