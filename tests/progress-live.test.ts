/** How a student is doing, from the records alone. Run: npx tsx tests/progress-live.test.ts */
import assert from 'node:assert/strict';
import {LIVE_PARTS,LIVE_WEIGHTS,liveChange,liveMonth} from '../src/lib/progress/live-rules';

const none={rolls:[],exams:[],homework:[]};
assert.equal(LIVE_PARTS.reduce((sum,part)=>sum+LIVE_WEIGHTS[part],0),100,'the same 100 as the monthly report');

// Nothing written down is nothing known, never a zero.
assert.deepEqual([liveMonth('2150-01',none).value,liveMonth('2150-01',none).parts],[null,{}]);

// Late is still there; an absent exam is counted aside and does not pull the average down.
const january=liveMonth('2150-01',{rolls:['present','late','absent','present'],exams:[80,null,60],homework:[true,false]});
assert.deepEqual(january.parts,{attendance:75,exams:70,homework:50});
assert.deepEqual(january.counts,{held:4,attended:3,exams:2,missed:1,given:2,done:1});
assert.equal(january.value,Math.round((75*25+70*30+50*15)/70));

// The roll beats what somebody typed; typed numbers only fill a month without a roll.
const typed={daysHeld:10,daysAttended:9,homeworkAssigned:null,homeworkCompleted:null,ratings:{homework:5,focus:3,behavior:null,writing:5}};
assert.equal(liveMonth('2150-01',{...none,rolls:['absent'],typed}).parts.attendance,0);
assert.deepEqual(liveMonth('2150-01',{...none,typed}).parts,{attendance:90,homework:100,classwork:75});

// A homework rating wins over the count, as in the report, and is never compared with another month's count.
const rated=liveMonth('2150-02',{rolls:['present'],exams:[],homework:[true,false],typed:{ratings:{homework:4}}});
assert.deepEqual([rated.parts.homework,rated.rated],[75,true]);
assert.deepEqual(Object.keys(liveChange([rated,january]).parts),['attendance']);

// Two months are compared only where both have something: a new exam alone is not "better".
const february=liveMonth('2150-02',{rolls:['present','present','present','absent'],exams:[20],homework:[]});
const december=liveMonth('2149-12',{rolls:['present','absent'],exams:[],homework:[]});
const step=liveChange([december,february]);
assert.deepEqual([step.now?.month,step.before?.month,step.change,step.parts,step.verdict],['2150-02','2149-12',25,{attendance:25},'better']);
assert.equal(liveChange([february,january]).verdict,'care');
assert.equal(liveChange([january,liveMonth('2150-02',none),{...january,month:'2150-03'}]).verdict,'same','an empty month between two is stepped over');
assert.equal(liveChange([january]).verdict,'first');
assert.equal(liveChange([liveMonth('2150-01',none)]).verdict,'none');
assert.equal(liveChange([liveMonth('2150-02',{...none,exams:[50]}),december]).verdict,'first','no shared area, no comparison');
console.log('Live progress: missing is not zero, absent exams aside, the roll before typed numbers, months compared only where both know.');
