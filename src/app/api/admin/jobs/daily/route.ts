import {NextResponse} from 'next/server';
import {cronAuthorized} from '@/lib/admin/cron';
import {recordJob} from '@/lib/admin/job-runs';
import {purgeExpired} from '@/lib/admin/recycle';
import {syncClassIndexes,trimOldLogs} from '@/lib/admin/cron';
import {purgeRemovedStudents} from '@/lib/center/student-purge';
import {keepStudent} from '@/lib/cloud/archive';
import {purgeExpiredProofMilestones} from '@/lib/admin/proof-bin';
import {flushQueuedSms} from '@/lib/center/sms-send';
import {routineRetention} from '@/lib/routine/retention';
import {runAutoDue} from '@/lib/center/sms-dialog';
import {runDailySteps} from '@/lib/admin/daily-job-steps';
import {bookedCallsToFollowUps} from '@/lib/leads/booked-calls';
import {runNewYear} from '@/lib/classes/new-year';
import {repeatTasks} from '@/lib/work-task-repeat';
import {runMorningSummary} from '@/lib/admin/morning-summary';

export const dynamic='force-dynamic';
export const maxDuration=60;

/**
 * The daily housekeeping job (R1 §E5): purge Recycle Bin rows whose 30 days are up (Cloudinary
 * assets first) and trim the SMS/activity logs past 12 months. Vercel Crons calls it on the
 * schedule in vercel.json with `Authorization: Bearer $CRON_SECRET`; without a valid secret it
 * answers 401 and touches nothing.
 *
 * R9 adds the routine's own housekeeping under its own `routine` key, again so the R1 `trim` report
 * keeps its exact shape: working sheets older than sixty days are pruned (a sheet that was sent lives
 * as long as the logs that say what went out), and periods deleted from a week are dropped once their
 * thirty days in that day's own bin are up.
 *
 * R2 adds the SMS half, reported under its own `sms` key so the R1 `trim` report keeps its exact
 * shape: send the automatic due reminders when that toggle is on and today is the chosen day, and
 * flush any batch queued by quiet hours whose time has come. This job runs at 01:00 Asia/Dhaka,
 * inside the default quiet window, so an automatic reminder is queued here and goes out at 07:05 —
 * the dedicated flush job's schedule — rather than waking a parent at one in the morning.
 */
export async function GET(request:Request){
  if(!cronAuthorized(request.headers.get('authorization'),process.env.CRON_SECRET)){
    return NextResponse.json({error:'unauthorized'},{status:401});
  }
  return recordJob('daily',runDaily);
}
async function runDaily(){
  // Work continues when one independent task fails. In particular, the SMS flush
  // still runs *after* the reminder step even if that step rejected.
  // The New Year move goes first and alone: the reminders below read every student's class and fee.
  const newYear=await runDailySteps({classYears:()=>runNewYear()});
  const {results,failures}=await runDailySteps({
    purge:()=>purgeExpired(),
    trim:()=>trimOldLogs(),
    proofMilestones:()=>purgeExpiredProofMilestones(),
    autoDue:()=>runAutoDue(),
    routine:()=>routineRetention(),
    students:()=>purgeRemovedStudents(new Date(),keepStudent),
    indexes:()=>syncClassIndexes(),
    tasks:()=>repeatTasks(),
    bookedCalls:()=>bookedCallsToFollowUps(),
    morningSummary:()=>runMorningSummary(),
  });
  const flushed=await runDailySteps({flush:()=>flushQueuedSms()});
  const failed:string[]=[...newYear.failures,...failures,...flushed.failures].map(String);
  const {purge,trim,proofMilestones,autoDue,routine,students,indexes,tasks,morningSummary}=results;
  const purged=purge?.reduce((sum,report)=>sum+report.purged,0)??null;
  const assetFailures=purge?.reduce((sum,report)=>sum+report.assetFailures,0)??null;
  if(assetFailures){
    failed.push('purge.assets');
    console.error(`Daily job: ${assetFailures} Cloudinary asset(s) could not be destroyed; the records were still purged.`);
  }
  if(students?.failed)failed.push('students.records');
  /* F-10 · report the retention count even when another job failed. */
  if(students&&(students.purged||students.failed))console.log(`Daily job: ${students.purged} removed student(s) past their retention window were purged (${students.logged} activity row(s) written, ${students.failed} failure(s)).`);
  if(indexes?.dropped.length)console.log(`Daily job: ${indexes.dropped.length} class index(es) replaced to match the schema: ${indexes.dropped.join(', ')}.`);
  return NextResponse.json({
    ok:failed.length===0,
    ...(failed.length ? {error:'partial_failure',failed} : {}),
    purged,assetFailures,
    trim:trim?{...trim,proofMilestones}:null,
    sms:{autoDue,morningSummary,flush:flushed.results.flush},routine,students,indexes,tasks,classYears:newYear.results.classYears,
  },{status:failed.length?503:200});
}
