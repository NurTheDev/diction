import { CSV_BOM, csvCell } from "@/lib/leads/funnel-csv";

/** Stable, machine-readable column names. A nested history stays intact as JSON in one CSV cell. */
export const exportColumns = {
  visitors: [
    "Visitor ID",
    "Visit date",
    "Student name",
    "Guardian name",
    "Phone numbers",
    "Original phone entries",
    "Class label",
    "Class number",
    "New session",
    "Exam",
    "Exam year",
    "School",
    "Group",
    "Shift",
    "Medium",
    "Source",
    "Interested in",
    "Status",
    "Do not contact",
    "Next follow-up",
    "Assigned user ID",
    "Notes (JSON)",
    "Import flags (JSON)",
    "Family key",
    "Admission ID",
    "Trial booking ID",
    "Student ID",
    "Converted at",
    "Import source",
    "Import batch",
    "Created by user ID",
    "Created at",
    "Updated at",
  ],
  students: [
    "Student ID",
    "Name (Bangla)",
    "Name (English)",
    "Class ID",
    "Class (Bangla)",
    "Class (English)",
    "Academic year",
    "Roll",
    "School",
    "Guardian name",
    "Guardian phone",
    "Student phone",
    "Alternative phone",
    "Email",
    "Portal account ID",
    "Address",
    "Photo URL",
    "Admission date",
    "Exam shift",
    "Start month",
    "Fee history (JSON)",
    "Class history (JSON)",
    "Holds (JSON)",
    "Status",
    "SMS opt-out",
    "Notes",
    "Removal (JSON)",
    "Removal history (JSON)",
    "Import source (JSON)",
    "Created at",
    "Updated at",
  ],
  classes: [
    "Class ID",
    "Name (Bangla)",
    "Name (English)",
    "Level",
    "Academic year",
    "Shift",
    "Shifts (JSON)",
    "Room",
    "Monthly fee",
    "Fee free",
    "Active",
    "Order",
    "Teacher account IDs (JSON)",
    "Created at",
    "Updated at",
  ],
  candidates: [
    "Candidate ID",
    "Received date",
    "Name",
    "Phone numbers",
    "Original phone entries",
    "Email",
    "Department",
    "University",
    "Current institute",
    "Subjects as written",
    "Subjects (JSON)",
    "Classes (JSON)",
    "Availability as written",
    "Shifts (JSON)",
    "Expected salary",
    "CV file URL",
    "Photo URL",
    "Source",
    "Rating",
    "Status",
    "Interview at",
    "Notes (JSON)",
    "Tags (JSON)",
    "Hired teacher ID",
    "Import source",
    "Import batch",
    "Created by user ID",
    "Created at",
    "Updated at",
  ],
  faculty: [
    "Profile ID",
    "Slug",
    "Name (Bangla)",
    "Name (English)",
    "Qualification (Bangla)",
    "Qualification (English)",
    "Bio (Bangla)",
    "Bio (English)",
    "Director",
    "Published",
    "Order",
    "Photo URL",
    "Created at",
    "Updated at",
  ],
  teacherAccounts: [
    "Account ID",
    "Name",
    "Email",
    "Phone",
    "Active",
    "Created at",
    "Updated at",
  ],
} as const;
export type ExportKind = keyof typeof exportColumns;
export const exportKinds = Object.keys(exportColumns) as ExportKind[];
export type ExportDoc = Record<string, unknown>;
export type ClassNames = Map<string, { bn: string; en: string; year: number }>;

const object = (value: unknown): ExportDoc =>
  value && typeof value === "object" ? (value as ExportDoc) : {};
const text = (value: unknown): string => (value == null ? "" : String(value));
const date = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : text(value);
const json = (value: unknown): string => JSON.stringify(value ?? []) ?? "[]";
const phones = (value: unknown, key: "normalized" | "original"): string =>
  Array.isArray(value)
    ? value
        .map((entry) => text(object(entry)[key]))
        .filter(Boolean)
        .join("; ")
    : "";
const locale = (value: unknown, lang: "bn" | "en"): string =>
  text(object(value)[lang]);

