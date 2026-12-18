import assert from 'node:assert/strict';
import {initialRollMarks} from '../src/lib/attendance/roll-draft';
const rows=[{id:'one',mark:null,onHold:false},{id:'two',mark:null,onHold:false},{id:'held',mark:null,onHold:true}] as const;
assert.deepEqual(initialRollMarks([...rows],-1,true),{one:'present',two:'present',held:null},'new editable roll starts active students present only');
assert.deepEqual(initialRollMarks([...rows],-1,false),{one:null,two:null,held:null},'read-only dates must not imply recorded presence');
const saved=[{id:'one',mark:'absent' as const,onHold:false},{id:'two',mark:'late' as const,onHold:false},{id:'new',mark:null,onHold:false},{id:'held',mark:null,onHold:true}];
assert.deepEqual(initialRollMarks(saved,0,true),{one:'absent',two:'late',new:null,held:null},'saved marks and newly unmarked students never reset');
assert.deepEqual(initialRollMarks(saved,3,true),{one:'absent',two:'late',new:null,held:null},'later saved revision unchanged');
console.log('Roll by exception: only a new editable sheet drafts present marks; held and read-only students stay unmarked; saved absences and additions stay intact.');
