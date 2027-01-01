import 'server-only';
import mongoose from 'mongoose';
import { DailyRoutine, MasterRoutine } from '@/models/Routine';
import { CenterClassGroup } from '@/models/CenterRecords';
import { CLASS_SHIFT_KEYS, SAVED_SHIFT_WORDS } from '@/lib/classes/class-shared';
import { splitsIntoGroups } from '@/lib/classes/class-catalog';
import { STUDENT_GROUPS, takesSubject } from '@/lib/exams/subject-groups';
import { subjectPlan } from '@/lib/exams/subject-plan';
import { examClashes, type ClashEntry, type ExamClash } from './clashes';

/** Days a class does not meet: its weekly days off (Friday when the routine says nothing about Friday) and its holidays from `from` on. */
export async function classDaysOff(classIds: string[], from: string): Promise<Map<string, { offDays: number[]; holidays: string[] }>> {
  const [week, days] = await Promise.all([
    MasterRoutine.find({ classGroup: { $in: classIds }, active: true }).select('classGroup shift weekday dayType').lean<{ classGroup: unknown; shift: string; weekday: number; dayType?: string }[]>(),
    DailyRoutine.find({ classGroup: { $in: classIds }, date: { $gte: from }, status: 'holiday' }).select('classGroup shift date').lean<{ classGroup: unknown; shift: string; date: string }[]>(),
  ]);
  return new Map(classIds.map((id) => {
    const own = week.filter((row) => String(row.classGroup) === id), holidays = days.filter((row) => String(row.classGroup) === id);
    // A class with two shifts is closed only when both shifts are.
    const shifts = new Set(own.map((row) => row.shift)).size || 1;
    return [id, {
      offDays: [0, 1, 2, 3, 4, 5, 6].filter((weekday) => {
        const rows = own.filter((row) => row.weekday === weekday);
        return rows.length ? rows.every((row) => row.dayType === 'off') : weekday === 5;
      }),
      holidays: [...new Set(holidays.map((row) => row.date))].filter((date) => holidays.filter((row) => row.date === date).length >= shifts),
    }];
  }));
}

/** Roadmap #50 · read the class's holidays and weekly day off for the month, then apply the pure rule. */
export async function examClashesFor(classId: string, shift: string, month: string, entries: ClashEntry[]): Promise<ExamClash[]> {
  if (!entries.length || !mongoose.isValidObjectId(classId)) return [];
  // An exam keeps its shift as "morning", the class routine as the Bangla word.
  const shifts = [shift, SAVED_SHIFT_WORDS[(CLASS_SHIFT_KEYS as readonly string[]).indexOf(shift)]].filter(Boolean);
  const [group, plan, holidays, offDays] = await Promise.all([
    CenterClassGroup.findById(classId).select('name level academicYear').lean<{ _id: unknown; name: { bn: string; en?: string }; level?: string; academicYear: number } | null>(),
    subjectPlan(),
    DailyRoutine.find({ classGroup: classId, shift: { $in: shifts }, date: { $regex: `^${month}-` }, status: 'holiday' }).select('date holidayReason').limit(62).lean<{ date: string; holidayReason?: string }[]>(),
    MasterRoutine.find({ classGroup: classId, shift: { $in: shifts }, active: true, dayType: 'off' }).select('weekday').limit(7).lean<{ weekday: number }[]>(),
  ]);
  const split = !!group && splitsIntoGroups({ id: classId, name: group.name, level: group.level, year: group.academicYear }) === true;
  const takes = STUDENT_GROUPS.map((part) => takesSubject(plan, { group: part }));
  return examClashes(entries, new Map(holidays.map((h) => [h.date, h.holidayReason || ''])), new Set(offDays.map((d) => d.weekday)),
    split ? (day) => Math.max(...takes.map((sits) => day.filter((e) => sits(e.subject, e.groups)).length)) : undefined);
}
