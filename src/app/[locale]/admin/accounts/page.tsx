import { AccountEdit, AccountToggle } from "@/components/admin/account-toggle";
import { PortalAccountForm } from "@/components/admin/academic-forms";
import { Pagination } from "@/components/admin/pagination";
import { RowControls } from "@/components/admin/row-controls";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
import { TeacherDirectoryNote } from "@/components/admin/teacher-directory-note";
import { NameMark } from "@/components/admin/name-mark";
import { Link } from "@/i18n/navigation";
import { activeBatchOptions } from "@/lib/academic/setup-options";
import { requireArchiverPage } from "@/lib/admin/guard";
import { pageNumber } from "@/lib/admin/helpers";
import { User } from "@/models/User";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

const ROLE_TABS = ["all", "teacher", "student", "parent"] as const;
type RoleTab = (typeof ROLE_TABS)[number];

/**
 * UX-G · Portal logins (teacher, student, parent).
 *
 * Creating an account happens here (`?new=1`, optionally `&role=teacher|student|parent`), not on a
 * separate Academics hub. A guide strip keeps the three "teacher" lists apart:
 *   · Portal logins — who can sign in to /teacher (this page)
 *   · Public faculty profiles — the teacher cards shown on the website (/admin/faculty)
 *   · Teacher CVs — applications received from job applicants (/admin/teacher-cvs)
 */
export default async function Accounts({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string; role?: string; new?: string }>;
}) {
  const viewer = await requireArchiverPage();
  const canDelete = viewer.role === "admin" || viewer.role === "superadmin";
  const [{ locale }, query, t, ta] = await Promise.all([
    params,
    searchParams,
    getTranslations("accounts"),
    getTranslations("academic"),
  ]);
  const role: RoleTab = ROLE_TABS.includes(query.role as RoleTab)
    ? (query.role as RoleTab)
    : "all";
  const page = pageNumber(query.page);
  const showNew = canDelete && query.new === "1";
  const filter =
    role === "all"
      ? { role: { $in: ["student", "teacher", "parent"] } }
      : { role };

  const [count, users, batches] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select("name email phone role active")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * 20)
      .limit(20)
      .lean(),
    showNew ? activeBatchOptions(locale, ta("class")) : Promise.resolve([]),
  ]);

  const roleHref = (r: RoleTab) =>
    r === "all" ? "/admin/accounts" : `/admin/accounts?role=${r}`;

  return (
    <>
      <AdminSectionTabs
        section="people"
        role={viewer.role}
        pathname="/admin/accounts"
      />
      <div className="admin-heading">
        <div>
          <span className="section-tag">✦ &nbsp; {t("section")}</span>
          <h1>{t("title")}</h1>
          <p>{t("description")}</p>
        </div>
        {canDelete && <Link href="/admin/permissions" className="admin-mini-button">{t("individualPermissions")}</Link>}
        {canDelete &&
          (showNew ? (
            <Link href={roleHref(role)} className="admin-mini-button">
              {t("backToList")}
            </Link>
          ) : (
            <Link
              href={`/admin/accounts?new=1${role !== "all" ? `&role=${role}` : ""}`}
              className="button button-navy"
            >
              + {t("createLink")}
            </Link>
          ))}
      </div>

      <TeacherDirectoryNote role={viewer.role} current="accounts" />

      {showNew && (
        <section className="admin-panel" data-create-panel="account">
          <div className="admin-panel-head">
            <h2>{ta("createUser")}</h2>
          </div>
          <div className="admin-panel-body">
            <PortalAccountForm
              batches={batches}
              defaultRole={role === "all" ? "teacher" : role}
              canManageStaff={viewer.role === "superadmin"}
            />
          </div>
        </section>
      )}

      <div className="notice-box">{t("note")}</div>

      <nav className="sec-subnav" aria-label={t("role")} data-account-role-tabs>
        {ROLE_TABS.map((r) => (
          <Link
            key={r}
            href={roleHref(r)}
            className={`sec-subtab${r === role ? " is-active" : ""}`}
            aria-current={r === role ? "page" : undefined}
            data-role-filter={r}
          >
            {t(`filter.${r}`)}
          </Link>
        ))}
      </nav>

      <section className="admin-panel">
        <div className="admin-panel-head">
          <h2>{t(`filter.${role}`)}</h2>
        </div>
        {users.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table admin-responsive-table">
              <thead>
                <tr>
                  <th>{t("name")}</th>
                  <th>{t("email")}</th>
                  <th>{t("role")}</th>
                  <th>{t("status")}</th>
                  <th>{t("action")}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={String(u._id)}>
                    <td data-label={t("name")}>
                      <span className="row-name"><NameMark name={u.name} /><strong>{u.name}</strong></span>
                    </td>
                    <td data-label={t("email")}>{u.email || u.phone || "—"}</td>
                    <td data-label={t("role")}><span className="role-chip" data-role={u.role}>{t(u.role)}</span></td>
                    <td data-label={t("status")}>
                      <span
                        className={`admin-badge ${u.active ? "enabled" : "disabled"}`}
                      >
                        {t(u.active ? "active" : "inactive")}
                      </span>
                    </td>
                    <td data-label={t("action")}>
                      <details className="account-more">
                        <summary className="admin-mini-button">{t("more")}</summary>
                        <div className="account-more-items">
                          {canDelete && u.role === "teacher" && <Link className="admin-mini-button" href={`/admin/permissions?person=${String(u._id)}`}>{t("individualPermissions")}</Link>}
                          <AccountEdit id={String(u._id)} name={u.name} email={u.email || ""} />
                          <AccountToggle id={String(u._id)} active={u.active} />
                          <RowControls kind="portalAccount" id={String(u._id)}
                            name={u.email || u.phone || u.name} canDelete={canDelete}
                            canArchive mode="inline" />
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty">{t("empty")}</div>
        )}
        <Pagination
          path="/admin/accounts"
          query={role === "all" ? {} : { role }}
          page={page}
          totalPages={Math.ceil(count / 20)}
        />
      </section>
    </>
  );
}
