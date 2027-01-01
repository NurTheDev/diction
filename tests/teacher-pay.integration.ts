/** Guest teachers on a real database: scan, mismatch, correction, decision, one payment, its expense, the signature. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {dhakaDay} from '../src/lib/admin/today';
import {databaseName} from '../src/lib/center/data-mode';
import {SAVED_SHIFT_WORDS} from '../src/lib/classes/class-shared';
import {missingRegularExpenses} from '../src/lib/reports/regular-expenses';
import {shiftDate,weekdayOf} from '../src/lib/routine/time';
import {accounts,dayBoard,judgedClasses,paySettings,paymentsOf,teacherPayWaiting} from '../src/lib/teacher-pay/data';
import {instant} from '../src/lib/teacher-pay/rules';
import {addDevice,cancelPayment,decideClass,learnNetwork,markClass,newWallCode,payTeacher,restoreClass,saveClass,saveSettings,setPlace,setRate,signPayment,tapClass,unsignPayment,voidClass} from '../src/lib/teacher-pay/write';
import {classSchema} from '../src/schemas/teacher-pay';
import {CenterExpense} from '../src/models/CenterExpense';
import {CenterActivityLog,CenterClassGroup,CenterImportLock} from '../src/models/CenterRecords';
import {MasterRoutine} from '../src/models/Routine';
import {TeacherClass,TeacherPayment,TeacherPaySettings,TeacherRate} from '../src/models/TeacherPay';
import {User} from '../src/models/User';

const ROUTER='103.1.1.1',here={lat:23.7806,lng:90.407,accuracy:15},home={lat:23.9,lng:90.4,accuracy:15};
async function main():Promise<void>{
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  try{
    await mongoose.connect(mongo.getUri(),{dbName:'dictioncoaching_test'});
    Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
    await Promise.all([TeacherClass,TeacherPayment,TeacherPaySettings,TeacherRate,CenterExpense,CenterActivityLog,CenterImportLock].map(model=>(model as mongoose.Model<unknown>).init()));
    const day=shiftDate(dhakaDay(),-3),next=shiftDate(day,1),at=(clock:string,of=day)=>instant(of,clock),later=at('23:30');
    const admin=String((await User.create({name:'Pay admin',email:'pay-admin@example.test',passwordHash:'x',role:'admin'}))._id);
    const [guest,salaried]=await Promise.all(['Guest Teacher','Salaried Teacher'].map(async(name,index)=>String((await User.create({name,email:`pay-t${index}@example.test`,passwordHash:'x',role:'teacher'}))._id)));
    const math={bn:'গণিত',en:'Mathematics'},year=Number(day.slice(0,4)),shift=SAVED_SHIFT_WORDS[1];
    const [eight,nine]=await CenterClassGroup.create([['অষ্টম শ্রেণি','Class 8'],['নবম শ্রেণি','Class 9']].map(([bn,en],index)=>({name:{bn,en},level:String(index+8),academicYear:year,shifts:['day'],shift,active:true})));
    for(const [group,of] of [[eight,day],[nine,day],[eight,next]] as const)await MasterRoutine.create({classGroup:String(group._id),shift,weekday:weekdayOf(of),periods:[{start:'16:00',end:'16:50',subject:math,teacher:guest},
      ...(group===eight?[{start:'17:00',end:'18:30',subject:math,teacher:guest},{start:'18:40',end:'19:30',subject:math,teacher:salaried}]:[])]});

    /* ── set up once ── */
    await setPlace(here,admin);await newWallCode(admin);
    const secret=await addDevice(ROUTER,admin,at('15:55'));
    assert.ok(secret);assert.equal(await addDevice('unknown',admin),null);
    const stored=JSON.stringify(await TeacherPaySettings.findOne().lean());assert.ok(!stored.includes(secret!),'only a hash of the computer\'s secret is kept');
    assert.equal(await setRate({teacher:guest,perClass:300,longClass:400,unpaid:false},admin),'ok');
    assert.equal(await setRate({teacher:admin,perClass:300,longClass:null,unpaid:false},admin),'gone','only a teacher has a rate');
    assert.deepEqual((await dayBoard(day,'en',false,later)).map(row=>[row.teacherName,row.start,row.planned?.className]),[['Guest Teacher','16:00','Class 8 + Class 9'],['Guest Teacher','17:00','Class 8']],'two classes together are one; a monthly teacher is not listed');
    assert.equal((await dayBoard(day,'en',true,later)).length,3);

    /* ── the phone ── */
    const tap=(act:'start'|'end'|'extra',key:string,clock:string,over:{ip?:string;spot?:typeof here|null;teacher?:string;via?:'screen'}={},of=day)=>
      tapClass({teacher:over.teacher||guest,via:over.via||'wall',act,key,ip:over.ip||ROUTER,spot:over.spot===undefined?here:over.spot},at(clock,of));
    assert.equal(await tap('start','16:00','15:00'),'early');assert.equal(await tap('start','16:00','16:55'),'over');assert.equal(await tap('start','16:20','16:20'),'none');
    assert.equal(await tap('start','16:00','16:00',{teacher:salaried}),'none','somebody else\'s class cannot be taken');
    assert.equal(await tap('start','16:00','15:58',{ip:'37.1.1.1',spot:home}),'check','pressed at home: written, not counted');
    assert.equal((await judgedClasses(day,day,'en',guest,later))[0].judged.pay,null);
    assert.equal(await tap('start','16:00','16:04'),'ok','the real one replaces it');
    assert.equal(await tap('start','16:00','16:30'),'already','a later tap never moves the time');
    const first=(await judgedClasses(day,day,'en',guest,later))[0];
    assert.deepEqual([first.startedAt,first.changes.length,first.changes[0].from],['16:04',1,'15:58']);
    assert.equal(await tap('end',first.id,'16:20',{teacher:salaried}),'none','nor ended by another teacher');
    assert.equal(await tap('end',first.id,'16:50'),'ok');assert.equal(await tap('end',first.id,'17:20'),'already');
    await learnNetwork('wrong','37.9.9.9',at('16:55'));assert.equal((await paySettings()).devices[0].ip,ROUTER,'a stranger cannot teach it an address');
    await learnNetwork(secret!,'103.9.9.9',at('16:56'));
    assert.equal(await tap('start','17:00','17:00'),'check','the old address stops at once');
    assert.equal(await tap('start','17:00','17:02',{ip:'103.9.9.9'}),'ok','the new one works with nobody doing anything');
    const second=(await judgedClasses(day,day,'en',guest,later))[1];
    assert.equal(await tap('end',second.id,'17:12',{ip:'37.1.1.1'}),'check','mobile data does not match while the centre\'s computer is heard');
    assert.equal(await tap('end',second.id,'17:30',{ip:'37.1.1.1'}),'ok','the computer is quiet for over twenty minutes: the place is enough');
    const view=async(of=day)=>judgedClasses(of,of,'en',guest,later);
    let [one,two]=await view();
    assert.deepEqual([one.judged.pay,two.judged.flags,two.judged.full,two.judged.pay],[300,['short'],400,null],'28 minutes of a 90-minute class wait for the admin');

    /* ── the office: everything can be corrected, and every correction stays written ── */
    assert.equal(await decideClass(two.id,'half',admin,later),'ok');[one,two]=await view();assert.equal(two.judged.pay,200);
    assert.deepEqual([two.changes.at(-1)!.field,two.changes.at(-1)!.byName,two.changes.at(-1)!.to],['pay','Pay admin','200']);
    assert.equal(await decideClass(two.id,'rules',admin,later),'ok');assert.equal((await view())[1].judged.pay,null);assert.equal(await decideClass(two.id,'half',admin,later),'ok');
    const typed=(over:object)=>classSchema.parse({teacher:guest,day,planned:'16:00',start:'16:00',end:'16:50',...over});
    assert.equal(await saveClass(typed({id:one.id,start:'17:00',end:'18:30',startedAt:'16:04',endedAt:'16:50'}),admin),'clash','two classes cannot stand at one time');
    assert.equal(await saveClass(typed({id:one.id,startedAt:'16:02',endedAt:'16:50',note:'clock was slow'}),admin),'ok');[one]=await view();
    assert.deepEqual([one.startedAt,one.startScan?.via,one.endScan?.via,one.judged.pay],['16:02','office','wall',300],'only the time that changed is the office\'s word');
    assert.equal(await saveClass(typed({planned:'',start:'20:00',end:'20:40',startedAt:'20:00',endedAt:'20:40',extra:'1',label:'Doubt class'}),admin),'ok');
    const extra=(await view())[2];assert.deepEqual([extra.className,extra.judged.flags,extra.judged.pay],['Doubt class',['extra'],null]);
    assert.equal(await voidClass(extra.id,'not ours',admin),'ok');assert.equal((await view()).length,2);assert.equal(await restoreClass(extra.id,admin),'ok');assert.equal((await view()).length,3);
    assert.equal(await markClass({teacher:guest,day:next,planned:'16:00',id:'',act:'absent'},admin,later),'ok');
    assert.equal(await markClass({teacher:guest,day:next,planned:'17:00',id:'',act:'start'},admin,later),'gone','"began now" is only for today');
    assert.deepEqual((await view(next)).map(row=>[row.absent,row.judged.pay]),[[true,0]]);

    /* ── a new rate never changes what was already taught, unless asked ── */
    await setRate({teacher:guest,perClass:350,longClass:400,unpaid:false},admin);assert.equal((await view())[0].judged.pay,300);
    await setRate({teacher:guest,perClass:350,longClass:400,unpaid:true},admin);assert.equal((await view())[0].judged.pay,350);
    const waiting=await teacherPayWaiting();assert.equal(waiting.count,1,'the extra class waits for an answer');

    /* ── pay ── */
    const today=dhakaDay(),money={teacher:guest,from:day,to:next,adjust:0,method:'cash' as const,paidOn:today,note:''};
    assert.deepEqual(await payTeacher({...money,expected:300},admin,new Date()),{status:'changed'},'the sum on the screen must be the sum now');
    assert.deepEqual(await payTeacher({...money,expected:550,paidOn:shiftDate(today,1)},admin),{status:'future'});
    const both=await Promise.all([payTeacher({...money,expected:550,adjust:-50,note:'advance'},admin),payTeacher({...money,expected:550,adjust:-50,note:'advance'},admin)]);
    assert.deepEqual(both.map(row=>row.status).sort(),['changed','ok'],'two desks at once: paid once');
    const paid=(await paymentsOf({teacher:guest}))[0];assert.deepEqual([paid.amount,paid.classes,paid.signedHow],[500,2,'']);
    const expenses=await CenterExpense.find().lean();assert.deepEqual(expenses.map(row=>[row.category,row.amount,row.payee,row.status]),[['salary',500,'Guest Teacher','valid']]);
    assert.equal((await view())[2].judged.pay,null,'the class that waits is not paid');
    assert.equal(await saveClass(typed({id:one.id,startedAt:'16:30'}),admin),'paid');assert.equal(await voidClass(one.id,'x',admin),'paid');assert.equal(await decideClass(one.id,'none',admin),'paid');
    await setRate({teacher:guest,perClass:999,longClass:null,unpaid:true},admin);assert.equal((await view())[0].judged.pay,350,'a paid class is frozen');
    const account=(await accounts(day,next,'en')).find(row=>row.id===guest)!;assert.deepEqual([account.sum.waiting,account.unsigned],[1,1]);
    const month=today.slice(0,7),[y,m]=month.split('-').map(Number),following=m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`;
    assert.deepEqual(await missingRegularExpenses(following),[],'paying for classes is never offered again as a monthly salary');

    /* ── the signature ── */
    const drawing='data:image/png;base64,iVBORw0KGgoAAAA=';
    assert.equal(await signPayment({id:paid.id,how:'login',signature:drawing,teacher:salaried},salaried),'gone','nobody signs for another');
    assert.equal(await signPayment({id:paid.id,how:'login',signature:drawing,teacher:guest},guest),'ok');
    assert.equal(await signPayment({id:paid.id,how:'paper',signature:''},admin),'gone','signed once');
    assert.equal(await unsignPayment(paid.id,admin),'ok');assert.equal((await paymentsOf({unsigned:true})).length,1);

    /* ── a wrong payment ── */
    assert.equal(await cancelPayment(paid.id,'wrong sum',admin),'ok');assert.equal(await cancelPayment(paid.id,'again',admin),'gone');
    assert.deepEqual([(await CenterExpense.find().lean())[0].status,(await view())[0].payment,(await view())[0].judged.pay],['void','',350]);
    const again=await payTeacher({...money,expected:550},admin);assert.equal(again.status,'ok','and can be paid again');
    assert.equal(await CenterExpense.countDocuments({status:'valid'}),1);
    assert.equal(await CenterActivityLog.countDocuments({action:/^teacher-pay\.(pay|cancel)$/}),3);

    /* ── a check that is switched off ── */
    await saveSettings({lateMinutes:10,shortMinutes:10,longMinutes:75,streak:3,earlyMinutes:30,checkWifi:false,checkPlace:false,metres:150,screenOn:false},admin);
    assert.equal((await paySettings()).wallCode.length,12,'saving the rules keeps the code on the wall');
    assert.equal(await tap('extra','','21:00',{ip:'37.1.1.1',spot:null}),'ok');
    console.log('Teacher pay: scan, mismatch, learned address, corrections, rates, one payment, its expense, signature and cancel passed.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
void main();
