import assert from 'node:assert/strict';
import {visitorCallFilter} from '../src/lib/leads/leads';
const before=new Date('2026-12-06T17:30:00Z'); // Dhaka Dec 6, 23:30
const after=new Date('2026-12-06T18:30:00Z'); // Dhaka Dec 7, 00:30
assert.deepEqual(visitorCallFilter(before),{status:{$nin:['admitted','not_interested','do_not_contact']},doNotContact:{$ne:true},nextFollowUp:{$ne:null,$lte:'2026-12-06'}});
assert.deepEqual(visitorCallFilter(after).nextFollowUp,{$ne:null,$lte:'2026-12-07'});
console.log('Visitor call filter passed: active/contactable only; Dhaka midnight moves the call day.');
