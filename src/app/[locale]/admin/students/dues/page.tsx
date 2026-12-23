import {runningYearFirst} from '@/lib/classes/class-catalog';
import { MonthUnpaidList } from "@/components/admin/month-unpaid-list";
import { liveThisMonthUnpaid } from "@/lib/center/this-month-unpaid";
import { DueSnapshotForm } from "@/components/admin/center-due-snapshot";
import { DueFollowUpControl } from "@/components/admin/due-follow-up-control";
import { DueCallingCards } from "@/components/admin/due-calling-cards";
import { DuePhoneCorrections } from "@/components/admin/due-phone-corrections";
import {StudentQuickPreview} from '@/components/admin/student-quick-preview';
import { dueFollowUpPerson, groupDueFollowUps, partitionDueCallingFamilies, followUpsForDueRows,type DueFollowUpView,type DueFollowUpFamily } from "@/lib/center/due-follow-ups";
import { dhakaDay } from "@/lib/admin/today";
import { sortPartlyPaidFirst } from "@/lib/center/partial-dues";
import { getFeaturePermission } from "@/lib/admin/guard";
import SmsDialogHost from "@/components/admin/sms-dialog-host";
import { attr } from "@/components/admin/list-class";
import { Link } from "@/i18n/navigation";
import { monthWord } from "@/components/admin/list-dates";
import { dashboardDigits } from "@/lib/admin/digits";
import { formatDigits, formatNumber } from "@/lib/admin/format";
import { phoneContactLinks } from "@/lib/center/phone";
import { requireFeaturePage } from "@/lib/admin/guard";
import {
  liveClassDues,
  liveClassDueSummary,
  type ClassDueSummaryRow,
  type DueRow,
} from "@/lib/center/dues-query";
import { CenterClassGroup, CenterDueSnapshot } from "@/models/CenterRecords";
import { MessageCircle, Phone } from "lucide-react";
import mongoose from "mongoose";
import { getTranslations } from "next-intl/server";
import { AdminSectionTabs } from "@/components/admin/section-tabs";

export const dynamic = "force-dynamic";

type Group = {
  _id: mongoose.Types.ObjectId;
  name: { bn: string; en: string };
  academicYear: number;
  shift?: string;
  monthlyFee?: number;
};

type DuesRowView = {
  student: DueRow["student"];
  months: DueRow["months"];
  partialMonths: DueRow["partialMonths"];
  total: number;
  classId: string;
  classBn: string;
  classEn: string;
};

