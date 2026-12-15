import {assignedBatchFilter} from '@/lib/academic/batch-teachers';
import "server-only";
/**
 * UX-E · Latest notices for a teacher or student home: centre-wide published `Editorial` notices
 * (visible to everyone, including centre-class students who have no legacy `Batch`) merged with
 * published `PortalNotice`s for the legacy batches they belong to.
 */
import { Batch, Student } from "@/models/Academic";
import { Editorial } from "@/models/Editorial";
import { PortalNotice } from "@/models/PortalNotice";

export type PortalNoticePeek = {
  id: string;
  title: string;
  excerpt: string;
  date: string;
  href: string;
  batchName: string;
  centreWide: boolean;
};

const excerptOf = (text: string, max = 140): string => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};

export async function latestPortalNotices(
  user: { id: string; role: string },
  locale: string,
  limit = 3,
): Promise<PortalNoticePeek[]> {
  const lang = locale === "en" ? "en" : "bn";
  const local = (v?: { bn?: string; en?: string }) =>
    (lang === "en" ? v?.en || v?.bn : v?.bn || v?.en) || "";

  let batchIds: unknown[] = [];
  try {
    if (user.role === "teacher") {
      batchIds = (
        await Batch.find({ ...assignedBatchFilter(user.id), active: true })
          .select("_id")
          .limit(200)
          .lean<{ _id: unknown }[]>()
      ).map((b) => b._id);
    } else if (user.role === "student" || user.role === "parent") {
      const profiles = await Student.find(
        user.role === "student" ? { user: user.id } : { parent: user.id },
      )
        .select("batches")
        .limit(user.role === "student" ? 1 : 50)
        .lean<{ batches: unknown[] }[]>();
      batchIds = [...new Map(profiles.flatMap((p) => p.batches || []).map((b) => [String(b), b])).values()];
    }
  } catch {
    batchIds = [];
  }

  const [publicDocs, privateDocs] = await Promise.all([
    Editorial.find({ kind: "notice", published: true })
      .select("slug title summary body createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean<{
        _id: unknown;
        slug: string;
        title: { bn?: string; en?: string };
        summary?: { bn?: string; en?: string };
        body?: { bn?: string; en?: string };
        createdAt: Date;
      }[]>()
      .catch(() => []),
    batchIds.length
      ? PortalNotice.find({ batch: { $in: batchIds }, published: true })
          .select("title body batch createdAt")
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit)
          .lean<{
            _id: unknown;
            title: { bn?: string; en?: string };
            body: { bn?: string; en?: string };
            batch: unknown;
            createdAt: Date;
          }[]>()
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const batches = privateDocs.length
    ? await Batch.find({ _id: { $in: privateDocs.map((d) => d.batch) } })
        .select("titleBn titleEn")
        .lean<{ _id: unknown; titleBn?: string; titleEn?: string }[]>()
        .catch(() => [])
    : [];
  const batchNames = new Map(
    batches.map((b) => [
      String(b._id),
      (lang === "en" ? b.titleEn || b.titleBn : b.titleBn || b.titleEn) || "",
    ]),
  );

  const publicItems: PortalNoticePeek[] = publicDocs.map((d) => ({
    id: `pub-${String(d._id)}`,
    title: local(d.title),
    excerpt: excerptOf(local(d.summary) || local(d.body)),
    date: d.createdAt?.toISOString?.() || "",
    href: d.slug ? `/notices/${d.slug}` : "/notices",
    batchName: "",
    centreWide: true,
  }));
  const privateItems: PortalNoticePeek[] = privateDocs.map((d) => ({
    id: `priv-${String(d._id)}`,
    title: local(d.title),
    excerpt: excerptOf(local(d.body)),
    date: d.createdAt?.toISOString?.() || "",
    href: user.role === "teacher" ? "/teacher/notices" : "/dashboard/notices",
    batchName: batchNames.get(String(d.batch)) || "",
    centreWide: false,
  }));

  return [...privateItems, ...publicItems]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}
