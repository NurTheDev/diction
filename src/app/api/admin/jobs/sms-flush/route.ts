import {NextResponse} from 'next/server';
import {cronAuthorized} from '@/lib/admin/cron';
import {recordJob} from '@/lib/admin/job-runs';
import {flushQueuedSms} from '@/lib/center/sms-send';
import {reconcileLeadSchedules,runDueLeadSchedules} from '@/lib/leads/lead-schedule-db';
import {sendDueNotices} from '@/lib/portal/scheduled-notices';
import {runWeeklySummary} from '@/lib/push/weekly';
import {runBirthdays} from '@/lib/push/birthday';
import {runDuePush} from '@/lib/push/dues';
import {runWhatsappInvites} from '@/lib/push/whatsapp';
import {runExamReminders,runFeeReceived,runHomeworkReminders,runStaffMorning} from '@/lib/push/morning';

export const dynamic='force-dynamic';
export const maxDuration=60;

/**
 * The daily SMS window (R2), plus the visitor schedules that are due (R3 schedule).
 *
 * A send made inside quiet hours is stored as a `queued` batch with `scheduledFor` at the moment the
 * window closes; this job is what actually sends it. It runs just after the default window ends
 * (07:05 Asia/Dhaka) and touches only batches whose scheduled time has passed, so an operator who
 * changes quiet hours still gets their messages on the next run rather than at a wrong hour.
 *
 * A scheduled visitor message runs HERE after the flush. This is the only place it runs, so the
 * 07:05 promise on the form is exact: a schedule due on a day the platform skipped is picked up by
 * the next run, because the query asks for everything whose time has passed, not only for today.
 * Reconciliation runs afterwards so a schedule that was queued (custom quiet hours covering 07:05)
 * becomes "sent", "partly sent" or "failed" from its batch, rather than sitting on "queued" forever.
 *
 * Roadmap #9: the morning after the fee due day, the free dues push (first rung, before any paid SMS).
 * Roadmap #51: every morning, free birthday wishes by push. Roadmap #19: on Fridays the free weekly push summary for families runs last, here at 07:05 rather than in
 * the 01:00 job, so nobody is woken. It never sends SMS and never fails the SMS work before it.
 *
 * Class notices written for today go out first. The other free morning messages (staff to-do list, exam tomorrow, homework due tomorrow, fee received)
 * run between them. One that fails is named under `pushFailed` and in the job's record; the rest still run.
 *
 * Same bearer-secret policy as the daily job: no valid `CRON_SECRET`, no work.
 */
export async function GET(request:Request){
  if(!cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET)){
    return NextResponse.json({error:'unauthorized'},{status:401});
  }
  return recordJob('smsFlush',runMorning);
}
async function runMorning(){
  const deadline=Date.now()+50_000;
  try{
    const schedules=await runDueLeadSchedules(new Date());
    const outcome=await flushQueuedSms(new Date());
    const reconciled=await reconcileLeadSchedules();
    if(outcome.failed)console.error(`SMS flush: ${outcome.failed} message(s) failed and stay failed for an explicit retry.`);
    if(schedules.failed||schedules.sent)console.log(`Visitor schedules: ${schedules.due} due, ${schedules.sent} sent, ${schedules.failed} failed, ${schedules.skipped} skipped.`);
    const pushFailed:string[]=[];
    const push=<T,>(name:string,work:()=>Promise<T>)=>work().catch(error=>{console.error(`Morning push: ${name} failed.`,error);pushFailed.push(name);return {ran:false as const,reason:'failed'};});
    const notices=await push('notices',()=>sendDueNotices({deadline}));
    const exams=await push('exams',()=>runExamReminders({deadline}));
    const homework=await push('homework',()=>runHomeworkReminders({deadline}));
    const fees=await push('fees',()=>runFeeReceived({deadline}));
    const whatsapp=await push('whatsapp',()=>runWhatsappInvites({deadline}));
    const birthdays=await push('birthdays',()=>runBirthdays());
    const duesPush=await push('duesPush',()=>runDuePush());
    // Every person's list is worked out on its own, so it gets a share of the time and no more.
    const staff=await push('staffMorning',()=>runStaffMorning({deadline:Math.min(deadline,Date.now()+15_000)}));
    // Last, because on Fridays it is the longest: it stops at the deadline rather than being cut off.
    const weekly=await push('weekly',()=>runWeeklySummary({deadline}));
    if(weekly.ran)console.log(`Weekly push: ${weekly.people} people, ${weekly.sent} sent, ${weekly.skipped} skipped, ${weekly.failed} failed.`);
    return NextResponse.json({ok:true,...outcome,schedules,reconciled,notices,staff,exams,homework,fees,whatsapp,weekly,birthdays,duesPush,pushFailed});
  }catch(error){
    console.error('SMS flush failed.',error);
    return NextResponse.json({error:'unavailable'},{status:503});
  }
}