export default async function Dues({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ class?: string; followUp?: string; view?: string }>;
}) {
  const ts = await getTranslations("sms"),
    t = await getTranslations("dues"), followWord=await getTranslations("dues.followUp");
  const actor = await requireFeaturePage('payments');
  const { locale } = await params,
    q = await searchParams,
    bn = locale === "bn",
    language = bn ? "bn" : "en",
    digits = await dashboardDigits(actor.id);
  const now=new Date(),today=dhakaDay(now);
  const canRecord=!!await getFeaturePermission('payments','write');
  const onlyFollowUps=q.followUp==='due';
  const canEditStudents=onlyFollowUps&&!!await getFeaturePermission('students','write');
  const canViewStudents=canEditStudents||(onlyFollowUps&&!!await getFeaturePermission('students','read'));

  const groups = runningYearFirst(await CenterClassGroup.find({ active: true })
    .select("name academicYear shift monthlyFee order")
    .sort({ academicYear: -1, order: 1, "name.bn": 1, _id: 1 })
    .limit(201)
    .lean<Group[]>());
  const tooManyGroups=groups.length>200;
  const selected = groups.find((g) => String(g._id) === q.class);
  if(q.view==='month'){
    let rows:Awaited<ReturnType<typeof liveThisMonthUnpaid>>=[],failed=tooManyGroups;
    if(selected&&!failed)try{rows=await liveThisMonthUnpaid(String(selected._id),now)}catch{failed=true}
    return <><AdminSectionTabs section="finance" role={actor.role} pathname="/admin/students/dues" search={q}/>
      <MonthUnpaidList groups={groups} selected={selected} rows={rows} failed={failed} locale={locale} digits={digits} now={now}/></>;
  }

  let snapshots: {
    _id: mongoose.Types.ObjectId;
    takenAt: Date;
    rows: { amountDue: number }[];
  }[] = [];
  let data: Awaited<ReturnType<typeof liveClassDues>> | undefined,
    error = tooManyGroups;
  if (selected)
    try {
      data = await liveClassDues(String(selected._id),now);
      snapshots = await CenterDueSnapshot.find({ classGroup: selected._id })
        .select("takenAt rows.amountDue")
        .sort({ takenAt: -1 })
        .limit(20)
        .lean<typeof snapshots>();
    } catch {
      error = true;
    }

  /* Group 3 · the All-Class Due Summary: one line per class, the centre-wide
     view that stays on screen whatever class the picker names. */
  let summary: {
    rows: ClassDueSummaryRow[];
    total: number;
    asOf: Date;
  } | null = null,
    summaryFailed = false;
  try {
    summary = await liveClassDueSummary(now);
  } catch {
    summaryFailed = true;
  }

  /* The student list: centre-wide (every student who owes, across all classes)
     when no class is chosen, narrowed to the chosen class otherwise. */
  let rows: DuesRowView[] = [];
  if (selected) {
    try {
      rows = (data?.rows ?? []).map((r) => ({
        student: r.student,
        months: r.months,
        partialMonths: r.partialMonths,
        total: r.total,
        classId: String(selected._id),
        classBn: selected.name.bn,
        classEn: selected.name.en || "",
      }));
    } catch {
      error = true;
    }
  } else {
    for (const g of tooManyGroups?[]:groups) {
      try {
        const d = await liveClassDues(String(g._id),now);
        rows.push(
          ...d.rows.map((r) => ({
            student: r.student,
            months: r.months,
            partialMonths: r.partialMonths,
            total: r.total,
            classId: String(g._id),
            classBn: g.name.bn,
            classEn: g.name.en || "",
          }))
        );
      } catch {
        /* Do not silently present an incomplete centre-wide worklist as complete. */
        error = true;
      }
    }

  }
  // The normal class and whole-centre worklists prioritize partial cash; the promised-call view
  // below retains its own follow-up-date ordering.
  if(!onlyFollowUps)sortPartlyPaidFirst(rows);
  let contacts = new Map<string,DueFollowUpView>();
  let families:DueFollowUpFamily[]=[];
  if(!error)try {
    contacts=await followUpsForDueRows(rows,today);
    if(onlyFollowUps){
      families=groupDueFollowUps(rows.map(row=>dueFollowUpPerson(row,contacts.get(String(row.student._id))||null)));
      rows=rows.filter(row=>{
      const state=contacts.get(String(row.student._id))?.state;
      return !state||state==='new'||state==='today'||state==='overdue';
      }).sort((a,b)=>(contacts.get(String(a.student._id))?.nextDay||today).localeCompare(contacts.get(String(b.student._id))?.nextDay||today));
    }
  }catch{error=true;rows=[];families=[]}
  const {callable,needsPhone}=partitionDueCallingFamilies(families);

  return (
    <>
      <AdminSectionTabs section="finance" role={actor.role} pathname="/admin/students/dues" search={q} />
    <div className="dq-page">
      <header className="dq-head">
        <Link href="/admin/students" className="dq-back">
          ← {t("list.crumb.students")}
        </Link>
        <h1 className="dq-title">{t("list.title")}</h1>
        <p className="dq-desc">{t("list.legacyNote")}</p>
      </header>

      <nav className="mu-nav" aria-label={t("list.title")}><strong>{t("list.overdueHeading")}</strong>
        <Link className="admin-mini-button" href={`/admin/students/dues?${selected?`class=${selected._id}&`:''}view=month`}>{(await getTranslations('monthlyUnpaid'))('title')}</Link>
      </nav>
      {/* Centre-wide total strip: what the whole centre is owed, always visible. */}
      {summary && (
        <div className="dq-card dq-centre-strip">
          <span className="dq-stat">
            {formatNumber(
              summary.rows.reduce((s, r) => s + r.owing, 0),
              digits
            )}{" "}
            {t("list.studentsUnit")} · {formatNumber(summary.total, digits)}{" "}
            {t("list.takaUnit")}
          </span>
          {summaryFailed && (
            <span className="dq-alert" role="alert">
              {t("summary.failed")}
            </span>
          )}
        </div>
      )}

      <section className="dq-card" data-dues-summary>
        <div className="dq-card-head">
          <h2 className="dq-card-title">{t("summary.title")}</h2>
          {summary && (
            <span className="dq-stat dq-stat-due" data-dues-summary-total>
              {formatNumber(summary.total, digits)} {t("list.takaUnit")}
            </span>
          )}
        </div>
        <div className="dq-card-body">
          <p className="dq-help">{t("summary.help")}</p>
          {summaryFailed && (
            <p className="dq-alert" role="alert">
              {t("summary.failed")}
            </p>
          )}
          {summary && summary.rows.length > 0 && (
            <div className="dq-table-wrap">
              <table className="dq-table" data-dues-summary-table>
                <caption className="dq-caption">{t("summary.caption")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("summary.col.class")}</th>
                    <th scope="col" className="dq-num">
                      {t("summary.col.active")}
                    </th>
                    <th scope="col" className="dq-num">
                      {t("summary.col.owing")}
                    </th>
                    <th scope="col" className="dq-num">
                      {t("summary.col.fee")}
                    </th>
                    <th scope="col" className="dq-num">
                      {t("summary.col.total")}
                    </th>
                    <th scope="col" className="dq-act">
                      {t("summary.col.action")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.rows.map((row) => (
                    <tr key={row.classId} data-dues-summary-row={row.classId}>
                      <th scope="row" className="dq-name">
                        <Link
                          href={`/admin/students/classes/${row.classId}`}
                          className="dq-link">
                          {(bn ? row.name.bn : row.name.en) || row.name.bn}
                        </Link>
                        <span className="dq-sub">
                          {row.shift ? `${row.shift} · ` : ""}
                          {formatNumber(row.academicYear, digits)}
                        </span>
                      </th>
                      <td
                        className="dq-num"
                        data-label={t("summary.col.active")}>
                        {formatNumber(row.active, digits)}
                      </td>
                      <td
                        className={`dq-num ${row.owing > 0 ? "dq-due" : "dq-zero"}`}
                        data-label={t("summary.col.owing")}>
                        {formatNumber(row.owing, digits)}
                      </td>
                      <td className="dq-num" data-label={t("summary.col.fee")}>
                        {row.monthlyFee > 0
                          ? formatNumber(row.monthlyFee, digits)
                          : "—"}
                      </td>
                      <td
                        className={`dq-num ${row.total > 0 ? "dq-due" : "dq-zero"}`}
                        data-label={t("summary.col.total")}>
                        {formatNumber(row.total, digits)}
                        {row.partial && (
                          <span className="dq-partial">
                            {t("summary.partial")}
                          </span>
                        )}
                      </td>
                      <td className="dq-act">
                        <Link
                          href={`/admin/students/dues?class=${row.classId}`}
                          className="dq-btn dq-btn-ghost"
                          data-dues-summary-view={row.classId}>
                          {t("summary.viewClass")}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {summary && !summary.rows.length && !summaryFailed && (
            <p className="dq-empty">{t("summary.none")}</p>
          )}
        </div>
      </section>

      <section className="dq-card">
        <div className="dq-card-body">
          <form method="get" className="dq-filter">
            <label className="dq-filter-field">
              <span className="dq-filter-label">{t("list.classLabel")}</span>
              <select
                name="class"
                required
                key={selected ? String(selected._id) : "none"}
                defaultValue={selected ? String(selected._id) : ""}>
                <option value="">{t("list.chooseClass")}</option>
                {groups.map((g) => (
                  <option key={String(g._id)} value={String(g._id)}>
                    {(bn ? g.name.bn : g.name.en) || g.name.bn} {g.shift || ""}{" "}
                    · {formatNumber(g.academicYear, digits)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="dq-btn dq-btn-primary">
              {t("list.show")}
            </button>
          </form>
          <p className="dq-help">{t("list.windowNote")}</p>
        </div>
      </section>

      <section className="dq-card">
        <div className="dq-card-head">
          <h2 className="dq-card-title">
            {selected
              ? `${(bn ? selected.name.bn : selected.name.en) || selected.name.bn} — ${t(
                  "list.overdueHeading"
                )}`
              : t("list.centreWide")}
          </h2>
          <Link className="admin-mini-button" data-due-followup-filter
            href={onlyFollowUps?`/admin/students/dues${selected?`?class=${selected._id}`:''}`:
              `/admin/students/dues?${selected?`class=${selected._id}&`:''}followUp=due`}>
            {onlyFollowUps?followWord('allDues'):followWord('viewDue')}
          </Link>
          {selected && data && (
            <div className="dq-tools">
              <span className="dq-stat">
                {formatNumber(rows.length, digits)}{" "}
                {t("list.studentsUnit")} · {formatNumber(rows.reduce((sum,row)=>sum+row.total,0), digits)}{" "}
                {t("list.takaUnit")}
              </span>
              <a
                className="dq-btn dq-btn-ghost"
                href={`/api/admin/center/dues-export?class=${selected._id}`}>
                {t("list.downloadCsv")}
              </a>
              {!error && !onlyFollowUps && data.rows.length > 0 && (
                <SmsDialogHost
                  request={{
                    source: "dues",
                    classGroup: String(selected._id),
                  }}
                  title={ts("titles.dues")}
                  label={ts("labels.reminder")}
                  defaultTemplateKey="due_reminder"
                />
              )}
            </div>
          )}
        </div>
        {error ? (
          <div className="dq-card-body">
            <p className="dq-alert" role="alert">
              {t("list.partialNote")}
            </p>
          </div>
        ) : (
          <>
            {onlyFollowUps ? (families.length ? (
              <div className="due-followup-notice dq-followup-worklist" data-dues-followup-worklist>
                <p className="dq-help dq-followup-intro">{followWord('worklistCount',{
                  cards:formatNumber(callable.length,digits),students:formatNumber(rows.length,digits),
                  needsPhone:formatNumber(needsPhone.length,digits)})}</p>
                <DuePhoneCorrections families={needsPhone} digits={digits} language={language}
                  canViewStudents={canViewStudents} canEditStudents={canEditStudents}/>
                <div className="due-followup-work">
                  {callable.length?<h3 className="due-followup-callable-title">{followWord('callableHeading')}</h3>
                    :<p className="dq-help">{followWord('noCallable')}</p>}
                  <DueCallingCards families={callable} digits={digits} language={language}
                    today={today} canWrite={canRecord}/>
                </div>
              </div>
            ) : <div className="dq-card-body"><p className="dq-empty">{followWord('noneDue')}</p></div>)
            : rows.length > 0 ? (
              <div className="dq-table-wrap">
                <table
                  className="admin-table list-table student-table"
                  data-dues-table>
                  <thead>
                    <tr>
                      <th scope="col" className="list-who">{t("list.studentColumn")}</th>
                      <th scope="col" className="list-call">{t("list.phone")}</th>
                      <th scope="col" className="list-dues dq-num">
                        {t("list.totalColumn")}
                      </th>
                      <th scope="col" className="list-status">{t("list.status")}</th>
                      <th scope="col" className="list-act">{t("list.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const guardian = r.student.guardianPhone || "";
                      const destination = phoneContactLinks(guardian);
                      const name = bn
                        ? r.student.name.bn
                        : r.student.name.en || r.student.name.bn;
                      const className = bn ? r.classBn : r.classEn || r.classBn;
                      const statusChip =
                        r.student.status === "on_hold"
                          ? t("list.hold")
                          : t("list.active");
                      const statusTone =
                        r.student.status === "on_hold" ? "held" : "ok";
                      const monthsTitle = r.months
                        .map((m) =>
                          monthWord(m.year, m.month, digits, language)
                        )
                        .join(" · ");
                      return (
                        <tr
                          key={String(r.student._id)}
                          id={`due-student-${r.student._id}`}
                          data-dues-row={String(r.student._id)}
                          className="student-row list-row">
                          <td className="list-who" data-label={t("list.studentColumn")}>
                            <Link
                              href={`/admin/students/${r.student._id}`}
                              className="dq-link">
                              <strong title={name}><StudentQuickPreview kind="student" id={String(r.student._id)} digits={digits} language={language}>{name}</StudentQuickPreview></strong>
                            </Link>
                            <span className="list-sub">
                              {className}{" · "}
                              {formatDigits(r.student.studentId, digits)}
                            </span>
                          </td>
                          <td className="list-call" data-label={t("list.phone")}>
                            {destination ? (
                              <span className="list-phone">
                                <span
                                  className="list-number"
                                  {...attr("data-dues-phone")}>
                                  {formatDigits(guardian, digits)}
                                </span>
                                <a
                                  className="admin-mini-button list-dial"
                                  href={destination.tel}
                                  title={t("list.call")}
                                  {...attr("data-dues-call")}>
                                  <Phone size={15} aria-hidden="true"/>
                                  <span className="list-dial-text">{t("list.call")}</span>
                                </a>
                                <a
                                  className="admin-mini-button list-dial"
                                  href={destination.whatsapp}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={t("list.whatsapp")}
                                  {...attr("data-dues-wa")}>
                                  <MessageCircle size={15} aria-hidden="true"/>
                                  <span className="list-dial-text">{t("list.whatsapp")}</span>
                                </a>
                              </span>
                            ) : guardian ? (
                              <span className="list-number" {...attr("data-dues-phone")}>{formatDigits(guardian,digits)}</span>
                            ) : (
                              <span className="admin-help">
                                {t("list.noPhone")}
                              </span>
                            )}
                          </td>
                          <td className="list-dues dq-num" data-label={t("list.totalColumn")}>
                            <span
                              className={`list-chip ${
                                r.total > 0 ? "due" : "paid"
                              }`}
                              title={monthsTitle}
                              {...attr("data-dues-total", String(r.total))}>
                              {formatNumber(r.total, digits)}
                              {` × ${r.months.length} ${t("list.months")}`}
                            </span>
                            {!!r.partialMonths.length&&<span className="dq-partly-paid" data-partly-paid
                              title={r.partialMonths.map(m=>monthWord(m.year,m.month,digits,language)).join(' · ')}>
                              {t('list.partlyPaid')}
                            </span>}
                          </td>
                          <td className="list-status" data-label={t("list.status")}>
                            <span
                              className={`list-chip ${statusTone}`}
                              {...attr("data-dues-status", r.student.status)}>
                              {statusChip}
                            </span>
                          </td>
                          <td className="list-act" data-label={t("list.actions")}>
                            <Link
                              href={`/admin/students/${r.student._id}`}
                              className="admin-mini-button"
                              {...attr("data-dues-open")}>
                              {t("list.open")}
                            </Link>
                            <Link
                              href={`/admin/students/${r.student._id}?edit=1`}
                              className="admin-mini-button"
                              {...attr("data-dues-edit")}>
                              {t("list.edit")}
                            </Link>
                            <DueFollowUpControl studentId={String(r.student._id)}
                              contact={contacts.get(String(r.student._id))||null} canWrite={canRecord}
                              digits={digits} language={language} today={today}/>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="dq-card-body">
                <p className="dq-empty">{t("list.none")}</p>
              </div>
            )}
          </>
        )}
      </section>

      {selected && (
        <section className="dq-card">
          <div className="dq-card-body dq-snap-zone">
            <div className="dq-snapform">
              <DueSnapshotForm
                classId={String(selected._id)}
                enabled={
                  process.env.CENTER_DUE_SNAPSHOT_WRITE_ENABLED === "true"
                }
              />
            </div>
            <h3 className="dq-subtitle">{t("list.snapshotsHeading")}</h3>
            {snapshots.length > 0 && (
              <ul className="dq-snaps">
                {snapshots.map((s) => (
                  <li key={String(s._id)} className="dq-snap">
                    <Link
                      href={`/admin/students/dues/snapshot/${s._id}`}
                      className="dq-link">
                      {new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", {
                        timeZone: "Asia/Dhaka",
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(s.takenAt)}
                    </Link>
                    <span className="dq-snap-meta">
                      {formatNumber(s.rows.length, digits)}{" "}
                      {t("list.studentsUnit")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="dq-help">{t("list.timezoneNote")}</p>
          </div>
        </section>
      )}
    </div>
    </>
  );
}
