/** What a class is worth, when an admin must look first, and how a phone proves it is at the centre. No database. */
import assert from 'node:assert/strict';
process.env.NEXTAUTH_SECRET='teacher-pay-test-secret-0123456789abcdef';
import {instant,judge,lateStreaks,paySum,type ClassFacts} from '../src/lib/teacher-pay/rules';
import {checkScan,makePass,metresBetween,networkOf,readCode,readPass,screenCode} from '../src/lib/teacher-pay/place';
import {classSchema,paySchema,rateSchema,signatureSchema} from '../src/schemas/teacher-pay';

const rules={lateMinutes:10,shortMinutes:10,longMinutes:75,streak:3},day='2027-01-04',at=(clock:string)=>instant(day,clock),later=at('23:00');
const row=(over:Partial<ClassFacts>={}):ClassFacts=>({day,start:'16:00',end:'16:50',extra:false,absent:false,startedAt:at('16:03'),endedAt:at('16:50'),startOk:true,endOk:true,rate:300,longRate:400,pay:null,paid:null,...over});
const say=(over:Partial<ClassFacts>={},now=later,streak=false)=>{const {flags,pay}=judge(row(over),rules,now,streak);return [flags.join(' '),pay]};

/* ── money ── */
assert.deepEqual(say(),['',300]);
assert.deepEqual(say({startedAt:at('16:10')}),['',300],'ten minutes late is still allowed');
assert.deepEqual(say({startedAt:at('16:11'),endedAt:at('16:55')}),['late',null],'eleven is not, even when the time is made up');
assert.deepEqual(say({endedAt:at('16:10')}),['short',null],'a ten-minute class never pays by itself');
assert.deepEqual(say({startedAt:at('15:40'),endedAt:at('16:20')}),['short',null],'coming early is not teaching longer');
assert.deepEqual(say({startedAt:null,endedAt:null}),['noStart',null]);
assert.deepEqual(say({endedAt:null},at('17:00')),['running',null]);
assert.deepEqual(say({endedAt:null}),['noEnd',null],'nobody pressed "ended": an hour later it waits for the office');
assert.deepEqual(say({startOk:false}),['place',null]);assert.deepEqual(say({endOk:false}),['place',null]);
assert.deepEqual(say({end:'17:30',endedAt:at('17:30')}),['',400],'an hour and a half has its own rate');
assert.deepEqual(say({end:'17:30',endedAt:at('17:30'),longRate:null}),['',300]);
assert.deepEqual(say({rate:null,longRate:null}),['noRate',null]);assert.deepEqual(say({rate:0}),['',0],'a class for nothing is an answer');
assert.deepEqual(say({extra:true,end:''}),['extra',null],'an extra class always waits');
assert.deepEqual(say({},later,true),['streak',null]);
assert.deepEqual(say({endedAt:at('16:10'),pay:150}),['short',150],'the admin decided');assert.deepEqual(say({endedAt:at('16:10'),pay:0}),['short',0]);
assert.deepEqual(say({absent:true,startedAt:null,endedAt:null}),['',0]);
assert.deepEqual(say({paid:250,rate:900,endedAt:null}),['',250],'paid is paid, whatever changes later');

/* ── three late in a row cost one, then the count starts again ── */
const late={startedAt:at('16:20')},fine={};
assert.deepEqual(lateStreaks([late,late,late,late,late,late].map(row),rules),[false,false,true,false,false,true]);
assert.deepEqual(lateStreaks([late,late,fine,late].map(row),rules),[false,false,false,false]);
assert.deepEqual(lateStreaks([late,late,{absent:true},late].map(row),rules),[false,false,false,true],'a day away neither saves nor breaks it');
assert.ok(lateStreaks([late,late,late].map(row),{...rules,streak:0}).every(hit=>!hit),'the rule can be switched off');
const sum=paySum([{},{endedAt:at('16:10')},{absent:true,startedAt:null,endedAt:null},{paid:300}].map(over=>({facts:row(over),judged:judge(row(over),rules,later)})));
assert.deepEqual(sum,{classes:2,ready:2,amount:300,waiting:1,absent:1},'a paid class is in no sum');

