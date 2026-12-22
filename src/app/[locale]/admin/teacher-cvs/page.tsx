import { Pagination } from "@/components/admin/pagination";
import {
  CvDetailDrawer,
  CvQuickAdd,
  CvRowSms,
  CvSmsBar,
  CvSmsCheck,
  CvSmsPicker,
} from "@/components/admin/teacher-cvs-ui";
import { Link } from "@/i18n/navigation";
import { dashboardDigits } from "@/lib/admin/digits";
import { formatDate, formatNumber } from "@/lib/admin/format";
import { getAdmin } from "@/lib/admin/guard";
import { pageNumber } from "@/lib/admin/helpers";
import { teacherSmsDialogData } from "@/lib/center/sms-dialog-data";
import { isNumberAttempt } from "@/lib/leads/lead-phone";
import {
  candidateStatusCounts,
  listCandidates,
  reviewCount,
} from "@/lib/teachers/candidates";
import {
  candidateListView,
  candidatePhoneNumber,
  ratingBadge,
  ratingLabel,
  shiftLabel,
  statusBadge,
  statusLabel,
  subjectLabel,
  teachingAssignmentLines,
} from "@/lib/teachers/cv-ui";
import {
  TEACHER_CLASS_LEVELS,
  TEACHER_RATINGS,
  TEACHER_SHIFTS,
  TEACHER_SOURCES,
  TEACHER_STATUSES,
  TEACHER_SUBJECTS,
  teacherListQuery,
} from "@/lib/teachers/vocab";
import { FileDown, FileUp, MessageCircle, Phone, Search, UserSearch } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { AdminSectionTabs } from "@/components/admin/section-tabs";
import { TeacherDirectoryNote } from "@/components/admin/teacher-directory-note";

type QueryKey =
  | "q"
  | "status"
  | "rating"
  | "source"
  | "shift"
  | "subject"
  | "classLevel"
  | "availability"
  | "review"
  | "from"
  | "to"
  | "page"
  | "new";
type RawQuery = Partial<Record<QueryKey, string | string[]>>;
type Query = Partial<Record<QueryKey, string>>;

const PER_PAGE = 20;

/** `?x=a&x=b` arrives as an array; only the first value is ever meaningful. */
const flatten = (raw: RawQuery): Query =>
  Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) => {
      const first = Array.isArray(value) ? value[0] : value;
      return typeof first === "string" ? [[key, first]] : [];
    }),
  ) as Query;

/**
 * R4 · The teacher CV bank.
 *
 * The screen that replaces the pile of PDFs and the sheet nobody updates: every CV the centre has
 * received, with the sheet's own words kept beside the reading, the status and rating an operator gave
 * it, and the timeline of what was said about it. Three decisions are visible in the layout:
 *
 *   • **Quick add is one tap away and saves on Enter**, because a CV arrives by hand at the front desk
 *     and the person holding it is standing there.
 *   • **A CV older than a year is counted out loud at the top**, and nothing is deleted for it: the brief
 *     asks for a reminder, and the Recycle Bin is the only door out.
 *   • **An admin can read and dial a full candidate number.** The search box still refuses a
 *     phone-shaped search: a number in a URL would enter browser history and proxy logs.
 *     Duplicate suggestions remain masked.
 *
 * Nothing here queries `TeacherCandidate`: rows, counts and refusals all come from
 * `src/lib/teachers/candidates.ts`, so this page cannot disagree with the rule layer, the importer or a
 * bulk SMS.
 */
