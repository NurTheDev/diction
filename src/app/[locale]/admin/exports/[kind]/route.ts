import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { getAdmin, getArchiver } from "@/lib/admin/guard";
import { audit } from "@/lib/admin/helpers";
import { dhakaDay } from "@/lib/admin/today";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  exportKinds,
  exportStream,
  type ClassNames,
  type ExportDoc,
  type ExportKind,
} from "@/lib/admin/data-export";
import { Lead } from "@/models/Lead";
import { CenterClassGroup, CenterStudent } from "@/models/CenterRecords";
import { TeacherCandidate } from "@/models/TeacherCandidate";
import { TeacherContent } from "@/models/PublicContent";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Stream every live record without a 5,000-row cap. No user-supplied field or filter is sent to Mongo. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string }> },
) {
  const { kind: rawKind } = await params;
  if (!exportKinds.includes(rawKind as ExportKind))
    return new NextResponse("Not found", { status: 404 });
  const kind = rawKind as ExportKind;
  // The existing visitor report already permits staff who can see telephone numbers.
  // Bulk student and teacher data remains admin-only, even if a role can read a scoped list.
  const user = kind === "visitors" ? await getArchiver() : await getAdmin();
  if (!user)
    return new NextResponse("Forbidden", {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  if (!(await checkRateLimit(`data-export:${user.id}`, 10)))
    return new NextResponse("Too many downloads", { status: 429 });
  const url = new URL(request.url);
  const classId = url.searchParams.get("class");
  if (
    [...url.searchParams.keys()].some((key) => key !== "class") ||
    (classId !== null &&
      (kind !== "students" || !mongoose.isValidObjectId(classId)))
  )
    return new NextResponse("Invalid export query", {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  let classNames: ClassNames = new Map();
  let filter: Record<string, unknown> = {};
  try {
    if (kind === "students") {
      const groups = await CenterClassGroup.find()
        .select("_id name academicYear")
        .lean<
          {
            _id: unknown;
            name: { bn: string; en: string };
            academicYear: number;
          }[]
        >();
      classNames = new Map(
        groups.map((g) => [
          String(g._id),
          { bn: g.name.bn, en: g.name.en, year: g.academicYear },
        ]),
      );
      if (classId) {
        // A stale or recycled class must not silently download *all* students.
        if (!classNames.has(classId))
          return new NextResponse("Class not found", { status: 404 });
        filter = { classGroup: new mongoose.Types.ObjectId(classId) };
      }
    }
    const model = (kind === "visitors"
      ? Lead
      : kind === "students"
        ? CenterStudent
        : kind === "classes"
          ? CenterClassGroup
          : kind === "candidates"
            ? TeacherCandidate
            : kind === "faculty"
              ? TeacherContent
              : User) as unknown as mongoose.Model<ExportDoc>;
    if (kind === "teacherAccounts") filter = { role: "teacher" };
    // Force a database read before sending headers. An unavailable database is an error, not an empty CSV.
    const count = await model.countDocuments(filter);
    const filename = `diction-${kind}${classId ? "-class-" + classId.slice(-8) : ""}-${dhakaDay()}.csv`;
    const query = model.find(filter);
    if (kind === "teacherAccounts")
      query.select("_id name email phone active createdAt updatedAt");
    const cursor = query.sort({ _id: 1 }).lean().cursor();
    await audit(
      user.id,
      "data.export",
      `${kind}${classId ? ":class:" + classId : ""}:rows:${count}`,
    );
    const stream = exportStream(
      kind,
      cursor[Symbol.asyncIterator]() as AsyncIterator<ExportDoc>,
      classNames,
      () => cursor.close(),
    );
    return new Response(stream, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch {
    return new NextResponse("Export unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
