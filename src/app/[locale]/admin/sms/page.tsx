import {runningYearFirst} from '@/lib/classes/class-catalog';
import {classNameYear} from '@/lib/classes/class-shared';
import {Fragment} from "react";
import { SmsAutoProblems } from "@/components/admin/sms-auto-problems";
import SmsNewMessage from "@/components/admin/sms-new-message";
import {
  SmsRetryButton,
  SmsSettingsForm,
  SmsTemplateEditor,
  SmsTemplateCreate,
  SmsTestForm,
} from "@/components/admin/sms-panel";
import { Link } from "@/i18n/navigation";
import { dashboardDigits } from "@/lib/admin/digits";
import {
  formatDate,
  formatDigits,
  formatNumber,
  formatTime,
} from "@/lib/admin/format";
import { getFeaturePermission, requireFeaturePage } from "@/lib/admin/guard";
import {
  createSmsProvider,
  smsProviderName,
  validateSmsCredentials,
} from "@/lib/center/sms-provider";
import { smsHistoryPage, smsPageTabs } from "@/lib/center/sms-page-tabs";
import {
  loadSmsSettings,
  loadSmsTemplates,
  monthSmsTotals,
} from "@/lib/center/sms-send";
import {
  classTemplateFits,
  numberTemplateFits,
  SMS_VARIABLES,
  smsTemplateName,
  templateVariablesOf,
} from "@/lib/center/sms-templates";
import {
  CenterClassGroup,
  CenterExam,
  CenterExamResult,
  CenterSmsBatch,
  CenterSmsLog,
} from "@/models/CenterRecords";
import { User } from "@/models/User";
import {namedTemplateBlanks} from "@/lib/center/template-blanks";
import mongoose from "mongoose";
import { getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

type BatchRow = {
  _id: mongoose.Types.ObjectId;
  purpose: string;
  topic?: string;
  templateKey?: string;
  status: string;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  estimatedCost: number;
  quiet: boolean;
  scheduledFor?: Date;
  createdAt: Date;
  exam?: mongoose.Types.ObjectId;
};
type LogRow = {
  _id: mongoose.Types.ObjectId;
  batch?: mongoose.Types.ObjectId;
  phone: string;
  message: string;
  status: string;
  reason?: string;
  providerCode?: string;
  providerMessage?: string;
  segments: number;
  cost: number;
  templateKey?: string;
  sentAt?: Date;
  createdAt: Date;
  examParticipant?: { _id:mongoose.Types.ObjectId; name:string };
  student?: { _id:mongoose.Types.ObjectId; name: { bn: string; en?: string }; studentId: string };
};

const STATUSES = ["sent", "failed", "skipped", "queued"] as const;

/**
 * Task-focused SMS desk. URL-backed sections keep bookmarked audit links working,
 * allow keyboard navigation without client-side tab state, and fetch audit rows only
 * when requested. Credentials remain on the server; only provider status is shown.
 */
export default async function SmsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    status?: string;
    template?: string;
    q?: string;
    batch?: string;
    tab?: string;
    view?: string;
    page?: string;
  }>;
}) {
  const actor = await requireFeaturePage('sms');
  const canWrite=!!await getFeaturePermission('sms','write');
  const canConfigure=['admin','superadmin'].includes(actor.role);
  const { locale } = await params;
  const query = await searchParams;
  const { allowedTabs, tab, historyView } = smsPageTabs(query, canWrite, canConfigure);
  const bn = locale !== "en";
  const digits = await dashboardDigits(actor.id);

  // The session user carries no phone, so the test-message form reads the operator's own number
  // from the record — "send a test SMS to my own number" must not mean retyping it.
  const [settings, templates, totals, me, groups] = await Promise.all([
    loadSmsSettings(),
    loadSmsTemplates(),
    tab === "send" ? monthSmsTotals() : null,
    tab === "settings"
      ? User.findById(actor.id).select("phone").lean<{ phone?: string } | null>()
      : null,
    tab === "send"
      ? CenterClassGroup.find({ active: true })
          .select("name academicYear")
          .sort({ academicYear: -1, order: 1 })
          .limit(200)
          .lean<
            { _id: mongoose.Types.ObjectId; name: { bn: string; en?: string }; academicYear: number }[]
          >()
      : [],
  ]);

  // Live balance. The mock provider answers instantly and without a network call, so this is safe
  // in test mode; bulksmsbd performs the documented getBalanceApi call. Either way only the number
  // is rendered — never a credential.
  const providerName = smsProviderName();
  const credentials = validateSmsCredentials();
  const writeGate = process.env.CENTER_SMS_WRITE_ENABLED === "true";
  let balance: { ok: true; balance: number } | { ok: false; code?: string } = {
    ok: false,
  };
  if (tab === "send" || tab === "settings") {
    try {
      balance = await createSmsProvider().balance();
    } catch {
      balance = { ok: false };
    }
  }

  const status = STATUSES.includes(query.status as (typeof STATUSES)[number])
    ? (query.status as (typeof STATUSES)[number])
    : undefined;
  const template = templates.some((t) => t.key === query.template)
    ? query.template
    : undefined;
  const search = String(query.q || "")
    .trim()
    .slice(0, 80);
  /* Group 3: one batch's own messages. An exam's result send links straight here, so the proof of what
     went to those guardians is the list on screen rather than a search through every send there ever was. */
  const batch = mongoose.isValidObjectId(String(query.batch || ""))
    ? String(query.batch)
    : undefined;
  const filter: mongoose.FilterQuery<LogRow> = {};
  if (batch)
    filter.batch = new mongoose.Types.ObjectId(
      batch,
    ) as unknown as LogRow["batch"];
  if (status) filter.status = status;
  if (template) filter.templateKey = template;
  if (search)
    filter.$or = [
      { phone: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") } },
      {
        "student.name.bn": {
          $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        },
      },
    ];

  const logPage = smsHistoryPage(query.page);
  const pageSize = 25;
  // Only load the active audit view; the compose page should not fetch 100 logs
  // and 30 batches merely to draw its balance and message form.
  const logs = tab === "history" && historyView === "messages"
    ? await CenterSmsLog.find(filter).sort({ createdAt: -1, _id: -1 })
        .skip((logPage - 1) * pageSize).limit(pageSize + 1)
        .populate("student", "name studentId")
        .populate("examParticipant", "name").lean<LogRow[]>()
    : [];
  const hasNextLogPage = logs.length > pageSize;
  if (hasNextLogPage) logs.pop();
  const batches = tab === "history" && historyView === "batches"
    ? await CenterSmsBatch.find({}).sort({ createdAt: -1, _id: -1 })
        .skip((logPage - 1) * pageSize).limit(pageSize + 1).lean<BatchRow[]>()
    : [];
  const hasNextBatchPage = batches.length > pageSize;
  if (hasNextBatchPage) batches.pop();
  const pageLink = (page: number) => {
    const params = new URLSearchParams({ tab: "history", view: historyView, page: String(page) });
    if (historyView === "messages") {
      if (batch) params.set("batch", batch);
      if (status) params.set("status", status);
      if (template) params.set("template", template);
      if (search) params.set("q", search);
    }
    return `/admin/sms?${params.toString()}`;
  };
  const batchTotal = batch && historyView === "messages"
    ? await CenterSmsLog.countDocuments(filter) : null;

  // A blocked result row needs a route back to its own published result, not another class-wide send.
  // Old batches did not record the exam: offer only exams actually holding this student's result.
  const batchIds=[...new Set(logs.map(log=>String(log.batch||'')).filter(id=>mongoose.isValidObjectId(id)))];
  const logBatches=await CenterSmsBatch.find({_id:{$in:batchIds}}).select('_id exam').lean<{_id:mongoose.Types.ObjectId;exam?:mongoose.Types.ObjectId}[]>();
  const examByBatch=new Map(logBatches.filter(row=>row.exam).map(row=>[String(row._id),String(row.exam)]));
  const oldStudents=logs.filter(log=>log.templateKey==='exam_result'&&log.student&& !examByBatch.has(String(log.batch))).map(log=>log.student!._id);
  const oldResults=oldStudents.length?await CenterExamResult.find({student:{$in:oldStudents}}).select('student exam').limit(500).lean<{student:mongoose.Types.ObjectId;exam:mongoose.Types.ObjectId}[]>():[];
  const possibleIds=[...new Set([...examByBatch.values(),...oldResults.map(row=>String(row.exam))])];
  const publishedExams=await CenterExam.find({_id:{$in:possibleIds},status:'published'}).select('_id name').lean<{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string}}[]>();
  const examNames=new Map(publishedExams.map(row=>[String(row._id),locale==='en'?row.name.en||row.name.bn:row.name.bn]));
  const publishedIds=new Set(publishedExams.map(row=>String(row._id)));
  const resultExamOptions=(log:LogRow):string[]=>{
    const direct=examByBatch.get(String(log.batch));
    if(direct)return publishedIds.has(direct)?[direct]:[];
    return [...new Set(oldResults.filter(row=>String(row.student)===String(log.student?._id)&&publishedIds.has(String(row.exam))).map(row=>String(row.exam)))];
  };
  const ts = await getTranslations("sms");
  const te = await getTranslations("exams");
  /* A stored enum value is data, but the operator reads a word: every status and every template name
     goes through the catalog, and a value this build does not know is shown as itself rather than as a
     key path (B.3: no raw "partial" or "payment_receipt" on a Bangla page). */
  const TEMPLATE_NAMES = ts.raw("templates") as Record<string, string>;
  const BATCH_STATUS_NAMES = ts.raw("batchStatuses") as Record<string, string>;
  const LOG_STATUS_NAMES = ts.raw("statuses") as Record<string, string>;
  const purposeLabel = (value: string): string =>
    TEMPLATE_NAMES[value] || value;
  const statusLabel = (names: Record<string, string>, value: string): string =>
    names[value] || value;
  /* A log row's `reason` is one of three things: why a recipient was skipped, why the provider could
     not be answered, or a provider code — and a code is left as itself. */
  const REASON_NAMES = ts.raw("reasons") as Record<string, string>;
  const SKIP_NAMES = ts.raw("skip") as Record<string, string>;
  const reasonLabel = (value: string): string =>
    REASON_NAMES[value] || SKIP_NAMES[value] || value;
  const language: "bn" | "en" = bn ? "bn" : "en";
  const currency = await (await getTranslations("common"))("currency");
  const cost = (value: number) =>
    `${currency}${formatNumber(Math.round(value * 100) / 100, digits)}`;
  /* This month's totals, as six tiles rather than six definition rows: they are a summary a person
     glances at, and the page's one `dl` belongs to the connection card that reads it aloud. */
  const monthTiles: [string, string][] = totals ? [
    [ts("page.sent"), formatNumber(totals.sent, digits)],
    [ts("page.failed"), formatNumber(totals.failed, digits)],
    [ts("page.queued"), formatNumber(totals.queued, digits)],
    [ts("page.skipped"), formatNumber(totals.skipped, digits)],
    [ts("page.segments"), formatNumber(totals.segments, digits)],
    [ts("page.cost"), cost(totals.cost)],
  ] : [];

  return (
    <div className="smx">
      <header className="smx-head">
        <h1 className="smx-title">{ts("page.sms")}</h1>
        <p className="smx-lede">{ts("page.lede")}</p>
      </header>

      <nav className="smx-nav" aria-label={ts("page.sections")} data-sms-tabs="">
        {allowedTabs.map((key) => (
          <Link key={key} href={`/admin/sms?tab=${key}`}
            aria-current={tab === key ? "page" : undefined} data-sms-tab={key}>
            {ts(`page.tab${key[0].toUpperCase()}${key.slice(1)}`)}
          </Link>
        ))}
      </nav>

      {tab === "send" && canWrite && <section className="smx-card" data-sms-card="send">
        <div className="smx-card-head">
          <h2>{ts("page.cardSend")}</h2>
          <p className="smx-help">{ts("page.cardSendNote")}</p>
        </div>
        <div className="smx-card-body">
          <div
            className="smx-credit"
            data-tone={balance.ok ? "good" : "warn"}
            data-sms-credit="">
            <span>{ts("page.creditLeft")}</span>
            <strong>
              {balance.ok
                ? formatNumber(balance.balance, digits)
                : ts("page.balanceUnreadable")}
            </strong>
            <small>{ts("page.creditNote")}</small>
          </div>

          {(!writeGate || !credentials.ok) && (
            <p className="smx-send-warning" role="status">
              {ts("page.sendingPaused")}{" "}
              {canConfigure && <Link href="/admin/sms?tab=settings">{ts("page.checkSettings")}</Link>}
            </p>
          )}

          <section className="smx-sec">
            <div className="smx-sec-head">
              <h2>{ts("page.month")}</h2>
            </div>
            <div className="smx-sec-body">
              <ul className="smx-tiles">
                {monthTiles.map(([label, value]) => (
                  <li key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </li>
                ))}
              </ul>
              <p className="smx-help">{ts("page.costNote")}</p>
            </div>
          </section>

          <section className="smx-sec">
            <div className="smx-sec-head">
              <h2>{ts("page.newMessage")}</h2>
            </div>
            <div className="smx-sec-body">
              <SmsNewMessage
                en={!bn}
                digits={digits}
                institutePhone={settings.institutePhone}
                classes={runningYearFirst(groups).map((group) => ({
                  id: String(group._id),
                  name: classNameYear((bn ? group.name.bn : group.name.en) || group.name.bn, group.academicYear, formatNumber(group.academicYear, digits)),
                }))}
                numberTemplates={templates.filter(row =>
                  (row.active || row.key === "custom") && numberTemplateFits(row.body,namedTemplateBlanks(row.body))
                )}
                templates={templates.filter(
                  (row) =>
                    (row.active || row.key === "custom") &&
                    classTemplateFits(templateVariablesOf(row.body)) && ![...row.body.matchAll(/\{(\w+)\}/g)].some(match=>!row.variables.includes(match[1])),
                )}
              />
            </div>
          </section>

        </div>
      </section>}

      {/* Filtered audit links from other screens open this view directly. */}
      {tab === "history" && <section className="smx-card" data-sms-card="history">
        <div className="smx-card-head">
          <h2>{ts("page.cardHistory")}</h2>
          <p className="smx-help">{ts("page.cardHistoryNote")}</p>
        </div>
        <div className="smx-card-body">
          <nav className="smx-subnav" aria-label={ts("page.historyViews")}>
            <Link href="/admin/sms?tab=history&view=messages" aria-current={historyView === "messages" ? "page" : undefined}>{ts("page.history")}</Link>
            <Link href="/admin/sms?tab=history&view=batches" aria-current={historyView === "batches" ? "page" : undefined}>{ts("page.batches")}</Link>
          </nav>
          {historyView === "messages" ? <section className="smx-sec">
            <div className="smx-sec-head">
              <h2>{ts("page.history")}</h2>
            </div>
            <div className="smx-sec-body">
              {/* Group 3: a batch of one send, opened from the exam that produced it. The list says so, and
                  offers the way back to every message. */}
              {batch && (
                <p className="smx-scope" data-sms-batch-filter>
                  {ts("page.batchFilter", {
                    count: formatNumber(batchTotal ?? logs.length, digits),
                  })}{" "}
                  <Link className="smx-link" href="/admin/sms?tab=history">
                    {ts("page.batchFilterClear")}
                  </Link>
                </p>
              )}
              <form method="get" className="smx-filter">
                <input type="hidden" name="tab" value="history" />
                {batch && <input type="hidden" name="batch" value={batch} />}
                <label className="smp-field">
                  <span>{ts("page.status")}</span>
                  <select name="status" defaultValue={status || ""}>
                    <option value="">{ts("page.all")}</option>
                    {STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {ts(`statuses.${value}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="smp-field">
                  <span>{ts("page.template")}</span>
                  <select name="template" defaultValue={template || ""}>
                    <option value="">{ts("page.all")}</option>
                    {templates.map((row) => (
                      <option key={row.key} value={row.key}>
                        {smsTemplateName(TEMPLATE_NAMES, row.name)}
                      </option>
                    ))}
                    <option value="test">{ts("page.test")}</option>
                  </select>
                </label>
                <label className="smp-field">
                  <span>{ts("page.search")}</span>
                  <input
                    name="q"
                    defaultValue={search}
                    maxLength={80}
                    placeholder={ts("page.searchPlaceholder")}
                  />
                </label>
                <button className="smp-btn smp-btn-primary">
                  {ts("page.filter")}
                </button>
              </form>
              {logs.length === 0 && (
                <p className="smx-empty">{ts("page.noRecords")}</p>
              )}
              {logs.length > 0 && (
                <p className="smx-help">{ts("page.costColumnNote")}</p>
              )}
              {logs.length > 0 && (
                <div className="smx-table-wrap">
                  <table className="smx-table">
                    <thead>
                      <tr>
                        <th>{ts("page.when")}</th>
                        <th>{ts("page.student")}</th>
                        <th>{ts("page.number")}</th>
                        <th>{ts("page.message")}</th>
                        <th>{ts("page.status")}</th>
                        <th>{ts("page.segmentsShort")}</th>
                        <th>{ts("page.cost")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.map((log) => (
                        <tr key={String(log._id)}>
                          <td data-label={ts("page.when")}>
                            <div>
                              {formatDate(
                                log.sentAt || log.createdAt,
                                digits,
                                language,
                              )}
                              <br />
                              <small>
                                {formatTime(
                                  log.sentAt || log.createdAt,
                                  digits,
                                  language,
                                )}
                              </small>
                            </div>
                          </td>
                          <td data-label={ts("page.student")}>
                            {log.student
                              ? `${log.student.name.bn} · ${log.student.studentId}`
                              : log.examParticipant?.name||"—"}
                            {log.examParticipant&&<small className="exam-only-badge">{te("guest.badge")}</small>}
                          </td>
                          <td data-label={ts("page.number")}>
                            {formatDigits(log.phone, digits)}
                          </td>
                          <td
                            className="smx-msg"
                            data-label={ts("page.message")}>
                            <div>
                              <span title={log.message}>
                                {log.message.slice(0, 90)}
                                {log.message.length > 90 ? "…" : ""}
                              </span>
                              {log.providerMessage && (
                                <small>{log.providerMessage}</small>
                              )}
                              {log.templateKey==='exam_result'&&['skipped','failed'].includes(log.status)&&<div className="smx-retry" data-result-retry={String(log._id)}>
                                {resultExamOptions(log).map(examId=><Link key={examId} className="admin-mini-button" href={`/admin/center-exams/${examId}?student=${log.examParticipant?._id||log.student?._id||''}`}>
                                  {ts('page.retryResult')} · {examNames.get(examId)||''}
                                </Link>)}
                                {!resultExamOptions(log).length&&<Link className="text-link" href="/admin/center-exams">{ts('page.findResult')}</Link>}
                              </div>}
                              {log.reason && (
                                <small>
                                  {ts("page.reason")}: {reasonLabel(log.reason)}
                                </small>
                              )}
                            </div>
                          </td>
                          <td data-label={ts("page.status")}>
                            <span
                              className="smx-badge"
                              data-status={log.status}>
                              {statusLabel(LOG_STATUS_NAMES, log.status)}
                            </span>
                          </td>
                          <td data-label={ts("page.segmentsShort")}>
                            {formatNumber(log.segments, digits)}
                          </td>
                          <td data-label={ts("page.cost")}>{cost(log.cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section> : <section className="smx-sec">
            <div className="smx-sec-head"><h2>{ts("page.batches")}</h2></div>
            <div className="smx-sec-body">

              {batches.length === 0 && (
                <p className="smx-empty">{ts("page.noBatches")}</p>
              )}
              {batches.length > 0 && (
                <div className="smx-table-wrap">
                  <table className="smx-table">
                    <thead>
                      <tr>
                        <th>{ts("page.when")}</th>
                        <th>{ts("page.purpose")}</th>
                        <th>{ts("page.status")}</th>
                        <th>{ts("page.recipients")}</th>
                        <th>{ts("page.sentFailed")}</th>
                        <th>{ts("page.cost")}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {batches.map((batch, index) => (
                        <Fragment key={String(batch._id)}>
                          {(index === 0 || formatDate(batches[index-1].createdAt,digits,language) !== formatDate(batch.createdAt,digits,language)) &&
                            <tr className="smx-day-group"><th scope="rowgroup" colSpan={7}>{formatDate(batch.createdAt,digits,language)}</th></tr>}
                        <tr>
                          <td data-label={ts("page.when")}>
                            <div>
                              {formatDate(batch.createdAt, digits, language)}
                              <br />
                              <small>
                                {formatTime(batch.createdAt, digits, language)}
                              </small>
                              {batch.quiet && (
                                <>
                                  <br />
                                  <small>{ts("page.queuedByQuietHours")}</small>
                                </>
                              )}
                              {batch.scheduledFor && (
                                <>
                                  <br />
                                  <small>
                                    {ts("page.scheduled")}:{" "}
                                    {formatTime(
                                      batch.scheduledFor,
                                      digits,
                                      language,
                                    )}
                                  </small>
                                </>
                              )}
                            </div>
                          </td>
                          <td data-label={ts("page.purpose")}>
                            <Link className="smx-link" href={`/admin/sms?batch=${String(batch._id)}`}>
                              {batch.topic ? `${batch.topic} · ` : ""}{purposeLabel(batch.templateKey || batch.purpose)}
                            </Link>
                          </td>
                          <td data-label={ts("page.status")}>
                            <span
                              className="smx-badge"
                              data-status={batch.status}>
                              {statusLabel(BATCH_STATUS_NAMES, batch.status)}
                            </span>
                          </td>
                          <td data-label={ts("page.recipients")}>
                            {formatNumber(batch.recipientCount, digits)}
                          </td>
                          <td data-label={ts("page.sentFailed")}>
                            {formatNumber(batch.sentCount, digits)} /{" "}
                            {formatNumber(batch.failedCount, digits)}
                            {batch.skippedCount > 0 && (
                              <small>
                                {" "}
                                · {formatNumber(
                                  batch.skippedCount,
                                  digits,
                                )}{" "}
                                {ts("page.skippedUnit")}
                              </small>
                            )}
                          </td>
                          <td data-label={ts("page.cost")}>
                            {cost(batch.estimatedCost)}
                          </td>
                          <td>
                            {canConfigure && batch.failedCount > 0 && (
                              <SmsRetryButton
                                locale={locale}
                                batchId={String(batch._id)}
                                failed={batch.failedCount}
                              />
                            )}
                          </td>
                        </tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

            </div>
          </section>}
          {(logPage > 1 || (historyView === "messages" ? hasNextLogPage : hasNextBatchPage)) && (
            <nav className="smx-pagination" aria-label={ts("page.pages")}>
              {logPage > 1 && <Link href={pageLink(logPage - 1)}>{ts("page.previous")}</Link>}
              <span>{ts("page.pageNumber", {count: formatNumber(logPage, digits)})}</span>
              {logPage < 10000 && (historyView === "messages" ? hasNextLogPage : hasNextBatchPage) &&
                <Link href={pageLink(logPage + 1)}>{ts("page.next")}</Link>}
            </nav>
          )}
        </div>
      </section>}

      {tab === "templates" && canWrite && canConfigure && <section className="smx-card" data-sms-card="templates">
        <div className="smx-card-head">
          <h2>{ts("page.templates")}</h2>
          <p className="smx-help">{ts("page.templatesNote")}</p>
        </div>
        <div className="smx-card-body">
          <section className="smx-sec">
            <div className="smx-sec-head">
              <h2>{ts("page.templates")}</h2>
            </div>
            <div className="smx-sec-body">
              <p className="smx-help">
                {ts("page.chipsNote")}{" "}
                <code>{[...SMS_VARIABLES].map((v) => `{${v}}`).join(" ")}</code>
              </p>
              <SmsTemplateCreate />
              <div className="smp-tpl-list">
                {templates.map((template) => (
                  <SmsTemplateEditor
                    key={template.key}
                    locale={locale}
                    template={template}
                  />
                ))}
              </div>
            </div>
          </section>

        </div>
      </section>}

      {tab === "settings" && canWrite && canConfigure && <section className="smx-card" data-sms-card="diagnostic">
        <div className="smx-card-head">
          <h2>{ts("page.cardDiagnostic")}</h2>
          <p className="smx-help">{ts("page.cardDiagnosticNote")}</p>
        </div>
        <div className="smx-card-body">
          <SmsAutoProblems digits={digits} />
          <section className="smx-sec">
            <div className="smx-sec-head">
              <h2>{ts("page.connection")}</h2>
            </div>
            <div className="smx-sec-body">
              <dl className="smx-defs">
                <div>
                  <dt>{ts("page.provider")}</dt>
                  <dd>
                    <code>{providerName}</code>{" "}
                    {providerName === "mock" && (
                      <span className="smx-badge">
                        {ts("page.mockSendsNothing")}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{ts("page.credentials")}</dt>
                  <dd>
                    {credentials.ok ? (
                      <span className="smx-badge smx-badge-ok">
                        {ts("page.configured")}
                      </span>
                    ) : (
                      <span className="smx-badge smx-badge-bad">
                        {ts("page.missing")}: {credentials.missing.join(", ")}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{ts("page.sendingGate")}</dt>
                  <dd>
                    {writeGate ? (
                      <span className="smx-badge smx-badge-ok">
                        {ts("page.gateOn")}
                      </span>
                    ) : (
                      <span className="smx-badge smx-badge-bad">
                        {ts("page.gateOff")}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{ts("page.balance")}</dt>
                  <dd>
                    {balance.ok
                      ? formatNumber(balance.balance, digits)
                      : ts("page.balanceUnreadable")}
                    {balance.ok === false && "code" in balance && balance.code
                      ? ` (${balance.code})`
                      : ""}
                  </dd>
                </div>
              </dl>
              <p className="smx-help">{ts("page.credentialsNote")}</p>
            </div>
          </section>

          <SmsTestForm locale={locale} ownPhone={me?.phone || ""} />
          <SmsSettingsForm
            locale={locale}
            settings={settings}
            providerName={providerName}
            balanceOk={balance.ok}
            balance={balance.ok ? balance.balance : null}
          />
        </div>
      </section>}

    </div>
  );
}
