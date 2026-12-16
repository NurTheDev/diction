"use server";
/**
 * UX-D · Overview command bar search.
 *
 * One debounced round trip finds students (name, student ID or guardian/student phone) and exams by name,
 * narrowed by the caller's role with the exact same `permitted()` table the sidebar uses. Queries are
 * escaped with `literalSearch` so user input can never become a regular-expression DoS, and capped at
 * six students + four exams so typing stays instant. #35 adds visitors (name, lead ID, phone) and
 * receipts (exact receipt number, admin roles only, like student records).
 */
import { permitted } from "@/components/admin/nav-items";
import { formatDigits } from "@/lib/admin/format";
import { getStaff } from "@/lib/admin/guard";
import { literalSearch } from "@/lib/admin/literal-search";
import { connectDB } from "@/lib/db";
import { findReceipts, type ReceiptHit } from "@/lib/center/receipt-search";
import { CenterClassGroup, CenterExam, CenterStudent } from "@/models/CenterRecords";
import { Lead } from "@/models/Lead";

export type WorkspaceStudentHit = {
  id: string;
  studentCode: string;
  name: string;
  className: string;
  phone: string;
  status: string;
};

export type WorkspaceExamHit = {
  id: string;
  name: string;
  date: string;
  status: string;
};

/** #35 · a visitor (lead), opened by its lead ID. */
export type WorkspaceVisitorHit = { leadId: string; name: string; phone: string; status: string };

/** #35 · one receipt number for one student (lookup in `lib/center/receipt-search`). */
export type WorkspaceReceiptHit = ReceiptHit;

export type WorkspaceSearchResult =
  | {
      ok: true;
      students: WorkspaceStudentHit[];
      exams: WorkspaceExamHit[];
      visitors: WorkspaceVisitorHit[];
      receipts: WorkspaceReceiptHit[];
    }
  | { ok: false; students: []; exams: []; visitors: []; receipts: [] };

const EMPTY: { students: []; exams: []; visitors: []; receipts: [] } = {
  students: [],
  exams: [],
  visitors: [],
  receipts: [],
};

export async function quickWorkspaceSearch(
  rawQuery: string,
  locale: string,
): Promise<WorkspaceSearchResult> {
  const staff = await getStaff();
  if (!staff) return { ok: false, ...EMPTY };
  const q = String(rawQuery || "").trim().slice(0, 80);
  if (q.length < 2) return { ok: true, ...EMPTY };

  const canStudents = permitted("centerStudents", staff.role);
  const canExams = permitted("centerExams", staff.role);
  const canVisitors = permitted("leads", staff.role);
  if (!canStudents && !canExams && !canVisitors)
    return { ok: true, ...EMPTY };

  try {
    await connectDB();
    const textRx = literalSearch(q);
    const digitRx = literalSearch(formatDigits(q, "en"));
    const lang = locale === "en" ? "en" : "bn";
    const local = (n?: { bn?: string; en?: string } | null) =>
      (lang === "en" ? n?.en || n?.bn : n?.bn || n?.en) || "";

    const [studentDocs, examDocs, leadDocs, receipts] = await Promise.all([
      canStudents
        ? CenterStudent.find({
            status: { $ne: "removed" },
            $or: [
              { "name.bn": textRx },
              { "name.en": textRx },
              { studentId: digitRx },
              { guardianPhone: digitRx },
              { studentPhone: digitRx },
            ],
          })
            .select("studentId name classGroup guardianPhone status")
            .sort({ status: 1, "name.bn": 1 })
            .limit(6)
            .lean<{
              _id: unknown;
              studentId: string;
              name: { bn?: string; en?: string };
              classGroup: unknown;
              guardianPhone?: string;
              status: string;
            }[]>()
        : Promise.resolve([]),
      canExams
        ? CenterExam.find({
            $or: [{ "name.bn": textRx }, { "name.en": textRx }],
          })
            .select("name date status")
            .sort({ date: -1, _id: -1 })
            .limit(4)
            .lean<{
              _id: unknown;
              name: { bn?: string; en?: string };
              date: string;
              status: string;
            }[]>()
        : Promise.resolve([]),
      canVisitors
        ? Lead.find({
            deletedAt: null,
            $or: [
              { studentName: textRx },
              { leadId: digitRx },
              { "phones.normalized": digitRx },
            ],
          })
            .select("leadId studentName phones status")
            .sort({ updatedAt: -1 })
            .limit(4)
            .lean<{
              leadId: string;
              studentName: string;
              phones?: { normalized: string }[];
              status: string;
            }[]>()
        : Promise.resolve([]),
      /* Receipts are exact and admin-only, like student records. */
      canStudents ? findReceipts(q, lang) : Promise.resolve([]),
    ]);

    const classIds = [
      ...new Set(studentDocs.map((s) => String(s.classGroup)).filter(Boolean)),
    ];
    const groups = classIds.length
      ? await CenterClassGroup.find({ _id: { $in: classIds } })
          .select("name")
          .lean<{ _id: unknown; name: { bn?: string; en?: string } }[]>()
      : [];
    const classNames = new Map(
      groups.map((g) => [String(g._id), local(g.name)]),
    );

    return {
      ok: true,
      students: studentDocs.map((s) => ({
        id: String(s._id),
        studentCode: s.studentId || "",
        name: local(s.name),
        className: classNames.get(String(s.classGroup)) || "",
        phone: s.guardianPhone || "",
        status: s.status || "active",
      })),
      exams: examDocs.map((e) => ({
        id: String(e._id),
        name: local(e.name),
        date: e.date || "",
        status: e.status || "draft",
      })),
      visitors: leadDocs.map((l) => ({
        leadId: l.leadId,
        name: l.studentName,
        phone: l.phones?.[0]?.normalized || "",
        status: l.status || "new",
      })),
      receipts,
    };
  } catch {
    return { ok: false, ...EMPTY };
  }
}
