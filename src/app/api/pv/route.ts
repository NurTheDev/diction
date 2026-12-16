import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { checkRateLimit } from '@/lib/rate-limit';
import { dhakaCalendar } from '@/lib/center/month-status';
import { countablePath, isBot } from '@/lib/reports/page-views';
import { PageView } from '@/models/PageView';

export const dynamic = 'force-dynamic';

/** #31 · count one public page view. Always answers 204: a counter must never break or slow a page. */
export async function POST(request: Request) {
  try {
    if (isBot(request.headers.get('user-agent'))) return new NextResponse(null, { status: 204 });
    const body = await request.json().catch(() => null) as { path?: unknown } | null;
    const path = countablePath(body?.path);
    if (!path) return new NextResponse(null, { status: 204 });
    await connectDB();
    if (!(await checkRateLimit('page-view', 120))) return new NextResponse(null, { status: 204 });
    const now = new Date(), d = dhakaCalendar(now);
    const day = `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
    await PageView.updateOne({ day, path },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + 400 * 86400000) } }, { upsert: true });
  } catch {
    /* a lost count is fine; a broken page is not */
  }
  return new NextResponse(null, { status: 204 });
}
