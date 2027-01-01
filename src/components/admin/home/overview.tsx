import { Link } from "@/i18n/navigation";
import {
  formatClass,
  formatDate,
  formatNumber,
  type Digits,
} from "@/lib/admin/format";
import {
  ArrowRight,
  FileX2,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { CopyReference, OverviewDetail } from "./overview-detail";

export type AdmissionItem = {
  id: string;
  reference: string;
  studentName: string;
  grade: string;
  status: string;
  phone?: string;
  whatsapp?: string;
  date?: string;
  fields?: [string, string][];
};
/** First letter of the name, for the avatar. Array.from keeps Bangla characters whole. */
const initial = (name: string) => Array.from(name.trim())[0] ?? "?";
const localizePhone = (phone: string, digits: Digits) =>
  phone.replace(/[0-9]/g, (n) => formatNumber(Number(n), digits));
const dialable = (phone: string) => phone.replace(/[^+\d]/g, "");

/**
 * The welcome line: whose morning it is, what day it is, and how much of today has already arrived.
 * Kept separate so the page can place the day's money / call-back tier between it and the panels.
 */
export async function OverviewHeading({
  name,
  digits,
  preview = false,
  newToday,
}: {
  name: string;
  digits: Digits;
  preview?: boolean;
  newToday?: number;
}) {
  const [t, a, locale] = await Promise.all([
    getTranslations("adminRedesign"),
    getTranslations("admin"),
    getLocale(),
  ]);
  const language = locale === "bn" ? "bn" : "en";
  const firstName = name.trim().split(/\s+/)[0] || name;

  // No counts = a role that may not see intake, so there is no summary to claim.
  let summary: string | null = null;
  if (preview) summary = a("previewText");
  else if (newToday !== undefined)
    summary =
      newToday
        ? t("summaryToday", { n: formatNumber(newToday, digits) })
        : t("summaryNone");

  return (
    <header className="ov-heading">
      <h1>{t("welcome", { name: firstName })}</h1>
      <p>
        <span className="ov-date">
          {formatDate(new Date(), digits, language)}
        </span>
        {summary && (
          <>
            <span className="ov-dot" aria-hidden="true" />
            <span>{summary}</span>
          </>
        )}
      </p>
    </header>
  );
}

/** The newest applications that nobody has answered yet; the pill is the whole waiting count, not the rows shown. */
export async function RecentAdmissions({
  admissions,
  total,
  digits = "bn",
}: {
  admissions: AdmissionItem[];
  total: number;
  digits?: Digits;
}) {
  const [t, a, locale] = await Promise.all([
    getTranslations("adminRedesign"),
    getTranslations("admin"),
    getLocale(),
  ]);
  const language = locale === "bn" ? "bn" : "en";
  return (
    <section className="ov-panel" aria-labelledby="ov-adm-title">
      <div className="ov-panel-head">
        <h2 id="ov-adm-title">
          {t("recentAdmissions")}
          <span className="ov-count">
            {formatNumber(total, digits)}
          </span>
        </h2>
        <Link href="/admin/admissions" className="ov-link">
          {t("viewAll")}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>

      {admissions.length ? (
        <div className="ov-table-wrap">
          <table className="ov-table" aria-labelledby="ov-adm-title">
            <thead>
              <tr>
                <th>{t("student")}</th>
                <th>{a("class")}</th>
                <th>{t("guardianPhone")}</th>
                <th>{t("date")}</th>
                <th>{t("status")}</th>
                <th>
                  <span className="ov-sr">{t("action")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {admissions.map((item) => (
                <tr key={item.id}>
                  <td data-label={t("student")} className="ov-cell-main">
                    <span className="ov-avatar" aria-hidden="true">
                      {initial(item.studentName)}
                    </span>
                    <span className="ov-person">
                      <strong>{item.studentName}</strong>
                      <CopyReference
                        reference={item.reference}
                        digits={digits}
                      />
                    </span>
                  </td>
                  <td data-label={a("class")}>
                    {formatClass(item.grade, digits, language, a("class"))}
                  </td>
                  <td data-label={t("guardianPhone")}>
                    {item.phone ? (
                      <a
                        className="ov-phone"
                        href={`tel:${dialable(item.phone)}`}>
                        {localizePhone(item.phone, digits)}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td data-label={t("date")}>
                    {item.date
                      ? formatDate(item.date, digits, language)
                      : "—"}
                  </td>
                  <td data-label={t("status")}>
                    <span className={`admin-badge ${item.status}`}>
                      {a(item.status)}
                    </span>
                  </td>
                  <td data-label={t("action")} className="ov-cell-action">
                    <OverviewDetail
                      title={item.studentName}
                      fields={item.fields || []}
                      phone={item.phone}
                      whatsapp={item.whatsapp}
                      admissionId={item.id}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ov-empty">
          <FileX2 size={28} aria-hidden="true" />
          <strong>{t("emptyAdmissions")}</strong>
          <p>{t("emptyAdmissionsHelp")}</p>
        </div>
      )}
    </section>
  );
}
