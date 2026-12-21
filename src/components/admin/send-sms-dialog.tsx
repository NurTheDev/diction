"use client";

/**
 * SendSmsDialog (R2) — the ONE compose surface the spec asks for.
 *
 * Reused by every entry point (due list, student profile, the student list's bulk action, the payment
 * success screen, Visitors, Teacher CVs and the SMS page's "new message"). Each caller passes a
 * machine-readable source request plus the template catalog; nothing about who may be contacted is
 * decided here — that is sms-recipients.ts, reached only through /api/admin/sms/send.
 *
 * The four steps are the spec's four steps: recipients (skipped numbers with their reasons, the
 * guardian|student|both choice, one-message-per-phone for siblings), the message (template picker or
 * custom text with variable chips), a live preview of the first three messages with characters,
 * segments and cost against the balance, and finally ONE green send button followed by progress, a
 * result summary and "Retry failed".
 *
 * Double-clicking send cannot send twice: the button is disabled the moment it is clicked and the
 * same requestId travels with every call, which the batch's unique index enforces server-side.
 */

import { formatDigits, formatNumber } from "@/lib/admin/format";
import type { SmsSkipReason } from "@/lib/center/sms-recipients";
import { dailyLimitLine } from "@/lib/center/sms-staff";
import { SMS_VARIABLES, smsTemplateName } from "@/lib/center/sms-templates";
import {namedTemplateBlanks} from "@/lib/center/template-blanks";
import { AlertTriangle, CheckCircle2, Loader2, Send, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type SmsSendRequest = {
  source:
    | "dues"
    | "class"
    | "students"
    | "student"
    | "receipt"
    | "lead"
    | "leads"
    | "teacherCandidates"
    | "numbers"
    | "examResults"
    | "examIndividual";
  numbers?: string[];
  consent?: boolean;
  classGroup?: string;
  ids?: string[];
  id?: string;
  exam?: string;
  receipt?: {
    student: string;
    amount: number;
    month: string;
    receiptNo: string;
    dueDate?: string;
  };
};

export type SmsTemplateOption = {
  key: string;
  name: string;
  body: string;
  bodyEn?: string;
  active: boolean;
  edited: boolean;
};

export type SmsPreview = {
  phones: number;
  messages: number;
  pushCount: number;
  smsCount: number;
  pushConfigured: boolean;
  pushPhones: string[];
  smsPhones: string[];
  segments: number;
  cost: number;
  unitCost: number;
  balance: number | null;
  balanceOk: boolean;
  lowBalance: boolean;
  quiet: boolean;
  quietUntil: string;
  blocked: string | null;
  month: string;
  body: string;
  recipients: {
    phone: string;
    studentName: string;
    preview: string;
    segments: number;
    cost: number;
    channel?: string;
  }[];
  skipped: {
    reason: SmsSkipReason;
    labelKey: string;
    studentName: string;
    phone: string;
  }[];
  skippedCount: number;
  groupingRefused: { phone: string; reason: string }[];
  duplicates: { id: string; name: string }[];
};

export type SmsSendResult = {
  ok: boolean;
  blocked?: string;
  error?: string;
  message?: string;
  batchId?: string;
  status?: string;
  sent?: number;
  failed?: number;
  pushSent?: number;
  pushFailed?: number;
  pushCount?: number;
  skipped?: number;
  queued?: number;
  quietUntil?: string;
  monthTotals?: {
    sent: number;
    failed: number;
    skipped: number;
    queued: number;
    segments: number;
    cost: number;
  };
};

/** What /api/admin/sms/send returns: one shape for preview, send and retry. */
/** R3.11: the route also answers with the day's ceiling and, when it refuses, with the sentence to show. */
export type SmsCallResult = SmsSendResult & {
  preview?: SmsPreview;
  approval?: string;
  quote?: {count:number;segments:number;cost:number;approval:string};
  institutePhone?: string;
  className?: string;
  detail?: string;
  daily?: { limit: number; sent: number; remaining: number } | null;
  messageBn?: string;
  messageEn?: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  request: SmsSendRequest;
  templates: SmsTemplateOption[];
  title: string;
  defaultTemplateKey?: string;
  institutePhone?: string;
  en?: boolean;
  /** Called after a send or a retry succeeded, so the caller can refresh its own screen. */
  onSent?: () => void;
  /**
   * R3.11: the message is shown, not written. A staff sender gets the visitor thank-you word for word
   * — no textarea, no variable chips — and the server refuses any custom text from them anyway
   * (`smsSendPolicyRefusal`), so hiding the box is the same rule seen from the front.
   */
  lockedText?: boolean;
};

function newRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    return crypto.randomUUID();
  return "sms-0000-0000-0000-000000000000";
}

