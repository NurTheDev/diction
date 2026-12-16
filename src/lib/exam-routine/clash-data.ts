import 'server-only';
import mongoose from 'mongoose';
import { DailyRoutine, MasterRoutine } from '@/models/Routine';
import { examClashes, type ExamClash } from './clashes';

/** Roadmap #50 · read the class's holidays and weekly day off for the month, then apply the pure rule. */
export async function examClashesFor(classId: string, shift: string, month: string, entries: { date: string; subject: string }[]): Promise<ExamClash[]> {
  if (!entries.length || !mongoose.isValidObjectId(classId)) return [];
  const [holidays, offDays] = await Promise.all([
    DailyRoutine.find({ classGroup: classId, shift, date: { $regex: `^${month}-` }, status: 'holiday' }).select('date holidayReason').limit(62).lean<{ date: string; holidayReason?: string }[]>(),
    MasterRoutine.find({ classGroup: classId, shift, active: true, dayType: 'off' }).select('weekday').limit(7).lean<{ weekday: number }[]>(),
  ]);
  return examClashes(entries, new Map(holidays.map((h) => [h.date, h.holidayReason || ''])), new Set(offDays.map((d) => d.weekday)));
}
