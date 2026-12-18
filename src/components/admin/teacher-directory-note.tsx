import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/**
 * UX-G · The three "teacher" lists do different jobs and were easy to confuse:
 *   · Portal logins (/admin/accounts) — who can sign in to /teacher
 *   · Public faculty profiles (/admin/faculty) — the teacher cards families read on the website
 *   · Teacher CV bank (/admin/teacher-cvs) — applications received from candidates
 * Shown above all three so an operator never creates a website card when they meant a login.
 */
export async function TeacherDirectoryNote({
  role,
  current,
}: {
  role: string;
  current: "accounts" | "faculty" | "cvs";
}) {
  const t = await getTranslations("accounts");
  const canCvs = role === "admin" || role === "superadmin";
  const item = (
    key: "accounts" | "faculty" | "cvs",
    href: string,
    title: string,
    desc: string,
  ) => (
    <li data-directory-kind={key} data-current={current === key || undefined}>
      <strong>
        {current === key ? (
          title
        ) : (
          <Link className="text-link" href={href}>
            {title} →
          </Link>
        )}
      </strong>
      <span>{desc}</span>
    </li>
  );
  const directories = (
    <ul className="accounts-guide-grid">
      {item("accounts", "/admin/accounts?role=teacher", t("guideLogins"), t("guideLoginsDesc"))}
      {item("faculty", "/admin/faculty", t("guideFaculty"), t("guideFacultyDesc"))}
      {canCvs && item("cvs", "/admin/teacher-cvs", t("guideCvs"), t("guideCvsDesc"))}
    </ul>
  );
  // Applications are the primary task on this page; keep the three-directory explanation
  // available without making everyone scroll past its three large cards on every visit.
  if (current === "cvs") return (
    <details className="admin-panel accounts-guide accounts-guide-collapsible" data-accounts-guide>
      <summary>{t("guideTitle")}</summary>
      <div className="admin-panel-body">{directories}</div>
    </details>
  );
  return (
    <section className="admin-panel accounts-guide" aria-label={t("guideTitle")} data-accounts-guide>
      <div className="admin-panel-body">
        <h2 className="accounts-guide-title">{t("guideTitle")}</h2>
        {directories}
      </div>
    </section>
  );
}
