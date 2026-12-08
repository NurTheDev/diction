import {
  BatchForm,
  ExamForm,
  PublicationForm,
} from "@/components/admin/academic-forms";
import { BatchToggle } from "@/components/admin/batch-management";
import { Pagination } from "@/components/admin/pagination";
import { RowControls } from "@/components/admin/row-controls";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
import { Link } from "@/i18n/navigation";
import {
  activeBatchOptions,
  teacherAccountOptions,
} from "@/lib/academic/setup-options";
import { requireArchiverPage } from "@/lib/admin/guard";
import { pageNumber } from "@/lib/admin/helpers";
import { Batch, Exam } from "@/models/Academic";
import { User } from "@/models/User";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

/**
 * UX-G · Portal batches, their creation form, and the portal exams that hang off those batches —
 * all under Students & academics, replacing the old "create it over in Academics" detour.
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
  const portalExams = query.view === "portal-exams";

  const [count, batches, teacherOptions, batchOptions] = await Promise.all([
    Batch.countDocuments(),
    Batch.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * 20)
      .limit(20)
      .lean(),
    canEdit && showNew ? teacherAccountOptions() : Promise.resolve([]),
    canEdit ? activeBatchOptions(locale, ta("class")) : Promise.resolve([]),
  ]);
  const users = await User.find({ _id: { $in: batches.map((b) => b.teacher) } })
    .select("name")
    .lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));

  const exams = portalExams
    ? await Exam.find()
        .select("titleBn titleEn batch maxMarks published")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
    : [];
  const batchNames = new Map(batchOptions.map((b) => [b.id, b.name]));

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
          <h1>{portalExams ? ta("exams") : t("title")}</h1>
          <p>{portalExams ? t("portalExamsDesc") : t("description")}</p>
        </div>
        {canEdit &&
          !portalExams &&
          (showNew ? (
            <Link href="/admin/batches" className="admin-mini-button">
              {t("back")}
            </Link>
          ) : (
            <Link href="/admin/batches?new=1" className="button button-navy">
              + {t("createLink")}
            </Link>
          ))}
      </div>

      {canEdit && (
        <nav className="sec-subnav" aria-label={t("section")}>
          <Link
            href="/admin/batches"
            className={`sec-subtab${!portalExams ? " is-active" : ""}`}
            aria-current={!portalExams ? "page" : undefined}
          >
            {t("title")}
          </Link>
          <Link
            href="/admin/batches?view=portal-exams"
            className={`sec-subtab${portalExams ? " is-active" : ""}`}
            aria-current={portalExams ? "page" : undefined}
          >
            {t("portalExamsTab")}
          </Link>
        </nav>
      )}

      {portalExams ? (
        <>
          <section className="admin-panel">
            <div className="admin-panel-head">
              <h2>{ta("createExam")}</h2>
            </div>
            <div className="admin-panel-body">
              <ExamForm batches={batchOptions} />
            </div>
          </section>
          <section className="academics-card academics-exams">
            <div className="academics-card-head">
              <h2>{ta("exams")}</h2>
            </div>
            {exams.length ? (
              <div className="academics-table-wrap">
                <table className="academics-table">
                  <thead>
                    <tr>
                      <th>{ta("exam")}</th>
                      <th>{ta("batch")}</th>
                      <th className="num">{ta("maxMarks")}</th>
                      <th>{ta("status")}</th>
                      <th aria-hidden="true"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {exams.map((e) => {
                      const id = String(e._id);
                      return (
                        <tr key={id}>
                          <td className="title">
                            {locale === "bn" ? e.titleBn : e.titleEn}
                          </td>
                          <td>{batchNames.get(String(e.batch)) || "—"}</td>
                          <td className="num">{e.maxMarks}</td>
                          <td>
                            <span
                              className={`academics-badge ${e.published ? "is-published" : "is-draft"}`}
                            >
                              {ta(e.published ? "published" : "draft")}
                            </span>
                          </td>
                          <td>
                            <div className="academics-actions">
                              <PublicationForm
                                id={id}
                                published={e.published}
                              />
                              <RowControls
                                kind="exam"
                                id={id}
                                name={e.titleBn || e.titleEn}
                                canDelete={canEdit}
                                canArchive={canEdit}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="academics-empty">
                <p>{ta("noExams")}</p>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          {showNew && (
            <section className="admin-panel" data-create-panel="batch">
              <div className="admin-panel-head">
                <h2>{ta("createBatch")}</h2>
              </div>
              <div className="admin-panel-body">
                <BatchForm teachers={teacherOptions} />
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
                      <th>{t("status")}</th>
                      {canEdit && <th>{t("actions")}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => (
                      <tr key={String(b._id)}>
                        <td data-label={t("batch")}>
                          {canEdit ? (
                            <Link href={`/admin/batches/${b._id}`}>
                              {locale === "bn" ? b.titleBn : b.titleEn}
                            </Link>
                          ) : locale === "bn" ? (
                            b.titleBn
                          ) : (
                            b.titleEn
                          )}
                        </td>
                        <td data-label={t("grade")}>{b.grade}</td>
                        <td data-label={t("teacher")}>
                          {names.get(String(b.teacher)) || "—"}
                        </td>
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
      )}
    </>
  );
}
