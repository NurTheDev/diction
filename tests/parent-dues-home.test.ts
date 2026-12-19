import assert from 'node:assert/strict';
import {parentHomeRows} from '../src/lib/portal/parent-home-dues';
const rows=parentHomeRows([{id:'a',name:'A'},{id:'b',name:'B'}],[{id:'a',name:'A',outstanding:2000,dueMonths:['2026-11','2026-12']}]);
assert.deepEqual(rows[0],{id:'a',name:'A',outstanding:2000,dueMonths:['2026-11','2026-12']});
assert.deepEqual(rows[1],{id:'b',name:'B',outstanding:null,dueMonths:[]},'missing statement must not pretend no debt');
assert.deepEqual(parentHomeRows([],[]),[]);
console.log('Parent dues home: linked children, actual scoped balance and safe unknown state passed.');
