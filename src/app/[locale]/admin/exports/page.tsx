import { getTranslations } from "next-intl/server";
import { FileDown } from "lucide-react";
import { CsvImportPanel } from "@/components/admin/csv-import-panel";
import { requireAdminPage } from "@/lib/admin/guard";
import { CenterClassGroup } from "@/models/CenterRecords";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

export default async function DataExports({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  await requireAdminPage();
  const { locale } = await params;
  const t = await getTranslations("dataExports");
  const groups = await CenterClassGroup.find()
    .select("_id name academicYear")
    .sort({ academicYear: -1, "name.bn": 1 })
    .lean<
      {
        _id: unknown;
        name: { bn: string; en: string };
        academicYear: number;
      }[]
    >();
  const base = `/${locale}/admin/exports`;
  const links = [
    "visitors",
    "students",
    "classes",
    "candidates",
    "faculty",
    "teacherAccounts",
  ] as const;
  return (
    <div className="data-exports">
      <header className="admin-heading">
        <div>
          <h1>{t("title")}</h1>
          <p>{t("desc")}</p>
        </div>
        <Link href="/admin/students" className="admin-mini-button">
          {t("back")}
        </Link>
      </header>
      <p className="notice-box" role="note">
        {t("private")} {t("notes")}
      </p>
      <CsvImportPanel />
      <h2 className="data-exports-subtitle">{t("downloadsTitle")}</h2>
      <div className="data-exports-grid">
        {links.map((kind) => (
          <section key={kind} className="admin-panel data-export-card">
            <h2>{t(kind)}</h2>
            <p>{t(`${kind}Help`)}</p>
            <a
              className="admin-mini-button"
              href={`${base}/${kind}`}
              data-export-kind={kind}
            >
              <FileDown size={17} aria-hidden="true" />
              {t("download")}
            </a>
          </section>
        ))}
        <section className="admin-panel data-export-card data-export-class">
          <h2>{t("classStudents")}</h2>
          <p>{t("classStudentsHelp")}</p>
          <form method="get" action={`${base}/students`}>
            <label htmlFor="export-class">{t("chooseClass")}</label>
            <select
              className="admin-select"
              id="export-class"
              name="class"
              required
              defaultValue=""
            >
              <option value="" disabled>
                {t("chooseClass")}
              </option>
              {groups.map((group) => (
                <option key={String(group._id)} value={String(group._id)}>
                  {(locale === "bn" ? group.name.bn : group.name.en) ||
                    group.name.bn}{" "}
                  · {group.academicYear}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="button button-navy"
              disabled={!groups.length}
              data-export-class=""
            >
              <FileDown size={17} aria-hidden="true" />
              {t("download")}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
