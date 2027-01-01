import { AccountEdit, AccountToggle, NewPassword } from "@/components/admin/account-toggle";
import { PortalAccountForm } from "@/components/admin/academic-forms";
import {FormBox} from '@/components/admin/form-box';
import {listHref} from '@/lib/admin/form-box-href';
import { Pagination } from "@/components/admin/pagination";
import { RowControls } from "@/components/admin/row-controls";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
import { NameMark } from "@/components/admin/name-mark";
import { Link, redirect } from "@/i18n/navigation";
import { requireArchiverPage } from "@/lib/admin/guard";
import { pageNumber } from "@/lib/admin/helpers";
import { User } from "@/models/User";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

const ROLE_TABS = ["all", "student", "parent"] as const;
type RoleTab = (typeof ROLE_TABS)[number];

/**
 * Student and parent logins. A student's is made with the admission and a parent's here (`?new=1`);
 * a teacher's login sits on the Teachers page, beside the rest of that teacher.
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
  const [query, t, ta] = await Promise.all([
    searchParams,
    getTranslations("accounts"),
    getTranslations("academic"),
  ]);
  if (query.role === "teacher") redirect({ href: "/admin/faculty", locale: (await params).locale });
  const role: RoleTab = ROLE_TABS.includes(query.role as RoleTab)
    ? (query.role as RoleTab)
    : "all";
  const page = pageNumber(query.page);
  const showNew = canDelete && query.new === "1";
  const filter =
    role === "all"
      ? { role: { $in: ["student", "parent"] } }
      : { role };

  const [count, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select("name email phone role active")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * 20)
      .limit(20)
      .lean(),
  ]);

  const roleHref = (r: RoleTab) =>
    r === "all" ? "/admin/accounts" : `/admin/accounts?role=${r}`;

  return (
    <>
      <AdminSectionTabs
        section="students"
        role={viewer.role}
        pathname="/admin/accounts"
      />
      <div className="admin-heading">
        <div>
          <span className="section-tag">✦ &nbsp; {t("section")}</span>
          <h1>{t("title")}</h1>
          <p>{t("description")}</p>
        </div>
        {canDelete && (
          <div className="wa-chips">
            <Link href="/admin/accounts/usage" className="button button-white" data-usage-link>{t("usageLink")}</Link>
            <Link href="/admin/accounts/links" className="button button-white" data-parent-links-link>{t("links.open")}</Link>
            <Link href="/admin/accounts/families" className="button button-white" data-family-logins-link>{t("familyLogins")}</Link>
            <Link href={listHref("/admin/accounts", query, { new: "1" })} className="button button-navy">
              + {t("createLink")}
            </Link>
          </div>
        )}
      </div>

      {showNew && (
        <FormBox title={t("createLink")} help={ta("createUserLinkHint")} closeOnSave={false} closeHref={listHref("/admin/accounts", query)}>
          <PortalAccountForm
            role="parent"
            canManageStaff={viewer.role === "superadmin"}
          />
        </FormBox>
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
                    <td data-label={t("email")}>{u.email || u.phone || "—"}{u.email && u.phone && <><br /><small>{u.phone}</small></>}</td>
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
                          {canDelete && <>
                            <AccountEdit id={String(u._id)} name={u.name} email={u.email || ""} phone={u.phone || ""} parent={u.role === "parent"} />
                            <NewPassword id={String(u._id)} name={u.name} />
                            <AccountToggle id={String(u._id)} active={u.active} />
                          </>}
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
