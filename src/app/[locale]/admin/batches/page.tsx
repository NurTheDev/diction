import { BatchForm } from "@/components/admin/academic-forms";
import { BatchToggle } from "@/components/admin/batch-management";
import { NameMark } from "@/components/admin/name-mark";
import { Pagination } from "@/components/admin/pagination";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
import { Link, redirect } from "@/i18n/navigation";
import { batchTeacherIds } from "@/lib/academic/batch-teachers";
import { teacherAccountOptions } from "@/lib/academic/setup-options";
import { requireArchiverPage } from "@/lib/admin/guard";
import { pageNumber } from "@/lib/admin/helpers";
import { Batch } from "@/models/Academic";
import { CenterClassGroup } from "@/models/CenterRecords";
import { trialGroupGrade } from "@/lib/leads/trial-program-rules";
import { User } from "@/models/User";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

/**
 * Batch management only. The retired batch-exam feature is separate from centre exams and
 * monthly exam routines, so an old bookmarked exam tab returns to this page.
 */
export default async function Batches({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string; new?: string; view?: string }>;
}) {
  const viewer = await requireArchiverPage();
  const canEdit = viewer.role === "admin" || viewer.role === "superadmin";
  const [{ locale }, query, t, ta] = await Promise.all([
    params,
    searchParams,
    getTranslations("batchAdmin"),
    getTranslations("academic"),
  ]);
  const page = pageNumber(query.page);
  const showNew = canEdit && query.new === "1";
  if (query.view === "portal-exams") redirect({href:"/admin/batches",locale});

  const [count, batches, teacherOptions, classGroups] = await Promise.all([
    Batch.countDocuments(),
    Batch.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * 20)
      .limit(20)
      .lean(),
    canEdit && showNew ? teacherAccountOptions() : Promise.resolve([]),
    canEdit && showNew ? CenterClassGroup.find({active:true}).select('name academicYear').limit(500).lean() : Promise.resolve([]),
  ]);
  const users = await User.find({ _id: { $in: batches.flatMap(batchTeacherIds) } })
    .select("name")
    .lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));

  return (
    <>
      <AdminSectionTabs
        section="academics"
        role={viewer.role}
        pathname="/admin/batches"
      />
      <div className="admin-heading">
        <div>
          <span className="section-tag">✦ &nbsp; {t("section")}</span>
          <h1>{t("title")}</h1>
          <p>{t("description")}</p>
        </div>
        {canEdit && (showNew ? (
          <Link href="/admin/batches" className="admin-mini-button">{t("back")}</Link>
        ) : (
          <Link href="/admin/batches?new=1" className="button button-navy">+ {t("createLink")}</Link>
        ))}
      </div>

      {showNew && (
        <section className="admin-panel" data-create-panel="batch">
          <div className="admin-panel-head">
            <h2>{ta("createBatch")}</h2>
          </div>
          <div className="admin-panel-body">
            <BatchForm teachers={teacherOptions} classes={classGroups.map(g=>({id:String(g._id),name:(locale==='en'?g.name.en:g.name.bn)||g.name.bn,grade:trialGroupGrade(g.name)||0,year:g.academicYear}))} />
          </div>
        </section>
      )}
      {!showNew && (
        <div className="notice-box">
          {canEdit ? t("archiveHelp") : t("readOnlyHelp")}
        </div>
      )}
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
