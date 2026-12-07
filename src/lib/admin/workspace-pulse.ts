import "server-only";
/**
 * UX-D · Overview exam pulse: what is coming up next, and which held exams are still waiting for marks.
 *
 * Read from the same `CenterExam` / `CenterExamResult` / `CenterClassGroup` collections as `/admin/center-exams`
 * so dates, statuses and result counts can never disagree with the exam hub. A failed read is returned as
 * `error: true` rather than throwing, so one slow collection never blanks the owner's morning screen.
 */
import type mongoose from "mongoose";
import {
  CenterClassGroup,
  CenterExam,
  CenterExamResult,
} from "@/models/CenterRecords";
import { dhakaCalendar } from "@/lib/center/month-status";

export type PulseExam = {
  id: string;
  name: string;
  type: string;
  date: string;
  status: string;
  classes: string[];
  subjectCount: number;
  results: number;
};

export type WorkspacePulse = {
  today: string;
  upcoming: PulseExam[];
  awaitingMarks: PulseExam[];
  error: boolean;
};

type ExamDoc = {
  _id: mongoose.Types.ObjectId;
  name: { bn?: string; en?: string };
  type: string;
  date: string;
  status: string;
  classGroups: mongoose.Types.ObjectId[];
  subjects: unknown[];
};

export async function loadWorkspacePulse(
  locale: string,
  now = new Date(),
): Promise<WorkspacePulse> {
  const cal = dhakaCalendar(now);
  const today = `${cal.year}-${String(cal.month).padStart(2, "0")}-${String(cal.day).padStart(2, "0")}`;
  const empty: WorkspacePulse = {
    today,
    upcoming: [],
    awaitingMarks: [],
    error: false,
  };
  try {
    const [upcomingDocs, heldDocs] = await Promise.all([
      CenterExam.find({ date: { $gte: today } })
        .select("name type date status classGroups subjects")
        .sort({ date: 1, _id: 1 })
        .limit(4)
        .lean<ExamDoc[]>(),
      /* Drafts whose exam day has arrived (or passed within the last 45 days) still need marks entered
         and published — the exact list an operator otherwise has to filter `/admin/center-exams` to find. */
      CenterExam.find({
        date: { $lt: today },
        status: "draft",
        createdAt: { $gte: new Date(now.getTime() - 45 * 86_400_000) },
      })
        .select("name type date status classGroups subjects")
        .sort({ date: -1, _id: -1 })
        .limit(3)
        .lean<ExamDoc[]>(),
    ]);
    const docs = [...upcomingDocs, ...heldDocs];
    if (!docs.length) return empty;

    const classIds = [
      ...new Set(docs.flatMap((d) => d.classGroups.map((id) => String(id)))),
    ];
    const [groups, counts] = await Promise.all([
      CenterClassGroup.find({ _id: { $in: classIds } })
        .select("name")
        .lean<{ _id: mongoose.Types.ObjectId; name: { bn?: string; en?: string } }[]>(),
      CenterExamResult.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
        { $match: { exam: { $in: docs.map((d) => d._id) } } },
        { $group: { _id: "$exam", count: { $sum: 1 } } },
      ]),
    ]);
    const lang = locale === "en" ? "en" : "bn";
    const local = (n?: { bn?: string; en?: string }) =>
      (lang === "en" ? n?.en || n?.bn : n?.bn || n?.en) || "";
    const classNames = new Map(groups.map((g) => [String(g._id), local(g.name)]));
    const resultCounts = new Map(
      counts.map((row) => [String(row._id), row.count]),
    );
    const mapDoc = (doc: ExamDoc): PulseExam => ({
      id: String(doc._id),
      name: local(doc.name),
      type: doc.type,
      date: doc.date,
      status: doc.status,
      classes: doc.classGroups
        .map((id) => classNames.get(String(id)) || "")
        .filter(Boolean),
      subjectCount: Array.isArray(doc.subjects) ? doc.subjects.length : 0,
      results: resultCounts.get(String(doc._id)) || 0,
    });
    return {
      today,
      upcoming: upcomingDocs.map(mapDoc),
      awaitingMarks: heldDocs.map(mapDoc),
      error: false,
    };
  } catch {
    return { ...empty, error: true };
  }
}
