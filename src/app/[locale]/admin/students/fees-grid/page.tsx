import {runningYearFirst} from '@/lib/classes/class-catalog';
import { CenterPrintButton } from "@/components/admin/center-print-button";
import { Link } from "@/i18n/navigation";
import { dashboardDigits } from "@/lib/admin/digits";
import { formatNumber } from "@/lib/admin/format";
import { requireFeaturePage } from "@/lib/admin/guard";
import { monthNames, type MonthTable } from "@/lib/admin/months";
import { dhakaCalendar } from "@/lib/center/month-status";
import { getCenterSheet } from "@/lib/center/sheet-view";
import { CenterClassGroup } from "@/models/CenterRecords";
import { getTranslations } from "next-intl/server";
import { AdminSectionTabs } from "@/components/admin/section-tabs";

export const dynamic = "force-dynamic";

/* A stored month status is data; the reader gets the word from the catalog. Checked by tests/i18n-catalog.test.ts. */
const names: Record<string, string> = {
  NOT_APPLICABLE: "statusLabels.notApplicable",
  HELD: "statusLabels.held",
  WAIVED: "statusLabels.waived",
  UPCOMING: "statusLabels.upcoming",
  PAID: "statusLabels.paid",
  PARTIAL: "statusLabels.partial",
  PENDING: "statusLabels.pending",
  DUE: "statusLabels.due",
};

/* Order of the colour legend above the table. */
const legend = [
  "PAID",
  "PARTIAL",
  "PENDING",
  "DUE",
  "UPCOMING",
  "HELD",
  "WAIVED",
  "NOT_APPLICABLE",
];

