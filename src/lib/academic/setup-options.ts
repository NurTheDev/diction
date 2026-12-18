import "server-only";
import { Batch } from "@/models/Academic";
import { User } from "@/models/User";

export interface SetupOption {
  id: string;
  name: string;
}
export interface SetupBatchOption extends SetupOption {
  grade: string;
}

const withEmail = (u: {
  _id: unknown;
  name?: string;
  email?: string;
}): SetupOption => ({
  id: String(u._id),
  name: `${u.name} (${u.email || "—"})`,
});

/** Active teacher portal logins for BatchForm — public faculty profiles are a separate collection. */
export async function teacherAccountOptions(): Promise<SetupOption[]> {
  const teachers = await User.find({ role: "teacher", active: true })
    .select("name email")
    .sort({ name: 1 })
    .limit(1000)
    .lean();
  return teachers.map(withEmail);
}

/** Active portal batches, labelled in the reader's language for account/batch/exam forms. */
export async function activeBatchOptions(
  locale: string,
  classWord: string,
): Promise<SetupBatchOption[]> {
  const batches = await Batch.find({ active: true })
    .select("titleBn titleEn grade")
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean();
  return batches.map((b) => ({
    id: String(b._id),
    name: `${locale === "bn" ? b.titleBn : b.titleEn} · ${classWord} ${b.grade}`,
    grade: b.grade,
  }));
}

/** Active student and parent logins for EnrollmentForm. */
export async function enrollmentAccountOptions(): Promise<{
  students: SetupOption[];
  parents: SetupOption[];
}> {
  const users = await User.find({
    role: { $in: ["student", "parent"] },
    active: true,
  })
    .select("name email role")
    .sort({ name: 1 })
    .limit(1000)
    .lean();
  const students: SetupOption[] = [];
  const parents: SetupOption[] = [];
  for (const u of users) {
    if (u.role === "student") students.push(withEmail(u));
    else if (u.role === "parent") parents.push(withEmail(u));
  }
  return { students, parents };
}
