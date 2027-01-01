/** Which child a parent login shows: by number, by the office's word, and by that word alone. Also the logs that must stay. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryServer} from 'mongodb-memory-server';
import {trimOldLogs} from '../src/lib/admin/cron';
import {audit} from '../src/lib/admin/helpers';
import {parentUserIds} from '../src/lib/attendance/notify';
import {portalResultStudents} from '../src/lib/exams/student-results';
import {confirmLinks,linkNewParent,parentLinks,parentsOf,removeLink,unconfirmedLinks} from '../src/lib/family/links';
import {familiesOf} from '../src/lib/push/family';
import {AdminAudit} from '../src/models/AdminAudit';
import {CenterActivityLog,CenterSettings,CenterStudent} from '../src/models/CenterRecords';
import {User} from '../src/models/User';

async function run():Promise<void>{
  const mongo=await MongoMemoryServer.create();
  try{
    await mongoose.connect(mongo.getUri());
    const group=new mongoose.Types.ObjectId(),student=async(n:number,more:object)=>{const _id=new mongoose.Types.ObjectId();
      await CenterStudent.collection.insertOne({_id,studentId:`S-${n}`,name:{bn:`ছাত্র ${n}`,en:`Student ${n}`},classGroup:group,status:'active',...more} as never);return String(_id)};
    const A='01711111111',B='01722222222';
    const [mine,sister,wrong,gone]=[await student(1,{guardianPhone:A}),await student(2,{guardianPhone:B,altPhone:A}),await student(3,{guardianPhone:B}),await student(4,{guardianPhone:A,status:'removed'})];
    const parent=async(name:string,phone:string)=>String((await User.create({name,phone,passwordHash:'x',role:'parent'}))._id),a=await parent('A',A),b=await parent('B',B);
    const own=String((await User.create({name:'S',passwordHash:'x',role:'student',loginId:'s-1',centerStudent:mine}))._id);
    const sees=async(id:string)=>(await portalResultStudents({id,role:'parent'})).map(row=>row.id).sort(),people=async()=>new Map((await familiesOf({status:{$ne:'removed'}})).map(row=>[row.id,row.people.map(one=>one.id).sort()]));

    /* ── as it always was ── */
    assert.deepEqual(await sees(a),[mine,sister].sort());assert.deepEqual(await sees(b),[sister,wrong].sort());
    assert.deepEqual(await parentUserIds({_id:mine,guardianPhone:A}),[a]);
    assert.deepEqual((await people()).get(mine),[a,own].sort());assert.deepEqual((await people()).get(sister),[a,b].sort());
    assert.equal(await unconfirmedLinks(),0,'nobody has to be confirmed while a number is enough');

    /* ── only pairs the number points to can be confirmed ── */
    assert.deepEqual(await confirmLinks([{parent:a,student:mine},{parent:a,student:wrong},{parent:a,student:gone}]),[{parent:a,student:mine}]);
    assert.deepEqual((await parentLinks()).map(row=>[row.id,row.children.filter(child=>child.confirmed).map(child=>child.id)]),[[a,[mine]],[b,[]]]);

    /* ── confirmed only ── */
    await CenterSettings.updateOne({key:'main'},{$set:{confirmedParentsOnly:true}},{upsert:true});
    assert.deepEqual(await sees(a),[mine]);assert.deepEqual(await sees(b),[],'a number alone opens nothing');
    assert.deepEqual(await parentUserIds({_id:wrong,guardianPhone:B}),[],'and brings no news either');
    assert.deepEqual([...await people()],[[mine,[a,own].sort()]]);
    assert.equal(await unconfirmedLinks(),3);
    await CenterStudent.updateOne({_id:mine},{$set:{guardianPhone:B}});
    assert.deepEqual(await sees(a),[mine],'a confirmed child stays when the number changes');assert.deepEqual(await sees(b),[]);
    await CenterStudent.updateOne({_id:mine},{$set:{status:'removed'}});assert.deepEqual(await sees(a),[],'a removed student is shown to nobody');
    await CenterStudent.updateOne({_id:mine},{$set:{status:'active'}});
    assert.equal(await removeLink(a,mine),true);assert.deepEqual(await sees(a),[]);
    await linkNewParent(b,B);assert.deepEqual(await sees(b),[mine,sister,wrong].sort(),'a login made from the record knows every child with that guardian');
    const many=[...Array.from({length:301},()=>({_id:new mongoose.Types.ObjectId()})),{_id:wrong,guardianPhone:B}];
    assert.deepEqual((await parentsOf(many)).get(wrong),[b],'a whole school at once follows the same rule');

    /* ── logs: old ones go, money stays ── */
    const old=new Date(Date.now()-800*86400000),log=(action:string,more={})=>({actor:new mongoose.Types.ObjectId(),action,target:new mongoose.Types.ObjectId(),createdAt:old,...more});
    await CenterActivityLog.collection.insertMany([log('cash.collect'),log('cash.void'),log('cash.count'),log('student.fee'),log('class.fee'),log('class.fee.newyear'),log('expense.void'),log('exam-only.payment-void'),log('import.batch.undo'),
      log('class.update',{after:{monthlyFee:900}}),log('class.update',{after:{active:false}}),log('exam.marks'),log('attendance.roll'),log('exam-only.edit')] as never[]);
    await trimOldLogs();
    assert.deepEqual((await CenterActivityLog.find().lean<{action:string}[]>()).map(row=>row.action).sort(),['cash.collect','cash.count','cash.void','class.fee','class.fee.newyear','class.update','exam-only.payment-void','expense.void','import.batch.undo','student.fee']);

    /* ── a change of rights says what it was ── */
    await audit(a,'role.test',b,{before:'staff, on',after:'admin, on'});
    const row=await AdminAudit.findOne().lean<{before?:string;after?:string}>();assert.deepEqual([row?.before,row?.after],['staff, on','admin, on']);
    console.log('Parent links: by number, by the office, by the office alone; money logs stay; rights say what they were.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exit(1)});
