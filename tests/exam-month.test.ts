/** The month of exams the site fills in: dates, the centre's own order, departments side by side. */
import assert from 'node:assert/strict';
import {examOrder,fillMonth,monthDates,numbered,ANY_DAY} from '../src/lib/exam-routine/month-plan';
import {DEFAULT_SUBJECT_PLAN as plan,STUDENT_GROUPS,subjectKey,takesSubject} from '../src/lib/exams/subject-groups';

assert.deepEqual(monthDates('2026-12',2),['2026-12-01','2026-12-08','2026-12-15','2026-12-22','2026-12-29']);
assert.equal(monthDates('2028-02',ANY_DAY).length,29);
const keys=(rows:{date:string;name:string}[],date:string)=>rows.filter(row=>row.date===date).map(row=>subjectKey(row.name));
const order=(grade:number|null,departments=false,month='2026-10')=>examOrder({grade,departments,plan,month});

const four=['2026-10-04','2026-10-11','2026-10-18','2026-10-25'],small=fillMonth(order(4),four,3);
assert.deepEqual(four.map(date=>keys(small,date).join(' ')),['bangla science bgs','math religion english','bangla science bgs','math religion english'],'Class 4 as on the sheet');
assert.deepEqual(four.map(date=>keys(fillMonth(order(7),four,3),date).join(' ')),['bangla science bgs','math religion english','ict bangla science','bgs math english'],'Class 7 as on the sheet');

const nine=fillMonth(order(9,true),four,3);
assert.ok(nine.every(row=>row.name),'every subject has its name from the centre\'s list');
for(const group of STUDENT_GROUPS){
  const sits=takesSubject(plan,{group});
  for(const date of four){
    const mine=nine.filter(row=>row.date===date&&sits(row.name));
    assert.equal(mine.length,3,`${group} sits three on ${date}: ${mine.map(row=>row.name)}`);
    assert.deepEqual(mine.map(row=>row.name),nine.filter(row=>row.date===date&&(!row.groups.length||row.groups.includes(group))).map(row=>row.name),'the badge and the student\'s own list say the same');
  }
}
const papers=(month:string)=>order(9,true,month).flat().filter(row=>subjectKey(row.name)==='english').map(row=>row.name);
assert.notDeepEqual(papers('2026-10'),papers('2026-11'),'the two English papers change places each month');
assert.deepEqual(papers('2026-10'),papers('2026-12'));

// One subject a day: one big exam, so nobody sits a subject twice in it.
const big=fillMonth(order(10,true),monthDates('2026-10',ANY_DAY).slice(0,10),1);
for(const group of STUDENT_GROUPS){const names=big.filter(row=>!row.groups.length||row.groups.includes(group)).map(row=>row.name);assert.equal(new Set(names).size,names.length,group)}
assert.ok(fillMonth(order(12,true),four,2).length>=8&&fillMonth(order(null),four,3).length===12,'a class without an order of its own takes the subject list');
assert.deepEqual(fillMonth([],four,3),[]);
assert.equal(new Set(fillMonth(order(5),four,4).filter(row=>row.date===four[1]).map(row=>row.name)).size,4,'no subject twice on one date');
assert.deepEqual(numbered([{date:'2026-10-11',name:'Math'},{date:'2026-10-04',name:'math '}]).map(row=>row.key),['math#1','math#2']);
console.log('Exam month: dates, the centre\'s order, departments, papers and the one-a-day exam passed.');