export default async function TeacherCvs({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawQuery>;
}) {
  const { locale } = await params;
  /**
   * Super Admin and Admin only, and a role that may not see CVs is sent away rather than shown an error
   * panel: `requireAdmin()` throws, and what catches a throw here is `admin/error.tsx`, which tells an
   * owner to look at the database when the real answer is the role. Teachers have no CV access at all.
   * The ACTIONS keep `requireAdmin()` — an action answers the form that called it and has nowhere to send
   * anybody, so it throws and the form says no.
   */
  const user = await getAdmin();
  if (!user) redirect(`/${locale}/admin`);
  const language = locale === "bn" ? "bn" : "en";

  // Independent of each other, so they resolve together. The CV bank is admin-only, so the SMS kit is
  // loaded for whoever can read this page at all.
  const [digits, t, tx, rawQuery, sms] = await Promise.all([
    dashboardDigits(user.id),
    getTranslations("teacherCvs"),
    getTranslations("dataExports"),
    searchParams,
    teacherSmsDialogData(),
  ]);
  const query = flatten(rawQuery);

  // A phone-shaped search never reaches a URL, so it never reaches the query either.
  const rawQ = (query.q || "").trim().slice(0, 80);
  const refusedPhone = !!rawQ && isNumberAttempt(rawQ);
  const checked = teacherListQuery({
    ...query,
    q: refusedPhone ? "" : rawQ,
    page: undefined,
  });
  const page = pageNumber(query.page);
  const now = new Date();
  const [result, counts, review] = await Promise.all([
    listCandidates({ ...checked, page, perPage: PER_PAGE }, now),
    candidateStatusCounts(),
    reviewCount(now),
  ]);
  const view = candidateListView(result);
  const smsRows = view.rows.map((row) => ({
    id: row.id,
    name: row.name,
    hasPhone: row.phones.length > 0,
  }));
  const activeFilters = [
    checked.status,
    checked.rating,
    checked.source,
    checked.shift,
    checked.subject,
    checked.classLevel,
    checked.availability,
    checked.review,
    checked.from,
    checked.to,
    checked.q,
  ].filter(Boolean).length;
  const queryRecord: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...checked, page: undefined }))
    if (value) queryRecord[key] = String(value);
  const href = (overrides: Record<string, string | undefined>): string => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({
      ...queryRecord,
      ...overrides,
    }))
      if (value) next.set(key, value);
    const text = next.toString();
    return text ? `/admin/teacher-cvs?${text}` : "/admin/teacher-cvs";
  };
  const everyCv = counts.reduce((sum, entry) => sum + entry.count, 0);
  const newCv = counts.find((entry) => entry.status === "new")?.count ?? 0;

  return (
    <>
      <AdminSectionTabs section="people" role={user.role} pathname="/admin/teacher-cvs" />
      <TeacherDirectoryNote role={user.role} current="cvs" />
    <div className="cv-bank">
      <div className="admin-heading cv-head">
        <div>
          <h1>{t("title")}</h1>
          <p>{t("desc")}</p>
        </div>
        <div className="list-row-actions cv-head-actions">
          <Link className="admin-mini-button" href="/admin/exports" data-cv-export="">
            <FileDown size={16} aria-hidden="true"/>{tx('link')}
          </Link>
          <Link className="admin-mini-button" href="/admin/teacher-cvs/find">
            <UserSearch size={16} aria-hidden="true" />
            {t("find")}
          </Link>
          <Link className="admin-mini-button" href="/admin/teacher-cvs/import">
            <FileUp size={16} aria-hidden="true" />
            {t("importButton")}
          </Link>
        </div>
        <dl className="cv-overview" aria-label={t("overview.title")}>
          <div data-cv-overview="all">
            <dt>{t("overview.all")}</dt>
            <dd>{formatNumber(everyCv, digits)}</dd>
          </div>
          <div data-cv-overview="new">
            <dt>{t("overview.new")}</dt>
            <dd>{formatNumber(newCv, digits)}</dd>
          </div>
          <div data-cv-overview="review" className={review > 0 ? "cv-overview-attention" : undefined}>
            <dt>{t("overview.review")}</dt>
            <dd>{formatNumber(review, digits)}</dd>
          </div>
        </dl>
      </div>

      {review > 0 && (
        <p className="admin-feedback cv-review" role="status" data-cv-review="">
          {t("reviewBanner", { count: formatNumber(review, digits) })}
        </p>
      )}

      <div className="lead-tools cv-tools">
        <CvQuickAdd
          open={query.new === "1"}
          digits={digits}
          language={language}
        />
        {/* A GET form for words that are safe in a URL — name, university, id, tag — and a refusal for a
            number, printed where the operator can read why. */}
        <form
          method="get"
          className="list-filter cv-search"
          aria-label={t("filters.q")}>
          <label>
            {t("filters.q")}
            <input
              className="admin-input"
              type="search"
              name="q"
              defaultValue={refusedPhone ? "" : rawQ}
              placeholder={t("filters.qPlaceholder")}
              data-cv-search=""
            />
          </label>
          <button type="submit" className="button button-navy">
            <Search size={16} aria-hidden="true" />
            {t("filters.apply")}
          </button>
          {checked.status && (
            <input type="hidden" name="status" value={checked.status} />
          )}
          {refusedPhone && (
            <p className="admin-feedback error" role="alert">
              {t("searchNumberHelp")}
            </p>
          )}
        </form>
      </div>

      <div className="cv-refine">
        <nav className="lead-chips cv-chips-nav" aria-label={t("fields.status")}>
          <Link
            href={href({ status: undefined })}
            className={checked.status ? "" : "selected"}
            aria-current={checked.status ? undefined : "page"}>
            {t("filters.all")} <span>{formatNumber(everyCv, digits)}</span>
          </Link>
          {counts.map((entry) => {
            const selected = checked.status === entry.status;
            return (
              <Link
                key={entry.status}
                href={href({ status: entry.status })}
                className={selected ? "selected" : ""}
                aria-current={selected ? "page" : undefined}
                data-cv-chip={entry.status}>
                {statusLabel(t, entry.status)}{" "}
                <span>{formatNumber(entry.count, digits)}</span>
              </Link>
            );
          })}
        </nav>

        <details
          className="admin-help-panel cv-filter-panel"
          open={activeFilters > 1 || undefined}>
          <summary className="admin-mini-button">
            {t("filters.title")}
            {activeFilters ? ` · ${formatNumber(activeFilters, digits)}` : ""}
          </summary>
          <form method="get" className="list-filter" data-cv-filters="">
            {checked.q && !refusedPhone && (
              <input type="hidden" name="q" value={checked.q} />
            )}
            <label>
              {t("filters.status")}
              <select
                className="admin-select"
                name="status"
                defaultValue={checked.status}
                data-cv-filter-status="">
                <option value="">{t("filters.all")}</option>
                {TEACHER_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {statusLabel(t, option)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("filters.rating")}
              <select
                className="admin-select"
                name="rating"
                defaultValue={checked.rating}
                data-cv-filter-rating="">
                <option value="">{t("filters.all")}</option>
                {TEACHER_RATINGS.map((option) => (
                  <option key={option} value={option}>
                    {ratingLabel(t, option)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("filters.subject")}
              <select
                className="admin-select"
                name="subject"
                defaultValue={checked.subject}
                data-cv-filter-subject="">
                <option value="">{t("filters.all")}</option>
                {TEACHER_SUBJECTS.map((option) => (
                  <option key={option} value={option}>
                    {subjectLabel(t, option)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("filters.classLevel")}
              <select
                className="admin-select"
                name="classLevel"
                defaultValue={checked.classLevel}
                data-cv-filter-class="">
                <option value="">{t("filters.all")}</option>
                {TEACHER_CLASS_LEVELS.map((option) => (
                  <option key={option} value={option}>
                    {formatNumber(Number(option), digits)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("filters.shift")}
              <select
                className="admin-select"
                name="shift"
                defaultValue={checked.shift}>
                <option value="">{t("filters.all")}</option>
                {TEACHER_SHIFTS.map((option) => (
                  <option key={option} value={option}>
                    {shiftLabel(t, option)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("filters.source")}
              <select
                className="admin-select"
                name="source"
                defaultValue={checked.source}>
                <option value="">{t("filters.all")}</option>
                {TEACHER_SOURCES.map((option) => (
                  <option key={option} value={option}>
                    {t(`sourceLabels.${option}`)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("filters.availability")}
              <input
                className="admin-input"
                name="availability"
                defaultValue={checked.availability}
                placeholder={t("filters.availabilityPlaceholder")}
                data-cv-filter-availability=""
              />
            </label>
            <label>
              {t("filters.from")}
              <input
                className="admin-input"
                type="date"
                name="from"
                defaultValue={checked.from}
              />
            </label>
            <label>
              {t("filters.to")}
              <input
                className="admin-input"
                type="date"
                name="to"
                defaultValue={checked.to}
              />
            </label>
            <label className="admin-check">
              <input
                type="checkbox"
                name="review"
                value="old"
                defaultChecked={checked.review === "old"}
              />
              <span>{t("filters.review")}</span>
            </label>
            <div className="cv-form-foot">
              <button type="submit" className="button button-navy">
                {t("filters.apply")}
              </button>
              <Link className="admin-mini-button" href="/admin/teacher-cvs">
                {t("filters.reset")}
              </Link>
            </div>
          </form>
        </details>
      </div>

      <CvSmsPicker rows={smsRows} kit={sms} language={language}>
        <section className="admin-panel list-panel">
          <div className="admin-panel-head">
            <h2 data-cv-total="">{t("total", { count: formatNumber(result.total, digits) })}</h2>
            <CvSmsBar digits={digits} />
          </div>
          {view.rows.length ? (
            <div className="admin-table-wrap cv-scroll">
              <table className="admin-table cv-table">
                <thead>
                  <tr>
                    <th className="cv-col-select">{t("select")}</th>
                    <th className="cv-col-received">{t("columns.received")}</th>
                    <th>{t("columns.name")}</th>
                    <th className="cv-col-subjects">{t("columns.subjects")}</th>
                    <th className="cv-col-contact">{t("columns.contact")}</th>
                    <th className="cv-col-status">{t("columns.status")}</th>
                    <th className="cv-col-actions">{t("columns.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {view.rows.map((row) => {
                    const pick = {
                      id: row.id,
                      name: row.name,
                      hasPhone: row.phones.length > 0,
                    };
                    /* The row stays two or three lines high; the whole of each list is in its title and in the drawer. */
                    const lines = teachingAssignmentLines(t, row.teachingAssignments, digits);
                    const lineText = (line: (typeof lines)[number]) => `${line.classesLabel} · ${line.subjectsLabel}`;
                    const subjects = row.subjects.map((subject) => subjectLabel(t, subject));
                    const moreOf = (count: number) => ` +${formatNumber(count, digits)}`;
                    const unproven = !row.teachingAssignments.length;
                    const meta = [
                      unproven && row.classLevels.length > 0 &&
                        `${t("columns.classes")}: ${row.classLevels.map((level) => formatNumber(Number(level), digits)).join(", ")}`,
                      row.availabilityText && `${t("columns.free")}: ${row.availabilityText}`,
                      row.expectedSalary !== null && `${t("columns.salary")}: ${formatNumber(row.expectedSalary, digits)}`,
                      unproven && t("teaching.unverified"),
                    ].filter(Boolean) as string[];
                    const studied = [row.university, row.department].filter(Boolean).join(" · ");
                    return (
                      <tr
                        key={row.id}
                        data-cv-row=""
                        data-status={row.status}
                        className={row.review ? "needs-review" : undefined}>
                        <td data-label={t("select")} className="cv-col-select">
                          <CvSmsCheck row={pick} noPhone={t("noPhone")} />
                        </td>
                        <td data-label={t("columns.received")}>
                          <div className="cv-received">
                            <time dateTime={row.receivedDate}>
                              {formatDate(row.receivedDate, digits, language)}
                            </time>
                            {row.review && (
                              <span className="admin-badge pending">
                                {t("reviewBadge")}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label={t("columns.name")}>
                          <div className="cv-name-cell">
                            <strong className="cv-name" title={row.name}>{row.name}</strong>
                            <span className="admin-help cv-id">
                              {row.candidateId}
                            </span>
                            {studied && <span className="admin-help cv-line" title={studied}>{studied}</span>}
                            {row.hired && (
                              <span className="admin-badge enabled cv-hired">
                                {t("drawer.hiredAs")}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label={t("columns.subjects")}>
                          <div className="cv-subjects">
                            {row.teachingAssignments.length > 0 ? (
                              <ul className="cv-teaching-lines" data-cv-teaching-lines="" title={lines.map(lineText).join("\n")}>
                                {lines.slice(0, 2).map((line, index) => (
                                  <li key={line.key}>
                                    <strong>{line.classesLabel}</strong>
                                    <span className="cv-teaching-line-sep" aria-hidden="true">·</span>
                                    <span>{line.subjectsLabel}</span>
                                    {index === 1 && lines.length > 2 && <span className="cv-more">{moreOf(lines.length - 2)}</span>}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="cv-subject-list" title={subjects.join(" · ")}>
                                {subjects.length ? subjects.slice(0, 3).join(" · ") : t("noSubjectRead")}
                                {subjects.length > 3 && <span className="cv-more">{moreOf(subjects.length - 3)}</span>}
                              </span>
                            )}
                            {meta.length > 0 && <span className="admin-help cv-line" title={meta.join(" · ")}
                              data-cv-unverified={row.teachingAssignments.length ? undefined : ""}>{meta.join(" · ")}</span>}
                          </div>
                        </td>
                        <td data-label={t("columns.contact")}>
                          <div className="lead-row cv-contact">
                            {row.phones.length ? (
                              row.phones.map((phone, index) => (
                                <span
                                  key={index}
                                  className="list-row-actions cv-phone">
                                  <span className="admin-badge" data-cv-number="">
                                    {candidatePhoneNumber(phone)}
                                  </span>
                                  <a
                                    className="admin-mini-button list-dial"
                                    title={t("call")}
                                    href={phone.tel}
                                    data-cv-call="">
                                    <Phone size={15} aria-hidden="true" />
                                    <span className="list-dial-text">{t("call")}</span>
                                  </a>
                                  <a
                                    className="admin-mini-button list-dial"
                                    title={t("whatsapp")}
                                    href={phone.whatsapp}
                                    target="_blank"
                                    rel="noreferrer"
                                    data-cv-whatsapp="">
                                    <MessageCircle
                                      size={15}
                                      aria-hidden="true"
                                    />
                                    <span className="list-dial-text">{t("whatsapp")}</span>
                                  </a>
                                  {index === 0 && <CvRowSms id={row.id} kit={sms} language={language} />}
                                </span>
                              ))
                            ) : (
                              <span className="admin-help">{t("noPhone")}</span>
                            )}
                            {row.email && (
                              <span className="admin-help cv-email">
                                {row.email}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label={t("columns.status")}>
                          <div className="list-row-actions cv-status-cell">
                            <span
                              className={`admin-badge ${statusBadge(row.status)}`}
                              data-cv-status="">
                              {statusLabel(t, row.status)}
                            </span>
                            <span
                              className={`admin-badge ${ratingBadge(row.rating)}`}
                              data-cv-rating="">
                              {ratingLabel(t, row.rating)}
                            </span>
                            {row.interviewAt && (
                              <span className="admin-help cv-line cv-block">
                                {formatDate(row.interviewAt, digits, language)}
                              </span>
                            )}
                            {row.lastNote && (
                              <span className="admin-help cv-line cv-block cv-last-note">
                                {t("drawer.lastNote")}: {row.lastNote.text}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label={t("columns.actions")}>
                          <div className="lead-row cv-actions">
                            <div className="list-row-actions">
                              <CvDetailDrawer
                                seed={{
                                  id: row.id,
                                  candidateId: row.candidateId,
                                  name: row.name,
                                }}
                                language={language}
                                digits={digits}
                                kit={sms}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="admin-empty cv-empty" data-cv-empty="">
              <p>
                {activeFilters || checked.q ? t("emptyFilter") : t("empty")}
              </p>
              <span className="admin-help">{t("emptyHelp")}</span>
            </div>
          )}
          <div className="admin-panel-body">
            <Pagination
              path="/admin/teacher-cvs"
              page={view.page}
              totalPages={view.pages}
              query={queryRecord}
              digits={digits}
            />
            <p className="admin-help cv-bin-hint">{t("drawer.binHint")}</p>
          </div>
        </section>
      </CvSmsPicker>
    </div>
    </>
  );
}
