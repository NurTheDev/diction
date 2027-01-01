import { canChangeArchivedKind } from '@/lib/admin/individual-permissions';
import {WorkflowGuide} from "@/components/admin/workflow-guide";
import { getTranslations } from "next-intl/server";
import { getFeaturePermission, requireFeaturePage } from "@/lib/admin/guard";
import { RowControls } from "@/components/admin/row-controls";
import { ModelTest } from "@/models/ModelTest";
import { TestBuilder, TestPublish } from "@/components/admin/exams/model-test-builder";
import { pageNumber } from "@/lib/admin/helpers";
import { Pagination } from "@/components/admin/pagination";
import { AdminSectionTabs } from "@/components/admin/section-tabs";

export default async function AdminModelTests({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const viewer = await requireFeaturePage("modelTests"),
    canWrite = !!await getFeaturePermission('modelTests','write'),
    canDelete = viewer.role === "admin" || viewer.role === "superadmin",
    canArchive = ["superadmin", "admin", "staff"].includes(viewer.role) && canChangeArchivedKind(viewer.role,viewer.featurePermissions,"modelTest");
  const { locale } = await params;
  const page = pageNumber((await searchParams).page);
  const t = await getTranslations("modelTest");
  const a = await getTranslations("admin");
  const digits = (n: number) =>
    new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en", {
      useGrouping: false,
    }).format(n);
  const [total, tests] = await Promise.all([
    ModelTest.countDocuments(),
    ModelTest.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * 20)
      .limit(20)
      .lean(),
  ]);

  return (
    <>
      <AdminSectionTabs
        section="exams"
        role={viewer.role}
        pathname="/admin/model-tests"
      />
      <WorkflowGuide kind="model" />
      <div className="admin-heading">
        <div>
          <span className="section-tag">✦ &nbsp; {a("workspace")}</span>
          <h1>{t("adminTitle")}</h1>
          <p>{t("adminDesc")}</p>
        </div>
      </div>
      <div className="notice-box">{t("adminNote")}</div>

      {canWrite && <section className="admin-panel">
        <div className="admin-panel-head">
          <h2>{t("create")}</h2>
        </div>
        <div className="admin-panel-body">
          <TestBuilder />
        </div>
      </section>}

      <section className="admin-panel">
        <div className="admin-panel-head">
          <h2>{t("title")}</h2>
        </div>
        {tests.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table admin-responsive-table">
              <thead>
                <tr>
                  <th>{t("title")}</th>
                  <th>{t("class")}</th>
                  <th>{t("questionColumn")}</th>
                  <th>{t("minutes")}</th>
                  <th>{a("status")}</th>
                  <th>{a("action")}</th>
                </tr>
              </thead>
              <tbody>
                {tests.map((test) => (
                  <tr key={String(test._id)}>
                    <td data-label={t("title")}>{locale === "bn" ? test.titleBn : test.titleEn}</td>
                    <td data-label={t("class")}>{digits(Number(test.grade))}</td>
                    <td data-label={t("questionColumn")}>{digits(test.questions?.length ?? 0)}</td>
                    <td data-label={t("minutes")}>{digits(test.minutes)}</td>
                    <td data-label={a("status")}>
                      <span
                        className={`admin-badge ${test.published ? "enabled" : "pending"}`}>
                        {t(test.published ? "published" : "draft")}
                      </span>
                    </td>
                    <td data-label={a("action")}>
                      <div className="admin-bin-actions">
                        {canWrite && <TestPublish
                          id={String(test._id)}
                          published={test.published}
                        />}
                        <RowControls
                          kind="modelTest"
                          id={String(test._id)}
                          name={test.titleBn || test.titleEn}
                          canDelete={canDelete}
                          canArchive={canArchive}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty">{t("noAdminTests")}</div>
        )}
        <Pagination
          path="/admin/model-tests"
          page={page}
          totalPages={Math.ceil(total / 20)}
        />
      </section>
    </>
  );
}
