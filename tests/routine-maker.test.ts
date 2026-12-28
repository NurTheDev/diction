/** The routine maker's rules: the clock, the shares, and a week that never double-books a teacher. Run: npm run test:r9:maker */
import assert from 'node:assert/strict';
import {daySlots,makeWeek,sharePeriods,startRows,type BusySlot,type MakerSubject} from '../src/lib/routine/maker';
import {busyWith} from '../src/lib/routine/conflicts';
import {overlaps} from '../src/lib/routine/time';

assert.deepEqual(daySlots({start:'08:00',minutes:50,count:3,breakAfter:2,breakMinutes:20}),
  [{start:'08:00',end:'08:50'},{start:'08:50',end:'09:40'},{start:'10:00',end:'10:50'}],'one break, after the second period');
assert.equal(daySlots({start:'22:00',minutes:60,count:5,breakAfter:0,breakMinutes:0}).length,1,'nothing runs past midnight');
assert.deepEqual(sharePeriods(24,7),[4,4,4,3,3,3,3]);
assert.deepEqual(sharePeriods(3,5),[1,1,1,0,0]);

const days=[0,1,2,3,4,6],slots=daySlots({start:'08:00',minutes:50,count:4,breakAfter:0,breakMinutes:0});
const subject=(bn:string,perWeek:number,teacher=''):MakerSubject=>({bn,en:'',teacher,perWeek});
const subjects=['A','B','C','D','E','F','G'].map((name,index)=>subject(name,sharePeriods(24,7)[index],`t${index}`));

/* A full week: every cell filled, nothing left, no subject twice on one day. */
const full=makeWeek({days,slots,subjects,busy:[]});
assert.equal(full.periods.length,24);
assert.deepEqual([full.left,full.empty],[[],0]);
for(const day of days){
  const names=full.periods.filter(period=>period.weekday===day).map(period=>period.subjectBn);
  assert.equal(new Set(names).size,names.length,`day ${day} has a subject twice: ${names}`);
}
assert.deepEqual(makeWeek({days,slots,subjects,busy:[]}),full,'the same seed is the same week');
assert.notDeepEqual(makeWeek({days,slots,subjects,busy:[],seed:1}),full,'another seed is another arrangement');

/* Teachers busy elsewhere for half of the week, with times that only partly overlap: never double-booked, for many seeds. */
const busy:BusySlot[]=[0,1,2].flatMap(weekday=>['t0','t1','t2'].map(teacher=>({weekday,start:'08:30',end:'10:00',teacher})));
for(let seed=0;seed<40;seed++){
  const week=makeWeek({days,slots,subjects,busy,seed});
  for(const period of week.periods)assert.ok(!busy.some(other=>other.teacher===period.teacher&&other.weekday===period.weekday
    &&overlaps(period.start,period.end,other.start,other.end)),`seed ${seed}: ${period.subjectBn} is in two classes`);
  const placed=week.periods.length+week.left.reduce((sum,row)=>sum+row.count,0);
  assert.equal(placed,24,'every lesson is either placed or named as left out');
}

/* A teacher with no free minute is said, not forced; more lessons than cells likewise. */
const blocked=makeWeek({days:[0],slots,subjects:[subject('X',2,'t9')],busy:[{weekday:0,start:'00:00',end:'23:59',teacher:'t9'}]});
assert.deepEqual([blocked.periods.length,blocked.left],[0,[{bn:'X',en:'',count:2}]]);
assert.equal(makeWeek({days:[0],slots,subjects:[subject('X',6)],busy:[]}).left[0].count,2);
assert.deepEqual(makeWeek({days:[],slots,subjects,busy:[]}).periods,[],'a week with no open day is empty');

/* The box opens with the week that is on the wall; an empty week opens with the assigned teachers, then the usual subjects. */
const wall=[{bn:'গণিত',en:'Math',teacher:''},{bn:'গণিত',en:'Math',teacher:'t1'},{bn:'ইংরেজি',en:'English',teacher:'t2'}];
assert.deepEqual(startRows(wall,[subject('X',3)],[{bn:'Y',en:''}]).map(row=>[row.bn,row.teacher,row.perWeek]),[['গণিত','t1',2],['ইংরেজি','t2',1]]);
assert.deepEqual(startRows([],[subject('X',3,'t5')],[{bn:'X',en:''},{bn:'Y',en:''}]).map(row=>[row.bn,row.teacher,row.perWeek]),[['X','t5',3],['Y','',0]]);

/* The teacher menu's own question: which class has this person at this time? */
const held=[{periodId:'p1',weekday:0,start:'08:00',end:'08:50',teacher:'t1',className:'Class 9'}];
assert.equal(busyWith('t1',{weekday:0,start:'08:30',end:'09:20'},held),'Class 9');
assert.equal(busyWith('t1',{weekday:0,start:'08:50',end:'09:40'},held),'','back to back is free');
assert.equal(busyWith('t1',{weekday:0,start:'08:00',end:'08:50',periodId:'p1'},held),'','a period is not busy with itself');
assert.equal(busyWith('',{weekday:0,start:'08:00',end:'08:50'},held),'');
console.log('Routine maker: slots, shares, full weeks, no double-booked teacher over 40 arrangements, honest leftovers.');
