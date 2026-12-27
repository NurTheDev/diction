import "server-only";
import { User } from "@/models/User";

export interface SetupOption {
  id: string;
  name: string;
}

const withEmail = (u: {
  _id: unknown;
  name?: string;
  email?: string;
}): SetupOption => ({
  id: String(u._id),
  name: `${u.name} (${u.email || "—"})`,
});

/** Active teacher portal logins for the batch editor — public faculty profiles are a separate collection. */
export async function teacherAccountOptions(): Promise<SetupOption[]> {
  const teachers = await User.find({ role: "teacher", active: true })
    .select("name email")
    .sort({ name: 1 })
    .limit(1000)
    .lean();
  return teachers.map(withEmail);
}
