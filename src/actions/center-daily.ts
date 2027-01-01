"use server";
import { requireAdmin, requireFeaturePermission } from "@/lib/admin/guard";
import { connectDB } from "@/lib/db";
import { validSiblingPercent } from "@/lib/center/discount-rules";
import { siblingCount } from "@/lib/center/siblings";
import { calculateStudentDues, monthKey } from "@/lib/center/dues";
import { acquireCenterLocks } from "@/lib/center/import-locks";
import {
  dhakaCalendar,
  monthStatus,
  type FeeChange,
  type HoldPeriod,
  type YearMonth,
} from "@/lib/center/month-status";
import {
  CenterActivityLog,
  CenterCashBatch,
  CenterClassGroup,
  CenterFeeWaiver,
  CenterPayment,
  CenterSettings,
  CenterStudent,
} from "@/models/CenterRecords";
import mongoose from "mongoose";
import { examOnlyPayments } from "@/lib/reports/report-rows";
import { liveCollectList } from "@/lib/center/dues-query";

type Student = {
  _id: mongoose.Types.ObjectId;
  studentId: string;
  name: { bn: string };
  classGroup: mongoose.Types.ObjectId;
  guardianPhone: string;
  startMonth: YearMonth;
  feeHistory: FeeChange[];
  holds: HoldPeriod[];
  status: "active" | "on_hold";
  removal?: { leaveDate?: string };
};
type Payment = {
  _id: mongoose.Types.ObjectId;
  student: mongoose.Types.ObjectId;
  academicYear: number;
  month?: number;
  type: string;
  receiptNo?: string;
  amount: number;
  discount?: number;
  status: string;
  paidOn?: string;
  groupId: string;
  note?: string;
  voidReason?: string;
};
/** The collect screen's starting list: every student who owes, oldest owed month first. Read-only. */
export async function collectDueStudents() {
  await requireFeaturePermission('payments','read');
  await connectDB();
  return liveCollectList();
}
export async function loadCashStudent(id: string, year: number) {
  await requireFeaturePermission('payments','read');
  if (
    !mongoose.isValidObjectId(id) ||
    !Number.isInteger(year) ||
    year < 1900 ||
    year > 2200
  )
    throw Error("INVALID_INPUT");
  const student = await CenterStudent.findOne({
    _id: id,
    status: { $in: ["active", "on_hold"] },
  })
    .select(
      "name studentId classGroup guardianPhone startMonth feeHistory holds status removal",
    )
    .lean<Student>();
  if (!student) throw Error("STUDENT_UNAVAILABLE");
  const [group, payments, waivers, settings] = await Promise.all([
    CenterClassGroup.findById(student.classGroup)
      .select("name academicYear")
      .lean<{ name: { bn: string }; academicYear: number }>(),
    CenterPayment.find({ student: id })
      .select(
        "student type academicYear month receiptNo amount discount status paidOn groupId note voidReason",
      )
      .sort({ createdAt: -1, _id: -1 })
      .limit(10001)
      .lean<Payment[]>(),
    CenterFeeWaiver.find({ student: id, status: { $ne: "void" } })
      .select("year month")
      .lean<{ year: number; month: number }[]>(),
    CenterSettings.findOne({ key: "main" })
      .select("dueDay siblingDiscountPercent")
      .lean<{ dueDay: number; siblingDiscountPercent?: number }>(),
  ]);
  if (payments.length > 10000) throw Error("TOO_MANY_PAYMENTS");
  const siblingPercent = settings?.siblingDiscountPercent ?? 0,
    siblings = await siblingCount(String(student._id), student.guardianPhone || ""),
    activeSiblings = /^01[3-9]\d{8}$/.test(student.guardianPhone || "") ? await CenterStudent.countDocuments({_id:{$ne:student._id},guardianPhone:student.guardianPhone,status:"active"}) : 0;
  const valid = payments.filter((p) => p.status === "valid"),
    paid: Record<string, number> = {};
  for (const p of valid.filter((x) => x.type === "monthly" && x.month)) {
    const k = monthKey(p.academicYear, p.month!);
    paid[k] = (paid[k] || 0) + p.amount;
    if (!Number.isSafeInteger(paid[k])) throw Error("UNSAFE_SUM");
  }
  const waived = new Set(waivers.map((x) => monthKey(x.year, x.month))),
    dueDay = settings?.dueDay ?? 10,
    months = Array.from({ length: 12 }, (_, i) => {
      const month = i + 1,
        entries = valid.filter(
          (x) =>
            x.type === "monthly" &&
            x.academicYear === year &&
            x.month === month,
        ),
        result = monthStatus({
          month: { year, month },
          startMonth: student.startMonth,
          feeHistory: student.feeHistory,
          holds: student.holds || [],
          paid: paid[monthKey(year, month)] || 0,
          waived: waived.has(monthKey(year, month)),
          dueDay,
        });
      return {
        ...result,
        month,
        receipts: entries.map((p) => ({
          receipt: p.receiptNo || "",
          amount: p.amount,
        })),
      };
    });
  const now = new Date(),
    dues = calculateStudentDues(
      { ...student, payments: paid, waivers: waived },
      now,
      dueDay,
    ),
    current = dhakaCalendar(now),
    currentMonth = {year:current.year,month:current.month},
    currentStatus = monthStatus({month:currentMonth,startMonth:student.startMonth,
      feeHistory:student.feeHistory,holds:student.holds||[],paid:paid[monthKey(current.year,current.month)]||0,
      waived:waived.has(monthKey(current.year,current.month)),dueDay,now}),
    nextUnpaid = dues.months[0] || (currentStatus.due>0?{...currentMonth,due:currentStatus.due}:null),
    applicable = student.feeHistory
      .filter(
        (f) =>
          f.effectiveFrom.year * 12 + f.effectiveFrom.month <=
          current.year * 12 + current.month,
      )
      .sort(
        (a, b) =>
          b.effectiveFrom.year * 12 +
          b.effectiveFrom.month -
          (a.effectiveFrom.year * 12 + a.effectiveFrom.month),
      )[0];
  return {
    id: String(student._id),
    studentId: student.studentId,
    name: student.name.bn,
    phone: student.guardianPhone || "",
    className: group?.name.bn || "",
    classYear: group?.academicYear || year,
    status: student.status,
    monthlyFee: applicable?.amount ?? null,
    totalDue: dues.total,
    nextUnpaid,
    /* #10 · evidence for the suggested sibling discount; the screen only suggests it. */
    siblingPercent,
    siblings,
    activeSiblings,
    year,
    months,
    ledger: payments.map((p) => ({
      id: String(p._id),
      type: p.type,
      year: p.academicYear,
      month: p.month || 0,
      receipt: p.receiptNo || "",
      amount: p.amount,
      discount: p.discount || 0,
      status: p.status,
      date: p.paidOn || "",
      note: p.note || "",
      reason: p.voidReason || "",
      groupId: p.groupId,
    })),
  };
}
export async function todayCenterCash() {
  await requireFeaturePermission('payments','read');
  const t = dhakaCalendar(new Date()),
    today = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
  const batches = await CenterCashBatch.find({ paidOn: today, status: "valid" })
    .select("student receiptNo paymentIds createdAt")
    .sort({ createdAt: -1 })
    .limit(1001)
    .lean<
      {
        _id: mongoose.Types.ObjectId;
        student: mongoose.Types.ObjectId;
        receiptNo: string;
        paymentIds: mongoose.Types.ObjectId[];
      }[]
    >();
  if (batches.length > 1000) throw Error("TOO_MANY_RECEIPTS");
  const ids = batches.flatMap((b) => b.paymentIds),
    [payments, students] = await Promise.all([
      CenterPayment.find({ _id: { $in: ids }, status: "valid" })
        .select("amount discount")
        .lean<
          { _id: mongoose.Types.ObjectId; amount: number; discount?: number }[]
        >(),
      CenterStudent.find({ _id: { $in: batches.map((b) => b.student) } })
        .select("name")
        .lean<{ _id: mongoose.Types.ObjectId; name: { bn: string } }[]>(),
    ]); /* A discount never reached the drawer, so today's collection counts cash: the fee a receipt settled
     minus what the centre let go on it. Both numbers travel, so the panel can show the discount rather
     than leave the operator working out why a receipt and the drawer disagree. */
  const entries = batches.map((b) => {
    const rows = b.paymentIds
      .map((id) => payments.find((p) => String(p._id) === String(id)))
      .filter(Boolean) as { amount: number; discount?: number }[];
    return {
      id: String(b._id),
      student: String(b.student),
      receipt: b.receiptNo,
      name:
        students.find((s) => String(s._id) === String(b.student))?.name.bn ||
        "—",
      amount: rows.reduce(
        (sum, row) => sum + (row.amount - (row.discount || 0)),
        0,
      ),
      discount: rows.reduce((sum, row) => sum + (row.discount || 0), 0),
    };
  });
  const examOnly = await examOnlyPayments(today, today),
    examOnlyTotal = examOnly.reduce((sum, row) => sum + row.amount, 0);
  const total = entries.reduce((a, b) => a + b.amount, 0) + examOnlyTotal;
  if (!Number.isSafeInteger(total)) throw Error("UNSAFE_SUM");
  const settings = await CenterSettings.findOne({ key: "main" })
    .select("dueDay siblingDiscountPercent")
    .lean<{ dueDay: number; siblingDiscountPercent?: number }>();
  return {
    today,
    entries,
    total,
    count: entries.length + examOnly.length,
    examOnly: { count: examOnly.length, total: examOnlyTotal },
    dueDay: settings?.dueDay ?? 10,
    siblingPercent: settings?.siblingDiscountPercent ?? 0,
  };
}
/** #10 · The sibling discount percent the collect screen suggests. The owner's call: admins only, logged. */
export async function setSiblingDiscountPercent(raw: string) {
  const actor = await requireAdmin();
  const value = validSiblingPercent(raw);
  if (value === null) return { ok: false, errorKey: "siblingRange" };
  await connectDB();
  const before = await CenterSettings.findOne({ key: "main" }).select("siblingDiscountPercent").lean<{ siblingDiscountPercent?: number }>();
  await CenterSettings.updateOne({ key: "main" }, { $set: { siblingDiscountPercent: value }, $setOnInsert: { key: "main" } }, { upsert: true, runValidators: true });
  await CenterActivityLog.create({ actor: actor.id, action: "center.sibling-discount", before: { siblingDiscountPercent: before?.siblingDiscountPercent ?? 0 }, after: { siblingDiscountPercent: value } });
  return { ok: true };
}
export async function setCenterDueDay(raw: string) {
  const actor = await requireFeaturePermission('payments'),
    digits = raw
      .trim()
      .replace(/[\u09e6-\u09ef]/g, (c) => String(c.charCodeAt(0) - 0x09e6));
  if (!/^\d+$/.test(digits) || Number(digits) < 1 || Number(digits) > 31)
    return { ok: false, errorKey: "dayRange" };
  const value = Number(digits),
    session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await acquireCenterLocks(["center:settings:due-day"], session);
      const before = await CenterSettings.findOne({ key: "main" })
        .session(session)
        .lean<{ dueDay: number }>();
      await CenterSettings.updateOne(
        { key: "main" },
        { $set: { dueDay: value }, $setOnInsert: { key: "main" } },
        { upsert: true, session, runValidators: true },
      );
      await CenterActivityLog.create(
        [
          {
            actor: actor.id,
            action: "center.due-day",
            before: { dueDay: before?.dueDay ?? 10 },
            after: { dueDay: value },
          },
        ],
        { session },
      );
    });
    return { ok: true };
  } catch {
    return { ok: false, errorKey: "settingFailed" };
  } finally {
    await session.endSession();
  }
}
