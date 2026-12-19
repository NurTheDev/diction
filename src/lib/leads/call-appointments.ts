import {leadScheduleDay} from './lead-schedule';

export type CallAppointmentCheck=
  | {ok:true;day:string;time:string;at:Date}
  | {ok:false;code:'INVALID_DAY'|'INVALID_TIME'|'PAST_TIME'};

/** A manual call has an actual time in Asia/Dhaka, unlike the day-only follow-up queue. */
export function checkCallAppointment(dayValue:unknown,timeValue:unknown,now:Date=new Date()):CallAppointmentCheck{
  const day=leadScheduleDay(dayValue);
  if(!day)return {ok:false,code:'INVALID_DAY'};
  const time=String(timeValue??'').trim();
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return {ok:false,code:'INVALID_TIME'};
  const at=new Date(`${day}T${time}:00+06:00`);
  if(!Number.isFinite(at.getTime())||at.getTime()<=now.getTime())return {ok:false,code:'PAST_TIME'};
  return {ok:true,day,time,at};
}
