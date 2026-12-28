import { NextResponse } from 'next/server';
import { cronAuthorized } from '@/lib/admin/cron';
import { recordJob } from '@/lib/admin/job-runs';
import { runCloudWork } from '@/lib/cloud/job';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * 02:30 in Dhaka, after the daily job: copy new PDFs and pictures to the cloud, take the weekly full copy,
 * and make room when the database is filling. What does not fit in this night goes on the next one.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return recordJob('cloud', async () => {
    try {
      // One request may still run for 25 seconds after the deadline.
      const work = await runCloudWork({ deadline: Date.now() + 32_000 });
      return NextResponse.json({ ok: !work.full, ...(work.full ? { failed: ['space'] } : {}), ...work });
    } catch (error) {
      console.error('Cloud copy failed.', error);
      return NextResponse.json({ ok: false, failed: ['cloud'] }, { status: 503 });
    }
  });
}
