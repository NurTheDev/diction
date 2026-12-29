'use server';
import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { portalResultStudents, studentResultHistory } from '@/lib/exams/student-results';
import { getPortalUser } from '@/lib/portal-guard';
import { lastMarks, MAX_GOALS } from '@/lib/portal/goals';
import { StudentGoal } from '@/models/StudentGoal';

const own = async () => { const user = await getPortalUser('student'); return user ? (await portalResultStudents({ id: user.id, role: 'student' }))[0]?.id || null : null; };
const refresh = () => { for (const lang of ['bn', 'en']) revalidatePath(`/${lang}/dashboard`); };

/** Where the student stands is read here from the published results; the page sends only the subject and the wish. */
export async function setGoal(subject: string, target: number): Promise<boolean> {
  try {
    const student = await own(), mark = student && lastMarks((await studentResultHistory(student, 'bn'))?.results || []).find((row) => row.subject === subject);
    if (!student || !mark || !Number.isFinite(target) || target <= mark.obtained || target > mark.full) return false;
    await StudentGoal.updateMany({ student, subject, closedAt: null }, { $set: { closedAt: new Date() } });
    if (await StudentGoal.countDocuments({ student, closedAt: null }) >= MAX_GOALS) return false;
    await StudentGoal.create({ student, subject, from: mark.obtained, full: mark.full, target, since: mark.date });
    refresh();
    return true;
  } catch (error) { console.error('GOAL_FAILED', error instanceof Error ? error.name : ''); return false; }
}
export async function closeGoal(id: string): Promise<boolean> {
  try {
    const student = await own();
    if (!student || !mongoose.isValidObjectId(id)) return false;
    const done = await StudentGoal.updateOne({ _id: id, student, closedAt: null }, { $set: { closedAt: new Date() } });
    refresh();
    return done.matchedCount === 1;
  } catch { return false; }
}
