/** Notices and PDFs for a class or one shift: who may read, who may send, who is counted. Real MongoDB. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight, testDbName} from './helpers/env-preflight';
import {ownPosts, postAudienceNames, postClasses, postTarget, readablePosts} from '../src/lib/portal/class-posts';
import {noticeReachFor} from '../src/lib/portal/notice-reads';
import {sendDueNotices} from '../src/lib/portal/scheduled-notices';
import {latestPortalNotices} from '../src/lib/portal/portal-notices';
import {Batch, Student} from '../src/models/Academic';
import {CenterClassGroup, CenterStudent} from '../src/models/CenterRecords';
import {PortalNotice} from '../src/models/PortalNotice';
import {User} from '../src/models/User';

async function run() {
  await preflight({mongo: true, test: 'tests/class-posts.integration.ts — needs a MongoDB'});
  const mongo = await MongoMemoryReplSet.create({replSet: {count: 1}});
  await mongoose.connect(mongo.getUri(), {dbName: testDbName()});
  try {
    const year = Number(new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Dhaka', year: 'numeric'}).format(new Date()));
    const user = (name: string, role: string, extra = {}) => User.create({name, email: `${name}@example.test`, passwordHash: 'x', role, active: true, ...extra});
    const [office, seven, eight] = await Promise.all([user('office', 'admin'), user('seven', 'teacher'), user('eight', 'teacher')]);
    const c7 = await CenterClassGroup.create({name: {bn: 'সপ্তম', en: 'Class Seven'}, level: 'Seven', academicYear: year, shifts: ['morning', 'evening'], teachers: [seven._id]});
    const c8 = await CenterClassGroup.create({name: {bn: 'অষ্টম', en: 'Class Eight'}, level: 'Eight', academicYear: year, shifts: ['morning'], teachers: [eight._id]});
    const pupil = (code: string, classGroup: unknown, examShift: string, guardianPhone: string) => CenterStudent.create({studentId: code, name: {bn: code, en: code}, classGroup, examShift, guardianName: 'G', guardianPhone,
      admissionDate: `${year}-01-05`, startMonth: {year, month: 1}, status: 'active', feeHistory: [{amount: 500, effectiveFrom: {year, month: 1}}], classHistory: [], createdBy: office._id});
    const [am, pm, other] = [await pupil('AM', c7._id, 'morning', '01711000001'), await pupil('PM', c7._id, 'evening', '01711000002'), await pupil('OT', c8._id, 'morning', '01711000003')];
    const [amUser, pmUser, otUser, amMum] = [await user('am', 'student', {centerStudent: am._id}), await user('pm', 'student', {centerStudent: pm._id}), await user('ot', 'student', {centerStudent: other._id}), await user('mum', 'parent', {phone: '01711000001'})];
    const batch = await Batch.create({titleBn: 'পুরোনো', titleEn: 'Old batch', grade: '7', teacher: eight._id});
    await Student.create({user: otUser._id, grade: '8', batches: [batch._id]});

    const post = (title: string, target: object, published = true, createdBy = office._id) => PortalNotice.create({...target, title: {bn: title, en: title}, body: {bn: 'বিস্তারিত', en: 'Details'}, published, createdBy, idempotencyKey: title});
    const everyone = await post('everyone', {classGroup: c7._id}), morning = await post('morning', {classGroup: c7._id, shift: 'morning'});
    await post('evening', {classGroup: c7._id, shift: 'evening'}); await post('eight', {classGroup: c8._id}); await post('draft', {classGroup: c7._id}, false); await post('old', {batch: batch._id});
    await post('by-seven', {classGroup: c7._id}, false, seven._id);
    const sees = async (who: {_id: unknown}, role: string) => (await PortalNotice.find({$and: [{published: true}, await readablePosts({id: String(who._id), role})]}).lean()).map((n) => n.title.en).sort();
    assert.deepEqual(await sees(amUser, 'student'), ['everyone', 'morning'], 'a student reads the class and their own shift, never the other shift');
    assert.deepEqual(await sees(pmUser, 'student'), ['evening', 'everyone']);
    assert.deepEqual(await sees(amMum, 'parent'), ['everyone', 'morning'], 'a parent reads what their child reads');
    assert.deepEqual(await sees(otUser, 'student'), ['eight', 'old'], 'a notice sent to an old batch is still there');
    assert.deepEqual(await sees(seven, 'teacher'), ['evening', 'everyone', 'morning'], 'a teacher reads every shift of their classes');
    assert.deepEqual(await sees(eight, 'teacher'), ['eight', 'old']);
    assert.deepEqual(await sees(amUser, 'staff'), [], 'any other role reads nothing');
    assert.deepEqual((await latestPortalNotices({id: String(amUser._id), role: 'student'}, 'en', 5)).map((n) => n.batchName).sort(), ['Class Seven', 'Class Seven · Morning']);

    // A notice written for a later day: unseen until that morning, then sent once and dated by the day it went out.
    const later = await PortalNotice.create({classGroup: c8._id, title: {bn: 'ছুটি', en: 'holiday'}, body: {bn: 'বন্ধ', en: 'Closed'}, published: false, sendOn: '2099-01-05', createdBy: office._id, idempotencyKey: 'later'});
    const morningOf = (day: string) => new Date(`${day}T07:05:00+06:00`);
    assert.deepEqual(await sendDueNotices({now: morningOf('2099-01-04')}), {sent: 0});
    assert.deepEqual(await sees(otUser, 'student'), ['eight', 'old']);
    const runs = await Promise.all([sendDueNotices({now: morningOf('2099-01-06')}), sendDueNotices({now: morningOf('2099-01-06')})]);
    assert.equal(runs[0].sent + runs[1].sent, 1, 'two runs send it once, and a missed morning sends it on the next');
    assert.deepEqual(await sees(otUser, 'student'), ['eight', 'holiday', 'old']);
    const went = (await PortalNotice.findById(later._id).lean())!;
    assert.deepEqual([went.sendOn, went.createdAt.toISOString()], ['', morningOf('2099-01-06').toISOString()]);
    assert.equal((await PortalNotice.findOne({'title.en': 'draft'}).lean())!.published, false, 'a plain draft never goes out by itself');

    const asSeven = {id: String(seven._id), role: 'teacher'}, asOffice = {id: String(office._id), role: 'admin'};
    assert.deepEqual(await postTarget(asSeven, String(c7._id), 'morning'), {classGroup: String(c7._id), shift: 'morning'});
    assert.equal(await postTarget(asSeven, String(c8._id), ''), null, 'a teacher cannot send to a class they do not teach');
    assert.equal(await postTarget(asOffice, String(c7._id), 'night'), null, 'a shift the class does not run is refused');
    assert.ok(await postTarget(asOffice, String(c8._id), ''));
    assert.equal(await postTarget(asOffice, 'nonsense', ''), null);
    assert.deepEqual((await postClasses(asSeven, 'en')).map((c) => [c.name, c.shifts.map((s) => s.name)]), [['Class 7', ['Morning', 'Afternoon']]]);
    assert.equal((await postClasses(asOffice, 'en')).length, 2);
    const mayChange = async (id: unknown) => PortalNotice.exists({$and: [{_id: id}, await ownPosts(asSeven)]});
    assert.equal(await mayChange(everyone._id), null, "a teacher cannot change the office's notice");
    assert.ok(await mayChange((await PortalNotice.findOne({'title.en': 'by-seven'}))!._id));
    await CenterClassGroup.updateOne({_id: c7._id}, {$set: {teachers: []}});
    assert.equal(await mayChange((await PortalNotice.findOne({'title.en': 'by-seven'}))!._id), null, 'nor their own once they stop teaching the class');

    const reach = await noticeReachFor([{id: String(everyone._id), classGroup: String(c7._id), shift: ''}, {id: String(morning._id), classGroup: String(c7._id), shift: 'morning'}]);
    assert.deepEqual([reach.get(String(everyone._id))!.audience, reach.get(String(morning._id))!.audience], [3, 2], 'two students and one parent; one student and one parent');
    assert.equal((await postAudienceNames([{batch: batch._id}], 'en'))({batch: batch._id}), 'Old batch');
    await assert.rejects(PortalNotice.create({title: {bn: 'x', en: 'x'}, body: {bn: 'x', en: 'x'}, createdBy: office._id, idempotencyKey: 'nobody'}), /batch/i, 'a notice for nobody cannot be stored');
    console.log('Class posts (DB): a class or one shift; students, parents and teachers read only their own; teachers send and change only in classes they teach; old batch notices stay readable.');
  } finally {
    await mongoose.disconnect(); await mongo.stop();
  }
}
run().catch((error) => { console.error(error); process.exit(1); });
