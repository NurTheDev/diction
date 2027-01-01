import assert from 'node:assert/strict';
import {parentHomeRows,splitDues} from '../src/lib/portal/parent-home-dues';
const rows=parentHomeRows([{id:'a',name:'A'},{id:'b',name:'B'}],[{id:'a',name:'A',outstanding:2000,dueMonths:['2026-11','2026-12']}]);
assert.deepEqual(rows[0],{id:'a',name:'A',outstanding:2000,dueMonths:['2026-11','2026-12']});
assert.deepEqual(rows[1],{id:'b',name:'B',outstanding:null,dueMonths:[]},'missing statement must not pretend no debt');
assert.deepEqual(parentHomeRows([],[]),[]);
// This month's fee before its due day is owed but not late; the two parts always add up to the whole.
const notYet={monthKey:'2027-01',due:1000,payBy:'2027-01-10'};
assert.deepEqual(splitDues({outstanding:3000,dueMonths:['2026-11','2026-12','2027-01'],notYet}),{overdue:2000,months:['2026-11','2026-12'],notYet});
assert.deepEqual(splitDues({outstanding:1000,dueMonths:['2027-01'],notYet}),{overdue:0,months:[],notYet});
assert.deepEqual(splitDues({outstanding:2000,dueMonths:['2026-11','2026-12']}),{overdue:2000,months:['2026-11','2026-12'],notYet:null});
console.log('Parent dues home: linked children, actual scoped balance and safe unknown state passed.');
