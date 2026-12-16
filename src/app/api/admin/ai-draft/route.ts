import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdmin } from '@/lib/admin/guard';
import { sameOrigin, noStore } from '@/lib/practice-security';
import { checkRateLimit } from '@/lib/rate-limit';
import { connectDB } from '@/lib/db';
import { draftText } from '@/lib/ai-helpers';
export const dynamic = 'force-dynamic';

const input = z.object({ kind: z.enum(['notice', 'sms']), lang: z.enum(['bn', 'en']), topic: z.string().trim().min(3).max(400) }).strict();

/** #47 · "Draft with AI": returns text for a person to edit. Nothing is saved or sent from here. */
export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) return NextResponse.json({ status: 'forbidden' }, { status: 403, headers: noStore });
    const admin = await getAdmin();
    if (!admin) return NextResponse.json({ status: 'forbidden' }, { status: 401, headers: noStore });
    if (!await checkRateLimit(`ai-draft:${admin.id}`, 10)) return NextResponse.json({ status: 'rate' }, { status: 429, headers: noStore });
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ status: 'invalid' }, { status: 400, headers: noStore });
    await connectDB();
    const result = await draftText(parsed.data.kind, parsed.data.lang, parsed.data.topic);
    return NextResponse.json(result, { status: result.status === 'ok' ? 200 : result.status === 'off' ? 503 : 429, headers: noStore });
  } catch { return NextResponse.json({ status: 'provider' }, { status: 503, headers: noStore }); }
}