/** Segments follow the spec: 70 per Unicode message, 67 per part once it has to be split. */
export function segmentCount(text: string): number {
  const length = [...text].length;
  if (!length) return 0;
  return length <= 70 ? 1 : Math.ceil(length / 67);
}

export default function SendSmsDialog({
  open,
  onClose,
  request,
  templates,
  title,
  defaultTemplateKey = "due_reminder",
  institutePhone = "",
  en = false,
  onSent,
  lockedText = false,
}: Props) {
  const ts = useTranslations("sms");
  const digits: "bn" | "en" = en ? "en" : "bn";
  const tc = useTranslations("common");
  /* A default template's name is a catalog key; an operator's own name is a sentence. */
  const TEMPLATE_NAMES = ts.raw("templates") as Record<string, string>;
  /** A visitor send (R3.9): one number per lead, no fee chips, and no guardian/student choice to make. */
  const isLead = request.source === "lead" || request.source === "leads" || request.source === "numbers";
  const isExam = request.source === "examResults" || request.source === "examIndividual";
  const [step, setStep] = useState(1);
  const [templateKey, setTemplateKey] = useState(defaultTemplateKey);
  const [text, setText] = useState("");
  const [editedTemplate, setEditedTemplate] = useState(false);
  const [language, setLanguage] = useState<"bn" | "en">("bn");
  const [blanks, setBlanks] = useState<Record<string,string>>({});
  /** {subject} is the one variable no source can know: a notice topic, or the subject a teacher is needed for. */
  const [subject, setSubject] = useState("");
  const [target, setTarget] = useState<"guardian" | "student" | "both">(
    "guardian",
  );
  /**
   * A lead's only number is carried as its guardian number, so a visitor send is always a guardian send.
   * The picker does not offer the choice (there is no second number to choose), and the request does not
   * trust the state either: 'student' or 'both' against a lead would resolve to NOBODY, and a send that
   * quietly covers nobody is worse than a radio button that is not there.
   */
  const sendTarget = isLead ? "guardian" : target;
  const [groupSiblings, setGroupSiblings] = useState(true);
  const [force, setForce] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(false);
  const [showRecipients, setShowRecipients] = useState(false);
  const [rawPreview, setPreview] = useState<SmsPreview | null>(null);
  const [previewFor, setPreviewFor] = useState("");
  const [approval, setApproval] = useState("");
  /** R3.11: what today's ceiling leaves for this operator, reported by every preview. */
  const [daily, setDaily] = useState<{
    limit: number;
    sent: number;
    remaining: number;
  } | null>(null);
  const [rawPreviewError, setPreviewError] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [sending, setSending] = useState(false);
  /** R3.11: the whole answer, not just the send summary — a refusal can carry the sentence to show. */
  const [result, setResult] = useState<SmsCallResult | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryQuote, setRetryQuote] = useState<{count:number;segments:number;cost:number;approval:string}|null>(null);
  const [requestId, setRequestId] = useState("");
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const sendRef = useRef<HTMLButtonElement | null>(null);

  // A caller that rebuilds its request object on every render must not reset an open dialog, so the
  // reset keys on the serialized request rather than on object identity.
  const requestKey = useMemo(() => JSON.stringify(request), [request]);
  // Never show or send a preview from the previous template/text while a new
  // preview is still loading. A stale response must not overwrite the newest one.
  const previewKey = JSON.stringify([
    requestKey, requestId, templateKey, text, editedTemplate, subject, sendTarget, groupSiblings, skipDuplicates, language, blanks,
  ]);
  const latestPreviewKey = useRef(previewKey);
  latestPreviewKey.current = previewKey;
  const preview = previewFor === previewKey ? rawPreview : null;
  const previewError = previewFor === previewKey ? rawPreviewError : "";
  const requestRef = useRef(request);
  useEffect(() => {
    requestRef.current = request;
  }, [request, requestKey]);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setResult(null);
    setSending(false);
    setRetrying(false);
    setRetryQuote(null);
    setForce(false);
    setSkipDuplicates(false);
    setShowRecipients(false);
    setPreview(null);
    setPreviewFor("");
    setApproval("");
    setPreviewError("");
    setRequestId(newRequestId());
    setTemplateKey(defaultTemplateKey);
    setText("");
    setEditedTemplate(false);
    setLanguage("bn");
    setBlanks({});
    setSubject("");
  }, [open, requestKey, defaultTemplateKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !sending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, sending]);

  const call = useCallback(
    async (
      payload: Record<string, unknown>,
    ): Promise<{ status: number; data: SmsCallResult | null }> => {
      try {
        const response = await fetch("/api/admin/sms/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...requestRef.current, ...payload }),
        });
        const data = await response.json().catch(() => null);
        return {
          status: response.status,
          data: (data || null) as SmsCallResult | null,
        };
      } catch {
        return { status: 0, data: null };
      }
    },
    [],
  );

  const loadPreview = useCallback(async () => {
    if (!requestId) return;
    const key = previewKey;
    setLoadingPreview(true);
    // Preview the real message, including missing values. A made-up topic makes the recipient count
    // and cost look sendable even though the operator cannot send that message; step 1 should instead
    // explain which numbers are incomplete, while still allowing a move to step 2 to supply the topic.
    const { status, data } = await call({
      mode: "preview",
      requestId,
      templateKey,
      text,
      editedTemplate:isExam&&editedTemplate,
      subject: subject.trim(),
      target: sendTarget,
      groupSiblings,
      skipDuplicates,
      language,blanks,
    });
    if (latestPreviewKey.current !== key) return;
    setPreviewFor(key);
    setApproval(status && data?.ok ? data.approval || "" : "");
    if (status && data?.ok && data.preview) {
      setPreview(data.preview);
      setDaily(data.daily || null);
      setPreviewError("");
    } else {
      setPreview(data?.preview || null);
      setDaily(data?.daily || null);
      setPreviewError(
        String(
          (en ? data?.messageEn : data?.messageBn) ||
            data?.detail ||
            data?.error ||
            data?.blocked ||
            (status ? "UNAVAILABLE" : "NETWORK"),
        ),
      );
    }
    setLoadingPreview(false);
  }, [call, requestId, templateKey, text, editedTemplate, isExam, subject, sendTarget, groupSiblings, skipDuplicates, language, blanks, previewKey]);

  // Debounced, so typing a custom message does not fire a request per keystroke.
  useEffect(() => {
    if (!open || !requestId) return;
    const timer = setTimeout(
      () => {
        void loadPreview();
      },
      text ? 450 : 0,
    );
    return () => clearTimeout(timer);
  }, [open, requestId, loadPreview, text]);

  const skippedGroups = useMemo(() => {
    const items = preview?.skipped || [];
    const counts = new Map<
      SmsSkipReason,
      { labelKey: string; count: number }
    >();
    for (const item of items) {
      const found = counts.get(item.reason);
      if (found) found.count += 1;
      else counts.set(item.reason, { labelKey: item.labelKey, count: 1 });
    }
    return [...counts.entries()].map(([reason, value]) => ({
      reason,
      ...value,
    }));
  }, [preview]);

  if (!open) return null;

  // Shown on step 1, and again on step 3 when nobody is left: a template changed on step 2 can skip
  // everyone, and an empty preview with no reason reads as a rendering bug.
  const skippedList = !!skippedGroups.length && (
    <div className="sms-skipped" data-sms-skipped="">
      <strong>
        {ts("dialog.skippedCount", {
          count: formatNumber(preview?.skippedCount || 0, digits),
        })}
      </strong>
      <ul>
        {skippedGroups.map((item) => (
          <li key={item.reason}>
            {ts(item.labelKey)} —{" "}
            <span className="admin-help">
              {formatNumber(item.count, digits)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
  const activeTemplate =
    templates.find((item) => item.key === templateKey) || null;
  const body =
    (templateKey === "custom" || (isExam && editedTemplate))
      ? text
      : result?.ok
        ? ""
        : (language === "en" ? activeTemplate?.bodyEn : activeTemplate?.body) || preview?.body || "";
  const templateBlanks = templateKey === "custom" ? [] : namedTemplateBlanks(body);
  const missingBlank=templateBlanks.some(key=>!blanks[key]?.trim());
  const characters = [...(preview?.body || body)].length;
  const emptyMessage = (templateKey === "custom" || (isExam && editedTemplate)) && !text.trim();
  // Check the currently selected message, not the previous async preview: switching
  // from Notice to free text must not inherit Notice's {subject} requirement.
  const needsSubject = /\{subject\}/.test(body);
  const topicRequired = needsSubject;
  // A blocked plan is the server telling us the message would go out with a hole in it. The operator
  // gets the reason plus, for the two fixable ones, the field that fixes it.
  const planBlocked =
    preview?.blocked && preview.blocked !== "EMPTY_MESSAGE"
      ? preview.blocked
      : "";
  const hardError =
    previewError && !emptyMessage && previewError !== "EMPTY_MESSAGE"
      ? previewError
      : planBlocked.startsWith("UNRENDERED_VARIABLE")
        ? ts("dialog.missingValue", {
            name: planBlocked.slice(planBlocked.indexOf(":") + 1),
          })
        : planBlocked === "MISSING_INSTITUTE_PHONE"
          ? ts("dialog.noInstitutePhone")
          : planBlocked;
  const quietBlocked = !!preview?.quiet && !force && !!preview?.smsCount;
  const subjectMissing = topicRequired && !subject.trim();
  const canSend =
    !!preview &&
    preview.phones > 0 &&
    !hardError &&
    !emptyMessage &&
    !subjectMissing &&
    !missingBlank &&
    !preview.blocked &&
    !!approval &&
    (!preview.pushCount || preview.pushConfigured);

  const insertChip = (chip: string) => {
    const token = `{${chip}}`;
    const field = textRef.current;
    if (isExam) {
      const source = editedTemplate ? text : (language === "en" ? activeTemplate?.bodyEn : activeTemplate?.body) || "";
      const start = field?.selectionStart ?? source.length, end = field?.selectionEnd ?? source.length;
      setText(`${source.slice(0, start)}${token}${source.slice(end)}`);
      setEditedTemplate(true);
      requestAnimationFrame(() => { field?.focus(); field?.setSelectionRange(start + token.length, start + token.length); });
      return;
    }
    if (templateKey !== "custom") {
      setTemplateKey("custom");
      setText(token);
      return;
    }
    if (!field) {
      setText((value) => `${value}${token}`);
      return;
    }
    const start = field.selectionStart ?? text.length,
      end = field.selectionEnd ?? text.length;
    setText(`${text.slice(0, start)}${token}${text.slice(end)}`);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const send = async () => {
    if (sending || !requestId || !canSend) return;
    setSending(true);
    setResult(null);
    const { status, data } = await call({
      mode: "send",
      requestId,
      templateKey,
      text,
      editedTemplate:isExam&&editedTemplate,
      subject,
      target: sendTarget,
      groupSiblings,
      force,
      skipDuplicates,
      language,blanks,
      approval,
    });
    if (data && (data.ok || data.blocked)) setResult(data);
    else
      setResult({
        ok: false,
        error: String(
          data?.detail || data?.error || (status ? "UNAVAILABLE" : "NETWORK"),
        ),
        message:
          String((en ? data?.messageEn : data?.messageBn) || "") ||
          ts("dialog.couldSend"),
      });
    setSending(false);
    if (data?.blocked === "PREVIEW_CHANGED" || data?.blocked === "PUSH_UNCONFIGURED" || data?.blocked === "REQUEST_SPLIT_CHANGED") void loadPreview();
    if (data?.ok && data.status !== "queued" && (data.batchId || data.pushSent)) onSent?.();
    sendRef.current?.focus();
  };

  const retry = async () => {
    const batchId = result?.batchId || "";
    if (!batchId || retrying) return;
    setRetrying(true);
    if(!retryQuote){
      const {data}=await call({mode:"retry-quote",batchId});
      setRetryQuote(data?.ok && data.quote ? data.quote : null);
      setRetrying(false);
      return;
    }
    const { data } = await call({ mode: "retry", batchId,approval:retryQuote.approval });
    if (data?.ok)
      setResult((current) =>
        current
          ? {
              ...current,
              failed: data.failed ?? 0,
              sent: (current.sent || 0) + (data.sent || 0),
              status: data.failed ? "partial" : "done",
            }
          : current,
      );
    else
      setResult((current) =>
        current
          ? { ...current, error: String(data?.error || "UNAVAILABLE") }
          : current,
      );
    setRetrying(false);
    setRetryQuote(null);
    if (data?.ok && !data.failed) onSent?.();
  };

  return (
    <div
      className="sms-overlay"
      onClick={() => {
        if (!sending) onClose();
      }}>
      <div
        className="sms-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-sms-dialog=""
        onClick={(event) => event.stopPropagation()}>
        <header className="sms-head">
          <div>
            <h2>{title}</h2>
            <p className="admin-help">
              {ts("dialog.step")} {formatNumber(step, digits)} /{" "}
              {formatNumber(4, digits)} —{" "}
              {(ts.raw("steps") as string[])[step - 1]}
            </p>
          </div>
          <button
            type="button"
            className="admin-mini-button"
            onClick={onClose}
            disabled={sending}
            aria-label={ts("dialog.close")}>
            <X aria-hidden="true" size={14} />
          </button>
        </header>

        <ol className="sms-steps" aria-hidden="true">
          {[1, 2, 3, 4].map((item) => (
            <li
              key={item}
              data-active={item === step ? "true" : "false"}
              data-done={item < step ? "true" : "false"}>
              {formatNumber(item, digits)}
            </li>
          ))}
        </ol>

        {step === 1 && (
          <section className="sms-step" data-sms-step="1">
            <p className="admin-help" data-sms-summary="">
              {loadingPreview && !preview
                ? ts("dialog.countingRecipients")
                : preview
                  ? `${ts("dialog.total")} ${formatNumber(preview.phones, digits)} ${ts("dialog.numbers")} · ${formatNumber(preview.messages, digits)} ${ts("dialog.messages")} · ${formatNumber(preview.segments, digits)} ${ts("dialog.segments")}`
                  : ts("dialog.countingRecipients")}
            </p>
            {daily && (
              <p className="admin-help" data-sms-daily="">
                {dailyLimitLine(daily.limit, daily.remaining, en ? "en" : "bn")}
              </p>
            )}
            {hardError && (
              <p className="admin-feedback error" role="status">
                {hardError}
              </p>
            )}

            <fieldset className="admin-fieldset">
              <legend>
                {request.source === "numbers" ? ts("newMessage.numbers") : isLead ? ts("dialog.visitorNumber") : ts("dialog.whoReceives")}
              </legend>
              {/* A lead has one number, the first one written on the sheet — not a guardian's and a
                  student's. Offering the choice would offer two ways to reach nobody, so it is not
                  offered, and the send goes to that one number as a guardian message. */}
              {isLead ? (
                <p className="admin-help">{request.source === "numbers" ? ts("newMessage.enteredHelp") : ts("dialog.goesFirstNumber")}</p>
              ) : (
                (
                  [
                    ["guardian", ts("dialog.guardian")],
                    ["student", ts("dialog.student")],
                    ["both", ts("dialog.both")],
                  ] as const
                ).map(([value, label]) => (
                  <label className="admin-check" key={value}>
                    <input
                      type="radio"
                      name="smsTarget"
                      value={value}
                      checked={target === value}
                      onChange={() => setTarget(value)}
                    />
                    {label}
                  </label>
                ))
              )}
              {request.source !== "numbers" && <label className="admin-check">
                <input
                  type="checkbox"
                  name="smsGroupSiblings"
                  checked={groupSiblings}
                  onChange={(event) => setGroupSiblings(event.target.checked)}
                />
                {isLead
                  ? ts("dialog.oneMessagePer")
                  : ts("dialog.oneMessagePerPhone")}
              </label>}
            </fieldset>

            {!!preview?.duplicates.length && (
              <fieldset className="admin-fieldset" data-sms-duplicates="">
                <legend>{ts("dialog.sameTemplateAlready")}</legend>
                <p className="admin-help">
                  {preview.duplicates
                    .map((item) => item.name || item.id)
                    .join(", ")}
                </p>
                <label className="admin-check">
                  <input
                    type="checkbox"
                    name="smsSkipDuplicates"
                    checked={skipDuplicates}
                    onChange={(event) =>
                      setSkipDuplicates(event.target.checked)
                    }
                  />
                  {ts("dialog.skipThose")}
                </label>
              </fieldset>
            )}

            {skippedList}

            {!!preview?.groupingRefused.length && (
              <p className="admin-feedback" data-sms-grouping-refused="">
                {ts("dialog.siblings")}
              </p>
            )}

            <button
              type="button"
              className="admin-mini-button"
              onClick={() => setShowRecipients((value) => !value)}
              data-sms-recipients-toggle=""
              aria-expanded={showRecipients}>
              {showRecipients
                ? ts("dialog.hideList")
                : ts("dialog.showRecipientList")}
            </button>
            {showRecipients && (
              <div className="admin-table-wrap">
                {preview && preview.phones > preview.recipients.length && <p className="admin-help">{ts("newMessage.firstThree")}</p>}
                <table className="admin-table" data-sms-recipients="">
                  <thead>
                    <tr>
                      <th scope="col">{ts("dialog.student")}</th>
                      <th scope="col">{ts("dialog.phone")}</th>
                      <th scope="col">{ts("dialog.segmentsHeader")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(preview?.recipients || []).map((item) => (
                      <tr key={item.phone}>
                        <td>{item.studentName || "—"}</td>
                        <td dir="ltr">{formatDigits(item.phone, digits)}</td>
                        <td>{formatNumber(item.segments, digits)}</td>
                      </tr>
                    ))}
                    {!(preview?.recipients || []).length && (
                      <tr>
                        <td colSpan={3} className="admin-empty">
                          {ts("dialog.nobodyMessage")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {step === 2 && (
          <section className="sms-step" data-sms-step="2">
            <fieldset className="admin-fieldset">
              <legend>{ts("dialog.template")}</legend>
              {templates.map((item) => (
                <label className="admin-check" key={item.key}>
                  <input
                    type="radio"
                    name="smsTemplate"
                    value={item.key}
                    checked={templateKey === item.key}
                    onChange={() => {
                      if (isExam && item.key === templateKey) return;
                      setTemplateKey(item.key);
                      if (item.key !== "custom") {setText("");setEditedTemplate(false);}
                      setLanguage("bn");
                      setBlanks({});
                    }}
                  />
                  {smsTemplateName(TEMPLATE_NAMES, item.name)}
                  {item.edited ? ` · ${ts("dialog.edited")}` : ""}
                  {!item.active ? ` · ${ts("dialog.inactive")}` : ""}
                </label>
              ))}
            </fieldset>

            {!lockedText && activeTemplate?.bodyEn && templateKey !== "custom" && <fieldset className="admin-fieldset" data-template-language="">
              <legend>{ts("dialog.outgoingLanguage")}</legend>
              {(["bn","en"] as const).map(lang=><label className="admin-check" key={lang}>
                <input type="radio" name="smsLanguage" checked={language===lang} onChange={()=>setLanguage(lang)}/>
                {ts(lang==="bn"?"dialog.banglaLanguage":"dialog.englishLanguage")}
              </label>)}
            </fieldset>}
            {templateBlanks.map(key=><label className="sms-text-label" key={key} data-template-blank={key}>
              <span>{ts("dialog.fillBlank",{name:key})}</span>
              <input className="admin-input" value={blanks[key]||""} maxLength={120}
                onChange={event=>setBlanks(current=>({...current,[key]:event.target.value}))}/>
            </label>)}
            {/* R3.11: a staff sender reads the message, they do not write it — the thank-you, word for
                word, with no textarea and no chips to bend it into something else. */}
            {lockedText ? (
              <p className="admin-help" data-sms-locked="">
                {(language === "en" ? activeTemplate?.bodyEn : activeTemplate?.body) || ""}
              </p>
            ) : (
              <label className="sms-text-label" htmlFor="sms-custom-text">
                <span>{ts("dialog.message")}</span>
                <textarea
                  id="sms-custom-text"
                  className="admin-textarea"
                  name="smsText"
                  ref={textRef}
                  rows={templateKey === "custom" || isExam ? 6 : 3}
                  value={
                    templateKey === "custom" || (isExam && editedTemplate) ? text : (language === "en" ? activeTemplate?.bodyEn : activeTemplate?.body) || ""
                  }
                  onChange={(event) => {
                    if (isExam) {
                      setEditedTemplate(true);
                      setText(event.target.value);
                      return;
                    }
                    setTemplateKey("custom");
                    setLanguage("bn");
                    setBlanks({});
                    setText(event.target.value);
                  }}
                  placeholder={ts("dialog.writeHere")}
                />
              </label>
            )}
            {!lockedText && (
              <div className="sms-chips" data-sms-chips="">
                {SMS_VARIABLES.map((chip) => (
                  <button
                    type="button"
                    key={chip}
                    className="admin-mini-button"
                    data-sms-chip={chip}
                    onClick={() => insertChip(chip)}>
                    {`{${chip}}`}
                  </button>
                ))}
              </div>
            )}
            {(topicRequired || request.source === "numbers") && (
              <label className="sms-text-label" htmlFor="sms-subject">
                <span>
                  {ts(topicRequired ? "dialog.subjectValueSubject" : "dialog.optionalTopic")}
                </span>
                <input
                  id="sms-subject"
                  className="admin-input"
                  name="smsSubject"
                  value={subject}
                  maxLength={120}
                  onChange={(event) => setSubject(event.target.value)}
                  placeholder={ts("dialog.eGNotice")}
                />
              </label>
            )}
            {subjectMissing && (
              <p className="admin-help" role="status" data-sms-need-subject="">
                {ts("dialog.needSubject")}
              </p>
            )}
            {institutePhone && (
              <p className="admin-help">
                {ts("dialog.institutePhone")}:{" "}
                <span dir="ltr">{institutePhone}</span>
              </p>
            )}
          </section>
        )}

        {step === 3 && (
          <section className="sms-step" data-sms-step="3">
            <div className="sms-previews" data-sms-previews="">
              {(preview?.recipients || []).map((item) => (
                <article
                  className="sms-preview"
                  key={item.phone}
                  data-sms-preview="">
                  <header>
                    <strong>
                      {item.studentName || formatDigits(item.phone, digits)}
                    </strong>
                    <span dir="ltr">{formatDigits(item.phone, digits)}</span>
                  </header>
                  <p className="admin-cell-message" dir="auto">
                    {item.preview}
                  </p>
                  <footer className="admin-help">
                    {formatNumber(item.segments, digits)}{" "}
                    {ts("dialog.segments")} · {tc("currency")}
                    {formatDigits(item.cost.toFixed(2), digits)}
                  </footer>
                </article>
              ))}
              {!(preview?.recipients || []).length && (
                <>
                  <p className="admin-empty">{ts("dialog.thereNothingSend")}</p>
                  {skippedList}
                </>
              )}
            </div>

            <dl className="admin-defs" data-sms-figures="">
              <div>
                <dt>{ts("dialog.characters")}</dt>
                <dd data-sms-characters="">
                  {formatNumber(characters, digits)}
                </dd>
              </div>
              <div>
                <dt>{ts("dialog.messagesLabel")}</dt>
                <dd data-sms-messages="">
                  {formatNumber(preview?.messages ?? 0, digits)}
                </dd>
              </div>
              <div>
                <dt>{ts("dialog.segmentsLabel")}</dt>
                <dd data-sms-segments="">
                  {formatNumber(preview?.segments ?? 0, digits)}
                </dd>
              </div>
              <div>
                <dt>{ts("dialog.estimatedCost")}</dt>
                <dd data-sms-cost="">
                  {tc("currency")}
                  {formatDigits((preview?.cost ?? 0).toFixed(2), digits)}
                </dd>
              </div>
              <div>
                <dt>{ts("dialog.balance")}</dt>
                <dd data-sms-balance="">
                  {preview?.balanceOk
                    ? `${tc("currency")}${formatDigits((preview?.balance ?? 0).toFixed(2), digits)}`
                    : ts("dialog.unavailable")}
                </dd>
              </div>
            </dl>

            {preview && <div className="admin-feedback" data-delivery-split="" role="status">
              <strong>{ts("dialog.pushSplit", {count: formatNumber(preview.pushCount, digits)})}</strong> — {preview.pushPhones.join(", ") || ts("dialog.none")}<br/>
              <strong>{ts("dialog.smsSplit", {count: formatNumber(preview.smsCount, digits)})}</strong> — {preview.smsPhones.join(", ") || ts("dialog.none")}<br/>
              {ts("dialog.pushPrivacy")}
              {!!preview.pushCount && !preview.pushConfigured && <p className="admin-feedback error" role="alert">{ts("dialog.pushUnavailable")}</p>}
            </div>}
            {preview?.lowBalance && (
              <p
                className="admin-feedback error"
                role="status"
                data-sms-low-balance="">
                <AlertTriangle aria-hidden="true" size={14} />{" "}
                {ts("dialog.enoughBalanceSome")}
              </p>
            )}
            {preview?.quiet && (
              <p className="admin-feedback" role="status" data-sms-quiet="">
                {ts("dialog.quietHoursNow")} (
                {formatDigits(preview.quietUntil, digits)}) —{" "}
                {ts("dialog.sendingNowQueues")}
                <label className="admin-check">
                  <input
                    type="checkbox"
                    name="smsForce"
                    checked={force}
                    onChange={(event) => setForce(event.target.checked)}
                    data-sms-force=""
                  />
                  {ts("dialog.sendAnyway")}
                </label>
              </p>
            )}
          </section>
        )}

        {step === 4 && (
          <section className="sms-step" data-sms-step="4">
            {!result && (
              <>
                <p className="admin-help" data-sms-confirm="">
                  {ts("dialog.costLine", {
                    count: formatNumber(preview?.messages ?? 0, digits),
                    cost: formatDigits((preview?.cost ?? 0).toFixed(2), digits),
                  })}
                  {quietBlocked ? ` ${ts("dialog.queued")}` : ""}
                  {preview?.skippedCount
                    ? ` ${ts("dialog.skippedDot", { count: formatNumber(preview.skippedCount, digits) })}`
                    : ""}
                </p>
                <p className="admin-feedback" data-delivery-confirm="">
                  {ts("dialog.confirmSplit", {push:formatNumber(preview?.pushCount || 0,digits),sms:formatNumber(preview?.smsCount || 0,digits),cost:formatDigits((preview?.cost || 0).toFixed(2),digits)})}
                </p>
                {sending && (
                  <div
                    className="sms-progress"
                    data-sms-progress=""
                    role="status"
                    aria-live="polite">
                    <Loader2
                      aria-hidden="true"
                      size={15}
                      className="sms-spin"
                    />
                    <span>{ts("dialog.sending")}</span>
                    <div className="sms-bar">
                      <span />
                    </div>
                  </div>
                )}
              </>
            )}

            {result && (
              <div
                className="sms-result"
                data-sms-result=""
                role="status"
                aria-live="polite">
                {result.ok ? (
                  <CheckCircle2
                    aria-hidden="true"
                    size={16}
                    className="sms-ok"
                  />
                ) : (
                  <AlertTriangle
                    aria-hidden="true"
                    size={16}
                    className="sms-bad"
                  />
                )}
                <div>
                  <strong data-sms-result-title="">
                    {result.ok
                      ? result.status === "queued"
                        ? ts("dialog.resultQueued")
                        : result.status === "failed" ? ts("dialog.notSent")
                        : result.status === "existing"
                          ? ts("dialog.countedFromEarlier")
                          : ts("dialog.sent")
                      : ts("dialog.notSent")}
                  </strong>
                  <p className="admin-help" data-sms-result-text="">
                    {result.ok
                      ? result.status === "queued"
                        ? `${ts("dialog.goOutWhen")} (${formatDigits(result.quietUntil || "", digits)}) · ${ts("dialog.skipped")}: ${formatNumber(result.skipped ?? 0, digits)}`
                        : `${ts("dialog.pushDelivered", {count:formatNumber(result.pushSent ?? 0,digits)})} · ${ts("dialog.pushFailed", {count:formatNumber(result.pushFailed ?? 0,digits)})} · ${ts("dialog.smsDelivered", {count:formatNumber(result.sent ?? 0,digits)})} · ${ts("dialog.failed")}: ${formatNumber(result.failed ?? 0, digits)} · ${ts("dialog.skipped")}: ${formatNumber(result.skipped ?? 0, digits)}`
                      : // A sentence the server wrote for the operator outranks the code it filed the
                        // refusal under (R3.11): "DAILY_LIMIT" is a fact for a log, not an answer for a
                        // person who just pressed send and needs to know when they may press it again.
                        String(
                          (en ? result.messageEn : result.messageBn) ||
                            result.message ||
                            result.blocked ||
                            result.error ||
                            "UNAVAILABLE",
                        )}
                  </p>
                  {result.ok && result.monthTotals && (
                    <p className="admin-help" data-sms-month="">
                      {ts("dialog.month")}:{" "}
                      {formatNumber(result.monthTotals.sent, digits)}{" "}
                      {ts("dialog.monthSentUnit")} · {tc("currency")}
                      {formatDigits(result.monthTotals.cost.toFixed(2), digits)}
                    </p>
                  )}
                </div>
                {retryQuote && <p className="admin-feedback" data-sms-retry-quote>{ts("dialog.retryCostConfirm",{count:formatNumber(retryQuote.count,digits),segments:formatNumber(retryQuote.segments,digits),cost:formatDigits(retryQuote.cost.toFixed(2),digits)})}</p>}
                {result.ok && (result.failed ?? 0) > 0 && result.batchId && (
                  <button
                    type="button"
                    className="admin-mini-button"
                    onClick={() => void retry()}
                    disabled={retrying}
                    data-sms-retry="">
                    {retrying
                      ? ts("dialog.retrying")
                      : retryQuote ? ts("dialog.confirmRetry") : ts("dialog.reviewRetry")}
                  </button>
                )}
                {result.ok && result.status === "existing" && (
                  <p className="admin-help">{ts("dialog.sameRequestSent")}</p>
                )}
              </div>
            )}
          </section>
        )}

        <footer className="sms-foot">
          <button
            type="button"
            className="admin-mini-button"
            onClick={() => setStep((value) => Math.max(1, value - 1))}
            disabled={step === 1 || sending}
            data-sms-back="">
            {ts("dialog.back")}
          </button>
          {step < 4 ? (
            <button
              type="button"
              className="button button-navy"
              onClick={() => setStep((value) => Math.min(4, value + 1))}
              // A missing template variable is fixed on step 2. Let the operator reach that
              // editor from the recipient preview; still block review/send while unresolved.
              disabled={step === 1
                ? !preview && !!previewError
                : !!hardError || (step === 2 && (subjectMissing || emptyMessage || missingBlank))}
              data-sms-next="">
              {ts("dialog.next")}
            </button>
          ) : !result ? (
            <button
              type="button"
              ref={sendRef}
              className="button sms-send"
              onClick={() => void send()}
              disabled={!canSend || sending}
              data-sms-send="">
              {sending ? (
                <Loader2 aria-hidden="true" size={15} className="sms-spin" />
              ) : (
                <Send aria-hidden="true" size={15} />
              )}
              {/* A send in flight says it is sending rather than repeating how many it was asked to
                  send: the button is already disabled, and the word is what the operator reads. */}
              {sending
                ? ts("dialog.sending")
                : ts("dialog.confirmSend")}
            </button>
          ) : (
            <button
              type="button"
              className="button button-navy"
              onClick={onClose}
              data-sms-done="">
              {ts("dialog.done")}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