/** Only operational fields are allowlisted. Authentication secrets and recycle metadata never leave. */
export function exportRecord(
  kind: ExportKind,
  doc: ExportDoc,
  classes: ClassNames = new Map(),
): (string | number | boolean)[] {
  const v = (key: string): string => text(doc[key]);
  const d = (key: string): string => date(doc[key]);
  const j = (key: string): string => json(doc[key]);
  const bool = (key: string): boolean => doc[key] === true;
  switch (kind) {
    case "visitors":
      return [
        v("leadId"),
        v("date"),
        v("studentName"),
        v("guardianName"),
        phones(doc.phones, "normalized"),
        phones(doc.phones, "original"),
        v("classLabel"),
        v("classGroup"),
        bool("newSession"),
        v("exam"),
        v("examYear"),
        v("school"),
        v("group"),
        v("shift"),
        v("medium"),
        v("source"),
        v("interestedIn"),
        v("status"),
        bool("doNotContact"),
        v("nextFollowUp"),
        v("assignedTo"),
        j("notes"),
        j("flags"),
        v("familyKey"),
        v("admission"),
        v("trialBooking"),
        v("student"),
        d("convertedAt"),
        v("importSource"),
        v("importBatch"),
        v("createdBy"),
        d("createdAt"),
        d("updatedAt"),
      ];
    case "students": {
      const group = classes.get(v("classGroup"));
      const start = object(doc.startMonth);
      const removal = object(doc.removal);
      return [
        v("studentId"),
        locale(doc.name, "bn"),
        locale(doc.name, "en"),
        v("classGroup"),
        group?.bn || "",
        group?.en || "",
        group?.year || "",
        v("roll"),
        v("school"),
        v("guardianName"),
        v("guardianPhone"),
        v("studentPhone"),
        v("altPhone"),
        v("email"),
        v("portalAccount"),
        v("address"),
        v("photo"),
        v("admissionDate"),
        v("examShift"),
        start.year && start.month
          ? `${start.year}-${String(start.month).padStart(2, "0")}`
          : "",
        j("feeHistory"),
        j("classHistory"),
        j("holds"),
        v("status"),
        bool("smsOptOut"),
        v("notes"),
        json({
          removedAt: removal.removedAt,
          removedBy: removal.removedBy,
          reason: removal.reason,
          leaveDate: removal.leaveDate,
        }),
        j("removalHistory"),
        json(doc.importSource ?? {}),
        d("createdAt"),
        d("updatedAt"),
      ];
    }
    case "classes":
      return [
        v("_id"),
        locale(doc.name, "bn"),
        locale(doc.name, "en"),
        v("level"),
        v("academicYear"),
        v("shift"),
        j("shifts"),
        v("room"),
        v("monthlyFee"),
        bool("feeFree"),
        bool("active"),
        v("order"),
        j("teachers"),
        d("createdAt"),
        d("updatedAt"),
      ];
    case "candidates":
      return [
        v("candidateId"),
        v("receivedDate"),
        v("name"),
        phones(doc.phones, "normalized"),
        phones(doc.phones, "original"),
        v("email"),
        v("department"),
        v("university"),
        v("currentInstitute"),
        v("subjectsText"),
        j("subjects"),
        j("classLevels"),
        v("availabilityText"),
        j("shifts"),
        v("expectedSalary"),
        v("cvFile"),
        v("photo"),
        v("source"),
        v("rating"),
        v("status"),
        d("interviewAt"),
        j("notes"),
        j("tags"),
        v("hiredAsTeacherId"),
        v("importSource"),
        v("importBatch"),
        v("createdBy"),
        d("createdAt"),
        d("updatedAt"),
      ];
    case "faculty":
      return [
        v("_id"),
        v("slug"),
        locale(doc.name, "bn"),
        locale(doc.name, "en"),
        locale(doc.qualification, "bn"),
        locale(doc.qualification, "en"),
        locale(doc.bio, "bn"),
        locale(doc.bio, "en"),
        bool("director"),
        bool("published"),
        v("order"),
        v("photoUrl"),
        d("createdAt"),
        d("updatedAt"),
      ];
    case "teacherAccounts":
      return [
        v("_id"),
        v("name"),
        v("email"),
        v("phone"),
        bool("active"),
        d("createdAt"),
        d("updatedAt"),
      ];
  }
}
export const exportHeader = (kind: ExportKind): string =>
  CSV_BOM + exportColumns[kind].map(csvCell).join(",") + "\r\n";
export const exportLine = (
  kind: ExportKind,
  doc: ExportDoc,
  classes?: ClassNames,
): string =>
  exportRecord(kind, doc, classes)
    .map((value) => csvCell(typeof value === "boolean" ? String(value) : value))
    .join(",") + "\r\n";

/** One row per pull: the browser can download beyond a page limit without buffering all records. */
export function exportStream(
  kind: ExportKind,
  iterator: AsyncIterator<ExportDoc>,
  classes?: ClassNames,
  onCancel?: () => Promise<unknown>,
) {
  const encoder = new TextEncoder();
  let header = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!header) {
        controller.enqueue(encoder.encode(exportHeader(kind)));
        header = true;
        return;
      }
      try {
        const next = await iterator.next();
        if (next.done) {
          controller.close();
          return;
        }
        controller.enqueue(
          encoder.encode(exportLine(kind, next.value, classes)),
        );
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await onCancel?.();
    },
  });
}
