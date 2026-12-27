import "server-only";
import mongoose from "mongoose";
import { TeacherContent, type ITeacherContent } from "@/models/PublicContent";
import { User } from "@/models/User";
import {
  accountHolder,
  duplicateKeyField,
  type AccountHolder,
} from "./portal-account";

export type PortalAccountCreateInput = {
  name: string;
  email: string;
  passwordHash: string;
  role: "teacher" | "parent";
  /** Normalised, or empty. */
  phone: string;
  /** The website profile of this teacher: one that exists, or a new one made in the same write. */
  profile?: { id: string } | { create: Omit<ITeacherContent, "user"> };
};

export type PortalAccountCreateResult =
  | { status: "ok"; userId: string; profileId: string }
  | { status: "conflict"; holder?: AccountHolder }
  | { status: "error"; message?: "errPhoneTaken" | "errIndexBuild" };

/**
 * Build a teacher or parent login, and join it to the teacher's website profile when there is one.
 *
 * A duplicate email is looked up *after* the write fails, with `recycleAny` on purpose: the
 * Recycle Bin hides a binned account from every list, so the form is the only place that can say
 * "restore that one" instead of sending the operator hunting for a row that is not on screen.
 */
export async function createPortalAccountRecord(
  input: PortalAccountCreateInput,
): Promise<PortalAccountCreateResult> {
  try {
    await User.init();
  } catch {
    console.error(
      "Portal account creation is unavailable: the users indexes could not be built. Check the collection for duplicate email, phone, sign-in id or student links.",
    );
    return { status: "error", message: "errIndexBuild" };
  }
  if (input.profile) await TeacherContent.init();
  const session = await mongoose.startSession();
  try {
    let userId = "",
      profileId = "";
    await session.withTransaction(async () => {
      const [user] = await User.create(
        [
          {
            name: input.name,
            ...(input.email ? { email: input.email } : {}),
            ...(input.phone ? { phone: input.phone } : {}),
            passwordHash: input.passwordHash,
            role: input.role,
            active: true,
            mustChangePassword: true,
          },
        ],
        { session },
      );
      userId = String(user._id);
      if (input.profile && "create" in input.profile) {
        const [made] = await TeacherContent.create([{ ...input.profile.create, user: user._id }], { session });
        profileId = String(made._id);
      } else if (input.profile) {
        const linked = await TeacherContent.updateOne({ _id: input.profile.id }, { $set: { user: user._id } }, { session });
        if (!linked.matchedCount) throw new Error("Teacher profile is gone");
        profileId = input.profile.id;
      }
    });
    return { status: "ok", userId, profileId };
  } catch (error) {
    const field = duplicateKeyField(error);
    if (field === "email") {
      /* `recycleAny` deliberately reaches a binned account: the operator has to be told to restore
         it instead of being sent to a list where the Recycle Bin has made it invisible. */
      const holder = await User.findOne({
        email: input.email.trim().toLowerCase(),
      })
        .select("name role email deletedAt")
        .setOptions({ recycleAny: true } as never)
        .lean<{
          name?: string;
          role?: string;
          email?: string;
          deletedAt?: Date | null;
        } | null>()
        .catch(() => null);
      const summary = accountHolder(holder);
      return summary ? { status: "conflict", holder: summary } : { status: "conflict" };
    }
    if (field === "phone") return { status: "error", message: "errPhoneTaken" };
    if (field) {
      console.error(`Portal account creation collided on the ${field} index.`);
      return { status: "error" };
    }
    console.error(
      "Portal account creation failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { status: "error" };
  } finally {
    await session.endSession();
  }
}
