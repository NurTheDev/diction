import assert from 'node:assert/strict';
import {checkCallAppointment} from '../src/lib/leads/call-appointments';

const now=new Date('2026-12-06T07:00:00.000Z'); // 13:00 in Dhaka
assert.deepEqual(checkCallAppointment('2026-12-06','14:30',now),{
  ok:true,day:'2026-12-06',time:'14:30',at:new Date('2026-12-06T08:30:00.000Z'),
},'the selected call time is an instant in Asia/Dhaka');
assert.deepEqual(checkCallAppointment('2026-12-06','12:59',now),{ok:false,code:'PAST_TIME'});
assert.deepEqual(checkCallAppointment('2026-02-31','14:30',now),{ok:false,code:'INVALID_DAY'});
assert.deepEqual(checkCallAppointment('2026-12-07','24:00',now),{ok:false,code:'INVALID_TIME'});
assert.deepEqual(checkCallAppointment('2026-12-07','16:60',now),{ok:false,code:'INVALID_TIME'});
assert.equal(checkCallAppointment('2026-12-07','09:05',now).ok,true,'future days are accepted');
console.log('Visitor call appointments: Dhaka time, future-only, calendar and clock validity.');
