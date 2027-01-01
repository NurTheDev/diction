import { BatchToggle } from "@/components/admin/classes/batch-management";
import { NameMark } from "@/components/admin/name-mark";
import { Pagination } from "@/components/admin/pagination";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
import { Link, redirect } from "@/i18n/navigation";
import { batchTeacherIds } from "@/lib/academic/batch-teachers";
import { requireArchiverPage } from "@/lib/admin/guard";
import { pageNumber } from "@/lib/admin/helpers";
import { Batch } from "@/models/Academic";
import { User } from "@/models/User";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

/**
 * Old batches only: a class with its shifts does this job now, so nothing new is made here. The page
 * opens from Classes while old batches exist, to edit or close them. An old bookmarked batch-exam tab
 * returns to this page.
 */
export default async function Batches({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string; view?: string }>;
}) {
  const viewer = await requireArchiverPage();
  const canEdit = viewer.role === "admin" || viewer.role === "superadmin";
  const [{ locale }, query, t] = await Promise.all([
    params,
    searchParams,
    getTranslations("batchAdmin"),
  ]);
  const page = pageNumber(query.page);
  if (query.view === "portal-exams") redirect({href:"/admin/batches",locale});

  const [count, batches] = await Promise.all([
    Batch.countDocuments(),
    Batch.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * 20)
      .limit(20)
      .lean(),
  ]);
  const users = await User.find({ _id: { $in: batches.flatMap(batchTeacherIds) } })
    .select("name")
    .lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));

  return (
    <>
      <AdminSectionTabs
        section="classes"
        role={viewer.role}
        pathname="/admin/batches"
      />
      <div className="admin-heading">
        <div>
          <span className="section-tag">✦ &nbsp; {t("section")}</span>
          <h1>{t("title")}</h1>
          <p>{t("description")}</p>
        </div>
        <Link href="/admin/classes" className="admin-mini-button">{t("toClasses")}</Link>
      </div>

      <div className="notice-box">
        {canEdit ? t("archiveHelp") : t("readOnlyHelp")}
      </div>
      <section className="admin-panel">
        <div className="admin-panel-head">
          <h2>{t("title")}</h2>
        </div>
        {batches.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table admin-responsive-table">
              <thead>
                <tr>
                  <th>{t("batch")}</th>
                  <th>{t("grade")}</th>
                  <th>{t("teacher")}</th>
                  <th>{t("subjectAssignments")}</th>
                  <th>{t("status")}</th>
                  {canEdit && <th>{t("actions")}</th>}
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={String(b._id)} data-archived={b.active ? undefined : ""}>
                    <td data-label={t("batch")}>
                      <span className="row-name"><NameMark name={(locale === "bn" ? b.titleBn : b.titleEn) || ""} />
                      {canEdit ? (
                        <Link href={`/admin/batches/${b._id}`}>
                          {locale === "bn" ? b.titleBn : b.titleEn}
                        </Link>
                      ) : locale === "bn" ? (
                        b.titleBn
                      ) : (
                        b.titleEn
                      )}
                      </span>
                      {canEdit && b.active && !b.classGroup && <Link className="text-link batch-unlinked" data-batch-unlinked href={`/admin/batches/${b._id}#batch-class`}>{t("linkClass")}</Link>}
                    </td>
                    <td data-label={t("grade")}><span className="grade-chip">{b.grade}</span></td>
                    <td data-label={t("teacher")}>
                      {batchTeacherIds(b).map(id=>names.get(String(id)) || "—").join(", ") || "—"}
                    </td>
                    <td data-label={t("subjectAssignments")}>{b.subjectAssignments?.length ? b.subjectAssignments.map(subject=>locale==='bn'?subject.subjectBn:subject.subjectEn).join(', ') : '—'}</td>
                    <td data-label={t("status")}>
                      <span
                        className={`admin-badge ${b.active ? "enabled" : "disabled"}`}
                      >
                        {t(b.active ? "active" : "archived")}
                      </span>
                    </td>
                    {canEdit && (
                      <td data-label={t("actions")}>
                        <BatchToggle id={String(b._id)} active={b.active} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="admin-empty">{t("empty")}</p>
        )}
        <Pagination
          path="/admin/batches"
          page={page}
          totalPages={Math.ceil(count / 20)}
        />
      </section>
    </>
  );
}