/* ── is the phone here? ── */
assert.equal(networkOf('::ffff:103.10.20.30'),'103.10.20.30');assert.equal(networkOf('unknown'),'');
assert.equal(networkOf('2400:C600:0:1::5'),networkOf('2400:c600:0000:1:abcd::9'));assert.notEqual(networkOf('2400:c600:0:1::5'),networkOf('2400:c600:0:2::5'));
const place={lat:23.7806,lng:90.407},near={lat:23.7809,lng:90.4072,accuracy:20},far={lat:23.80,lng:90.41,accuracy:20};
assert.ok(metresBetween(place,near)<50&&metresBetween(place,far)>2000);
const now=new Date('2027-01-04T10:00:00Z'),device=(minutes:number)=>({hash:'x',ip:'103.1.1.1',byName:'',seenAt:new Date(now.getTime()-minutes*60000)});
const set={checkWifi:true,checkPlace:true,place,metres:150,devices:[device(3)]},ok=(ip:string,spot:typeof near|null,over={})=>checkScan({...set,...over},'wall',ip,spot,now).ok;
assert.equal(ok('103.1.1.1',near),true);
assert.equal(ok('103.1.1.1',far),false);assert.equal(ok('103.1.1.1',null),false,'no location is not a match');
assert.equal(ok('37.1.1.1',near),false,'mobile data while the centre\'s address is known');
assert.equal(ok('37.1.1.1',near,{devices:[device(45)]}),true,'the centre\'s computer is quiet: the place alone is enough');
assert.equal(ok('37.1.1.1',far,{devices:[device(45)]}),false,'and still needed');
assert.equal(ok('103.1.1.1',near,{devices:[]}),false,'a check that is on but never set up does not pass');
assert.equal(ok('37.1.1.1',near,{checkWifi:false}),true);assert.equal(ok('103.1.1.1',null,{checkPlace:false}),true);
assert.equal(ok('103.1.1.1',{...far,accuracy:1e6}),false,'a phone that says "somewhere in the city" is not here');
assert.deepEqual(checkScan(set,'screen','37.1.1.1',null,now),{via:'screen',ok:true,wifi:null,metres:null});

/* ── codes and the ten-minute pass ── */
const ms=now.getTime(),on={wallCode:'abcdef012345',screenOn:true};
assert.equal(readCode('abcdef012345',on,ms),'wall');assert.equal(readCode('',{wallCode:'',screenOn:true},ms),null,'no code is not a code');
assert.equal(readCode(screenCode(ms),on,ms+60000),'screen');assert.equal(readCode(screenCode(ms),on,ms+120000),null,'a photo of the screen is soon worth nothing');
assert.equal(readCode(screenCode(ms),{...on,screenOn:false},ms),null);
const pass=makePass('a',`wall`,ms);
assert.equal(readPass(pass,'a',ms),'wall');assert.equal(readPass(pass,'b',ms),null,'nobody can hand it on');assert.equal(readPass(pass,'a',ms+600001),null);
assert.equal(readPass(pass.replace('wall','screen'),'a',ms),null);

/* ── what the office types ── */
const teacher='a'.repeat(24),base={teacher,day,planned:'16:00',start:'4:00',end:'৪:৫০'};
const typed=classSchema.parse({...base,startedAt:'৪:১২',endedAt:'4:50 pm',pay:''});
assert.deepEqual([typed.start,typed.end,typed.startedAt,typed.endedAt,typed.pay],['16:00','16:50','16:12','16:50',null]);
assert.equal(classSchema.parse({...base,pay:'০'}).pay,0);
for(const bad of [{start:''},{start:'99'},{startedAt:'4:50',endedAt:'4:10'},{endedAt:'4:50'},{pay:'-5'},{pay:'12.5'},{day:'2027-02-30'}])assert.equal(classSchema.safeParse({...base,...bad}).success,false,JSON.stringify(bad));
assert.equal(rateSchema.safeParse({teacher,perClass:''}).success,false);assert.equal(rateSchema.parse({teacher,perClass:'৩০০'}).perClass,300);
const pay={teacher,from:day,to:day,expected:'600',method:'cash',paidOn:day};
assert.equal(paySchema.parse({...pay,adjust:'−৫০',note:'tea'}).adjust,-50);assert.equal(paySchema.safeParse({...pay,adjust:'50'}).success,false,'more or less needs its reason');
assert.equal(signatureSchema.safeParse('data:image/svg+xml;base64,PHN2Zz4=').success,false);
console.log('Teacher pay: rules, late runs, place, codes and typed values passed.');