export default async function Grid({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ class?: string; year?: string; owing?: string; page?: string }>;
}) {
  const actor = await requireFeaturePage('payments');
  const daily = await getTranslations("daily"),
    t = await getTranslations("center"),
    common = await getTranslations("common");
  const { locale } = await params,
    q = await searchParams,
    bn = locale === "bn",
    digits = await dashboardDigits(actor.id);

  const months = monthNames(common.raw("monthsShort") as MonthTable);

  const groups = runningYearFirst(await CenterClassGroup.find({ active: true })
    .select("name academicYear shift")
    .sort({ academicYear: -1, order: 1, "name.bn": 1 })
    .limit(200)
    .lean<{
      _id: unknown;
      name: { bn: string; en?: string };
      academicYear: number;
      shift: string;
    }[]>());
  const selected = groups.find((g) => String(g._id) === q.class);
  const now = dhakaCalendar(new Date());
  const year = Number.isSafeInteger(Number(q.year))
    ? Math.max(1900, Math.min(2200, Number(q.year)))
    : (selected?.academicYear ?? now.year);
  const owingOnly = q.owing === "1";

  let sheet: Awaited<ReturnType<typeof getCenterSheet>> | null = null,
    error = "";
  if (q.class)
    try {
      sheet = await getCenterSheet(String(q.class), year);
    } catch {
      error = t("grid.loadError");
    }

  let rows = sheet ? sheet.rows : [];
  if (owingOnly) rows = rows.filter((r) => r.due > 0);
  const totalPaid = rows.reduce((a, r) => a + r.paid, 0);
  const totalDue = rows.reduce((a, r) => a + r.due, 0);

  const yearOptions = Array.from(
    { length: 7 },
    (_, i) => now.year - 3 + i
  );

  return (
    <>
      <AdminSectionTabs section="finance" role={actor.role} pathname="/admin/students/fees-grid" search={q} />
    <div className="fg">
      <header className="fg-head">
        <h1>{t("grid.title")}</h1>
        <p>{t("grid.scopeNote")}</p>
      </header>

      <form method="get" className="fg-filter">
        <label className="fg-field fg-field-class">
          {t("grid.classLabel")}
          <select
            className="fg-select"
            name="class"
            defaultValue={q.class || ""}
            required>
            <option value="">{t("grid.chooseClass")}</option>
            {groups.map((g) => (
              <option key={String(g._id)} value={String(g._id)}>
                {bn ? g.name.bn : (g.name.en || g.name.bn)} {g.shift || ""}{" "}
                · {formatNumber(g.academicYear, digits)}
              </option>
            ))}
          </select>
        </label>

        <label className="fg-field fg-field-year">
          {t("grid.yearLabel")}
          <select className="fg-select" name="year" defaultValue={String(year)}>
            {yearOptions.map((y) => (
              <option key={String(y)} value={String(y)}>
                {formatNumber(y, digits)}
              </option>
            ))}
          </select>
        </label>

        <label className="fg-field fg-field-owing">
          <input
            type="checkbox"
            name="owing"
            value="1"
            defaultChecked={owingOnly}
          />
          {t("grid.owingOnly")}
        </label>

        <button type="submit" className="fg-btn">
          {t("grid.viewButton")}
        </button>

        {sheet && (
          <a
            className="fg-btn-ghost"
            href={`/${locale}/admin/students/fees-grid/export?class=${encodeURIComponent(sheet.groupId)}&year=${year}`}>
            {t("grid.downloadExcel")}
          </a>
        )}
      </form>

      {error && (
        <p role="alert" className="fg-alert">
          {error}
        </p>
      )}

      {sheet && (
        <section className="fg-panel sheet-print">
          <div className="fg-panel-head">
            <div className="fg-panel-title">
              <h2>
                {bn ? sheet.groupName : sheet.groupNameEn} ·{" "}
                {formatNumber(sheet.year, digits)}
              </h2>
              <ul className="fg-stats">
                <li className="fg-stat fg-stat-paid">
                  {t("grid.paidColumn")}
                  <b>{formatNumber(totalPaid, digits)}</b>
                </li>
                <li className="fg-stat fg-stat-due">
                  {t("grid.dueColumn")}
                  <b>{formatNumber(totalDue, digits)}</b>
                </li>
              </ul>
            </div>
            <div className="fg-panel-actions">
              <CenterPrintButton />
            </div>
          </div>

          <ul className="fg-legend" aria-hidden="true">
            {legend.map((s) => (
              <li key={s} data-status={s}>
                <i />
                {daily(names[s])}
              </li>
            ))}
          </ul>

          {rows.length === 0 && (
            <p className="fg-empty">
              {owingOnly ? t("grid.noOwing") : t("grid.empty")}
            </p>
          )}

          {rows.length > 0 && (
            <div className="fg-scroll">
              <table className="center-fee-grid fg-table">
                <thead>
                  <tr>
                    <th className="fg-th-name">{t("grid.namePhoneColumn")}</th>
                    {months.map((m) => (
                      <th key={m}>{m}</th>
                    ))}
                    <th>{t("grid.admissionColumn")}</th>
                    <th>{t("grid.paidColumn")}</th>
                    <th>{t("grid.dueColumn")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="fg-name">
                        <Link href={`/admin/students/${r.id}`}>{r.name}</Link>
                        <small>{r.phone || "—"}</small>
                      </td>
                      {r.cells.map((c, j) => (
                        <td className="fg-cell" data-status={c.status} key={j}>
                          <Link
                            href={`/admin/students/collect?student=${r.id}&year=${year}&month=${j + 1}`}>
                            <span className="cell-status" data-status={c.status}>
                              {daily(names[c.status] || c.status)}
                            </span>
                            {c.paid > 0 && (
                              <span className="cell-amt paid">
                                {formatNumber(c.paid, digits)}
                              </span>
                            )}
                            {c.due > 0 && (
                              <span className="cell-amt due">
                                {t("grid.dueColumn")} {formatNumber(c.due, digits)}
                              </span>
                            )}
                            {c.advance > 0 && (
                              <span className="cell-amt advance">
                                {t("grid.advance")} {formatNumber(c.advance, digits)}
                              </span>
                            )}
                            {c.overpayment > 0 && (
                              <span className="cell-amt overpayment">
                                {t("grid.overpayment")} {formatNumber(c.overpayment, digits)}
                              </span>
                            )}
                          </Link>
                        </td>
                      ))}
                      <td className="fg-adm">
                        {r.admission.receipts.join(", ") || "—"}
                      </td>
                      <td className="fg-sum fg-sum-paid">
                        {formatNumber(r.paid, digits)}
                      </td>
                      <td className="fg-sum fg-sum-due">
                        {formatNumber(r.due, digits)}
                      </td>
                    </tr>
                  ))}
                  <tr className="fg-total">
                    <th className="fg-total-label">
                      {t("grid.monthlyTotals")}
                    </th>
                    {sheet.totals.map((n, i) => (
                      <th key={i}>{formatNumber(n, digits)}</th>
                    ))}
                    <th>{formatNumber(sheet.admissionTotal, digits)}</th>
                    <th>{formatNumber(totalPaid, digits)}</th>
                    <th>{formatNumber(totalDue, digits)}</th>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
    </>
  );
}
