import { NextResponse } from 'next/server';
import type { UploadApiResponse } from 'cloudinary';
import { getPortalUser } from '@/lib/portal-guard';
import { sameOrigin, noStore } from '@/lib/practice-security';
import { checkRateLimit } from '@/lib/rate-limit';
import { getCloudinary } from '@/lib/cloudinary';
import { audit } from '@/lib/admin/helpers';
import { teacherOwnsStudent } from '@/lib/voice-notes/data';
import { acceptableAudio, acceptableDuration, VOICE_FORMATS, VOICE_MAX_BYTES } from '@/lib/voice-notes/rules';
import { notifyVoiceNote } from '@/lib/voice-notes/notify';
import { CenterVoiceNote } from '@/models/CenterVoiceNote';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * #48 · A teacher sends a recorded voice note about one of their own students. Size, type and length are
 * checked here (length from Cloudinary's own measurement); a note that fails after upload is destroyed.
 */
export async function POST(request: Request) {
  let uploaded: UploadApiResponse | undefined;
  try {
    if (!sameOrigin(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: noStore });
    const user = await getPortalUser('teacher');
    if (!user) return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: noStore });
    if (Number(request.headers.get('content-length') || 0) > VOICE_MAX_BYTES + 64 * 1024) return NextResponse.json({ error: 'size' }, { status: 413, headers: noStore });
    if (!await checkRateLimit(`voice-note:${user.id}`, 20)) return NextResponse.json({ error: 'rate' }, { status: 429, headers: noStore });
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'invalid' }, { status: 400, headers: noStore });
    const check = acceptableAudio(file.type, file.size);
    if (check !== 'ok') return NextResponse.json({ error: check }, { status: 400, headers: noStore });
    const student = await teacherOwnsStudent(String(user.id), String(form.get('student') || ''));
    if (!student) return NextResponse.json({ error: 'invalid' }, { status: 400, headers: noStore });
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
      return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: noStore });
    }
    const payload = Buffer.from(await file.arrayBuffer());
    const cloudinary = getCloudinary();
    uploaded = await new Promise<UploadApiResponse>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: 'dictioncoaching/voice-notes', resource_type: 'video', allowed_formats: [...VOICE_FORMATS] },
        (error, result) => (error || !result ? reject(error || new Error('Upload failed')) : resolve(result)),
      );
      stream.end(payload);
    });
    if (!acceptableDuration(uploaded.duration)) {
      await cloudinary.uploader.destroy(uploaded.public_id, { resource_type: 'video' });
      uploaded = undefined;
      return NextResponse.json({ error: 'long' }, { status: 400, headers: noStore });
    }
    const note = await CenterVoiceNote.create({
      student: student._id, classGroup: student.classGroup, teacher: user.id, teacherName: String(user.name || '').slice(0, 120),
      url: uploaded.secure_url, publicId: uploaded.public_id, seconds: Math.round(Number(uploaded.duration)), bytes: uploaded.bytes,
    });
    await audit(String(user.id), 'voice-note.create', String(note._id));
    await notifyVoiceNote(student);
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch {
    if (uploaded) { try { await getCloudinary().uploader.destroy(uploaded.public_id, { resource_type: 'video' }); } catch { console.error('Unable to clean up an orphaned voice note.'); } }
    return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: noStore });
  }
}
