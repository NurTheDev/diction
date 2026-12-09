import "server-only";
import mongoose from "mongoose";
import { User } from "@/models/User";
import { Batch, Student } from "@/models/Academic";
import {
  accountHolder,
  duplicateKeyField,
  type AccountHolder,
} from "./portal-account";

export type PortalAccountCreateInput = {
  name: string;
  email: string;
  passwordHash: string;
  role: "student" | "teacher" | "parent";
  grade: string;
  batch: string;
  school: string;
};

export type PortalAccountCreateResult =
  | { status: "ok"; userId: string; studentId: string }
  | { status: "conflict"; holder?: AccountHolder }
  | { status: "error"; message?: "errBatch" | "errIndexBuild" };

/**
 * Build a teacher, student or parent login and, when a class+batch was chosen, its study profile.
 *
 * Indexes are built only for the collections this write touches. `Student.init()` on the teacher
 * path used to turn a duplicate value in the (unrelated) students collection into "this email is
 * taken" for an email nobody held; a teacher login must not depend on the student collection at all.
 *
 * A duplicate email is looked up *after* the transaction aborts, with `recycleAny` on purpose: the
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
  const enroll =
    input.role === "student" && input.batch
      ? { grade: input.grade, batch: input.batch, school: input.school }
      : null;
  if (enroll) {
    try {
      await Student.init();
    } catch {
      console.error(
        "Portal account creation is unavailable: the students indexes could not be built. Check the collection for duplicate student profile links.",
      );
      return { status: "error", message: "errIndexBuild" };
    }
  }

  let userId = "";
  let studentId = "";
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (enroll) {
        const batch = await Batch.updateOne(
          { _id: enroll.batch, grade: enroll.grade, active: true },
          { $inc: { revision: 1 } },
          { session },
        );
        if (!batch.matchedCount) throw new Error("INVALID_BATCH");
      }
      const [user] = await User.create(
        [
          {
            name: input.name,
            email: input.email,
            passwordHash: input.passwordHash,
            role: input.role,
            active: true,
          },
        ],
        { session },
      );
      userId = String(user._id);
      if (enroll) {
        const [student] = await Student.create(
          [
            {
              user: user._id,
              grade: enroll.grade,
              school: enroll.school,
              batches: [enroll.batch],
            },
          ],
          { session },
        );
        studentId = String(student._id);
      }
    });
    return { status: "ok", userId, studentId };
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
    if (field) {
      console.error(`Portal account creation collided on the ${field} index.`);
      return { status: "error" };
    }
    if (error instanceof Error && error.message === "INVALID_BATCH")
      return { status: "error", message: "errBatch" };
    console.error(
      "Portal account creation failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { status: "error" };
  } finally {
    await session.endSession();
  }
}
