import { DeleteRow } from "@/components/admin/delete-row";
import { Link } from "@/i18n/navigation";
import { requireArchiverPage } from "@/lib/admin/guard";
import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";

import {
  CopyReference,
  OverviewDetail,
} from "@/components/admin/overview-detail";
import { Pagination } from "@/components/admin/pagination";
import { dashboardDigits } from "@/lib/admin/digits";
import {
  formatClass,
  formatDate,
  formatDigits,
  formatNumber,
} from "@/lib/admin/format";
import { pageNumber, regexEscape } from "@/lib/admin/helpers";
import { Admission } from "@/models/Intake";
import { statuses } from "@/schemas/admin";
import { subjectValues } from "@/schemas/intake";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export default async function Admissions({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const user = await requireArchiverPage();
  const canDelete = user.role === "admin" || user.role === "superadmin";
  const { locale } = await params,
    language = locale === "bn" ? "bn" : "en",
    digits = await dashboardDigits(user.id);
  const query = await searchParams;
  const t = await getTranslations("admin"),
    r = await getTranslations("adminRedesign"),
    v = await getTranslations("adminPages"),
    p = await getTranslations("pages");
  const subjects = p.raw("subjects") as string[];
  const q = (query.q || "").trim().slice(0, 80);
  const status = statuses.includes(query.status as (typeof statuses)[number])
    ? query.status
    : "";
  const page = pageNumber(query.page);
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (q) {
    const re = new RegExp(regexEscape(q), "i");
    filter.$or = [
      { studentName: re },
      { guardianName: re },
      { reference: re },
      { phone: re },
    ];
  }
  const [total, items] = await Promise.all([
    Admission.countDocuments(filter),
    Admission.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * 20)
      .limit(20)
      .lean(),
  ]);
  const f = (key: string, value: unknown): [string, string] => [
    r(`fieldNames.${key}`),
    String(value || ""),
  ];
  return (
    <><AdminSectionTabs section="intake" role={user.role} pathname="/admin/admissions" search={query} />
      <div className="admin-heading">
        <div>
          <h1>{t("admissions")}</h1>
          <p>{t("admissionsDesc")}</p>
        </div>
        <a
          className="button button-white"
          href={`/api/admin/admissions/export?${new URLSearchParams({ q, status: status || "" })}`}>
          <Download size={18} aria-hidden="true" />
          {t("export")}
        </a>
      </div>
      <p className="admin-help list-export-help">
        {formatDigits(t("exportLimit"), digits)}
      </p>
      <form className="admin-filter list-filter" aria-label={v("filters")}>
        <label>
          <span>{t("search")}</span>
          <input
            className="admin-input"
            name="q"
            defaultValue={q}
            placeholder={t("searchPlaceholder")}
          />
        </label>
        <label>
          <span>{t("status")}</span>
          <select className="admin-select" name="status" defaultValue={status}>
            <option value="">{t("all")}</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {t(s)}
              </option>
            ))}
          </select>
        </label>
        <button className="button button-navy">{t("apply")}</button>
        {(q || status) && (
          <Link className="admin-mini-button" href="/admin/admissions">
            {v("clear")}
          </Link>
        )}
      </form>
      <section className="admin-panel list-panel">
        <div className="admin-panel-head">
          <h2>{t("admissions")}</h2>
          <span className="admin-help">
            {v("results", { count: formatNumber(total, digits) })}
          </span>
        </div>
        {items.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table admin-responsive-table">
              <thead>
                <tr>
                  <th>{t("student")}</th>
                  <th>{t("guardian")}</th>
                  <th>{t("class")}</th>
                  <th>{t("status")}</th>
                  <th>{t("date")}</th>
                  <th>{t("action")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((x) => {
                  const id = String(x._id),
                    fields: [string, string][] = [
                      f("reference", formatDigits(x.reference, digits)),
                      f("student", x.studentName),
                      f("guardian", x.guardianName),
                      f("phone", formatDigits(x.phone || "", digits)),
                      f("email", x.email),
                      f(
                        "grade",
                        formatClass(x.grade, digits, language, t("class")),
                      ),
                      f("school", x.school),
                      f(
                        "dob",
                        x.dob ? formatDate(x.dob, digits, language) : "",
                      ),
                      f(
                        "subjects",
                        (x.subjects || [])
                          .map(
                            (s: string) =>
                              subjects[
                                subjectValues.indexOf(
                                  s as (typeof subjectValues)[number],
                                )
                              ] || s,
                          )
                          .join(", "),
                      ),
                      f("status", t(x.status)),
                      f("notes", x.notes),
                      f("date", formatDate(x.createdAt, digits, language)),
                    ];
                  return (
                    <tr key={id}>
                      <td data-label={t("student")}>
                        <div>
                          <strong>{x.studentName}</strong>
                          <br />
                          <CopyReference
                            reference={x.reference}
                            digits={digits}
                          />
                        </div>
                      </td>
                      <td data-label={t("guardian")}>
                        <div>
                          {x.guardianName}
                          <br />
                          <a
                            href={`tel:${(x.phone || "").replace(/[^+\d]/g, "")}`}>
                            {formatDigits(x.phone || "", digits)}
                          </a>
                        </div>
                      </td>
                      <td data-label={t("class")}>
                        {formatClass(x.grade, digits, language, t("class"))}
                      </td>
                      <td data-label={t("status")}>
                        <span className={`admin-badge ${x.status}`}>
                          {t(x.status)}
                        </span>
                      </td>
                      <td data-label={t("date")}>
                        {formatDate(x.createdAt, digits, language)}
                      </td>
                      <td data-label={t("action")}>
                        <OverviewDetail
                          title={x.studentName}
                          fields={fields}
                          phone={x.phone}
                          whatsapp={x.whatsapp}
                          admissionId={id}
                        />
                        {canDelete && (
                          <DeleteRow
                            kind="admission"
                            id={id}
                            name={x.studentName}
                            canArchive={false}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty">
            <strong>
              {q || status ? v("noSearch") : t("emptyAdmissions")}
            </strong>
            {(q || status) && (
              <p>
                <Link href="/admin/admissions" className="admin-mini-button">
                  {v("clear")}
                </Link>
              </p>
            )}
          </div>
        )}
        <Pagination
          path="/admin/admissions"
          page={page}
          totalPages={Math.ceil(total / 20)}
          query={{ q, status: status || "" }}
          digits={digits}
        />
      </section>
    </>
  );
}
