import "server-only";
/**
 * UX-E · Latest notices for a teacher or student home: centre-wide published `Editorial` notices
 * (visible to everyone) merged with the published `PortalNotice`s sent to their own class or shift.
 */
import { Editorial } from "@/models/Editorial";
import { PortalNotice } from "@/models/PortalNotice";
import { postAudienceNames, readablePosts } from "./class-posts";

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

  const mine = await readablePosts(user).catch(() => null);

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
    mine
      ? PortalNotice.find({ $and: [{ published: true }, mine] })
          .select("title body batch classGroup shift createdAt")
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit)
          .lean()
          .catch(() => [])
      : Promise.resolve([]),
  ]);
  const audience = await postAudienceNames(privateDocs, lang).catch(() => () => "");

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
    href: user.role === "teacher" ? "/teacher/notices" : user.role === "parent" ? "/parent/notices" : "/dashboard/notices",
    batchName: audience(d),
    centreWide: false,
  }));

  return [...privateItems, ...publicItems]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}
