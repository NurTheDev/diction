"use client";
/**
 * R3 · The Visitor import wizard on screen.
 *
 * One form, three server actions: the dry run, the commit with the owner's decisions, and the undo of
 * the latest batch. Between the dry run and the commit the owner answers two kinds of question — what
 * an unnamed column is, and whether a doubtful date takes its suggested fix — and both answers travel
 * back as the `decisions` JSON beside the same file, so the commit re-runs the very preview that is on
 * screen and writes exactly those rows.
 *
 * Nothing here chooses a language: every painted word is a `leads` catalog key, including the stored
 * doubt on each row (`flag.messageKey`), which is why the same preview reads Bangla on /bn and English
 * on /en. Numbers are printed in full, so they can be checked against the sheet.
 */
import {
  commitVisitorImport,
  previewVisitorImport,
  undoVisitorImport,
} from "@/actions/lead-import";
import type { LeadImportBatchRow } from "@/lib/leads/import-commit";
import {
  emptyLeadImportState,
  type LeadImportDecision,
  type LeadImportRow,
  type LeadImportState,
} from "@/lib/leads/import-preview";
import {
  LEAD_SHEET_FIELDS,
  LEAD_SHEET_FIELD_LABEL_KEYS,
} from "@/lib/leads/lead-columns";
import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { memo, useCallback, useRef, useState, useTransition } from "react";

export function LeadImportWizard({
  history,
}: {
  history: LeadImportBatchRow[];
}) {
  const t = useTranslations("leads"),
    ti = useTranslations("leads.import");
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<LeadImportState>(emptyLeadImportState());
  const [decisions, setDecisions] = useState<LeadImportDecision>({
    mapping: {},
    accept: {},
    skip: {},
  });
  const [undoReason, setUndoReason] = useState("");
  const [pending, start] = useTransition();

  const submit = (
    action: typeof previewVisitorImport,
    extra: (form: FormData) => void,
  ) => {
    const element = formRef.current;
    if (!element) return;
    const form = new FormData(element);
    extra(form);
    start(async () => {
      const next = await action(state, form);
      setState(next);
      if (next.result || next.undone) setDecisions(next.decisions);
      router.refresh();
    });
  };

  // Stable identities (functional updates only), so memoized rows are not re-rendered by a sibling's answer.
  const setMapping = useCallback(
    (key: string, value: string) =>
      setDecisions((old) => ({
        ...old,
        mapping: { ...old.mapping, [key]: value },
      })),
    [],
  );
  const setAccept = useCallback(
    (key: string, value: "accept" | "keep") =>
      setDecisions((old) => ({
        ...old,
        accept: { ...old.accept, [key]: value },
      })),
    [],
  );
  const setSkip = useCallback(
    (key: string, skipped: boolean) =>
      setDecisions((old) => {
        const skip = { ...old.skip };
        if (skipped) skip[key] = true;
        else delete skip[key];
        return { ...old, skip };
      }),
    [],
  );

  const preview = state.preview;
  // The preview on screen was computed before the owner answered anything, so the decisions still
  // open are counted here, off the rows and the answers beside them; the commit re-checks server-side.
  const undecided = preview
    ? preview.rows.filter(
        (row) => row.dateSuggested && !decisions.accept[row.key],
      ).length
    : 0;
  const latest = history.find((batch) => !batch.undoneAt);

  return (
    <div className="lead-import">
      <div className="admin-heading">
        <div>
          <h1>{ti("title")}</h1>
          <p>{ti("desc")}</p>
        </div>
      </div>
      <section className="admin-panel import-panel">
        <div className="admin-panel-body import-body">
          <form
            ref={formRef}
            className="import-form"
            onSubmit={(event) => event.preventDefault()}>
            <label className="admin-field import-drop">
              <span className="import-drop-label">
                <Upload size={18} aria-hidden="true" />
                {ti("fileLabel")}
              </span>
              <input
                type="file"
                name="file"
                accept=".xlsx,.xlsm,.csv,.txt"
                onChange={() =>
                  setState((old) => ({
                    ...old,
                    result: null,
                    undone: null,
                    errorKey: null,
                  }))
                }
              />
            </label>
            <div className="admin-row import-actions">
              <button
                type="button"
                className="admin-btn"
                disabled={pending}
                aria-busy={pending}
                onClick={() =>
                  submit(previewVisitorImport, (form) =>
                    form.set("decisions", "{}"),
                  )
                }>
                {pending ? ti("reading") : ti("previewButton")}
              </button>
              {preview && (
                <button
                  type="button"
                  className="admin-btn primary"
                  disabled={pending || !!undecided}
                  aria-busy={pending}
                  onClick={() =>
                    submit(commitVisitorImport, (form) => {
                      form.set("decisions", JSON.stringify(decisions));
                      form.set("hash", preview.hash);
                    })
                  }>
                  {pending ? ti("committing") : ti("commitButton")}
                </button>
              )}
            </div>
          </form>

          {state.errorKey && (
            <p role="alert" className="admin-feedback error">
              {t(state.errorKey, state.errorParams)}
            </p>
          )}
          {state.result && (
            <p role="status" className="admin-feedback ok">
              {ti("resultHead")} —{" "}
              {ti("resultLine", {
                batch: state.result.batch,
                created: String(state.result.created),
                matched: String(state.result.matched),
                skipped: String(state.result.skipped),
                blocked: String(state.result.blocked),
                siblings: String(state.result.siblings),
              })}
            </p>
          )}
          {state.undone && (
            <p role="status" className="admin-feedback ok">
              {ti("undoneLine", {
                batch: state.undone.batch,
                removed: String(state.undone.removed),
              })}
            </p>
          )}

          {preview && (
            <>
              <p className="admin-help import-counts">
                {ti("countsLine", {
                  total: String(preview.counts.total),
                  ready: String(preview.counts.ready),
                  decide: String(preview.counts.decide),
                  blocked: String(preview.counts.blocked),
                  matched: String(preview.counts.matched),
                  skipped: String(preview.counts.skipped),
                  siblings: String(preview.counts.siblings),
                })}
              </p>
              {preview.previousBatch && (
                <p role="status" className="admin-help import-previous">
                  {ti("previousBatch", { batch: preview.previousBatch })}
                </p>
              )}
              {preview.columns.some((col) => col.questionKey) && (
                <div className="admin-subpanel import-questions">
                  <h3>{ti("unmappedHead")}</h3>
                  <p className="admin-help">{ti("unmappedHelp")}</p>
                  <div className="import-question-grid">
                    {preview.columns
                      .filter((col) => col.questionKey)
                      .map((col) => (
                        <label className="admin-field" key={col.key}>
                          <span>
                            {t(col.questionKey as string, col.questionParams)}
                          </span>
                          <select
                            value={decisions.mapping[col.key] || ""}
                            onChange={(event) =>
                              setMapping(col.key, event.target.value)
                            }>
                            <option value="">{col.header || "—"}</option>
                            <option value="ignore">{ti("mapIgnore")}</option>
                            {LEAD_SHEET_FIELDS.map((field) => (
                              <option key={field} value={field}>
                                {t(LEAD_SHEET_FIELD_LABEL_KEYS[field])}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                  </div>
                </div>
              )}
              <div className="admin-table-wrap import-scroll">
                <table className="admin-table admin-responsive-table import-table">
                  <thead>
                    <tr>
                      <th>{ti("colRow")}</th>
                      <th>{ti("colName")}</th>
                      <th>{ti("colDate")}</th>
                      <th>{ti("colContact")}</th>
                      <th>{ti("colClass")}</th>
                      <th>{ti("colStatus")}</th>
                      <th className="import-skip-col">{ti("colSkip")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <WizardRow
                        key={row.key}
                        row={row}
                        choice={decisions.accept[row.key] || ""}
                        skipped={!!decisions.skip[row.key]}
                        setAccept={setAccept}
                        setSkip={setSkip}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="admin-subpanel import-history">
            <h3>{ti("historyHead")}</h3>
            {!history.length && <p className="admin-help">{ti("noBatches")}</p>}
            {history.map((batch) => (
              <div
                key={batch.batch}
                className={`import-batch${batch.undoneAt ? " is-undone" : ""}`}>
                <p>
                  {ti("batchLine", {
                    batch: batch.batch,
                    fileLabel: batch.fileLabel,
                    rows: String(batch.rows),
                    created: String(batch.created),
                    actor: batch.actorName,
                  })}
                  {batch.undoneAt
                    ? ` — ${ti("batchUndone", { reason: batch.undoReason })}`
                    : ""}
                </p>
              </div>
            ))}
            {latest && (
              <div className="admin-row import-undo">
                <label className="admin-field">
                  <span>{ti("undoReasonLabel")}</span>
                  <input
                    value={undoReason}
                    onChange={(event) => setUndoReason(event.target.value)}
                    maxLength={300}
                  />
                </label>
                <button
                  type="button"
                  className="admin-btn danger"
                  disabled={pending}
                  aria-busy={pending}
                  onClick={() =>
                    submit(undoVisitorImport, (form) => {
                      form.set("batch", latest.batch);
                      form.set("reason", undoReason);
                    })
                  }>
                  {ti("undoButton")}
                </button>
              </div>
            )}
            {latest && <p className="admin-help">{ti("undoNote")}</p>}
          </div>
        </div>
      </section>
    </div>
  );
}

/** One preview row. Memoized: it only re-renders when its own row or its own two answers change. */
const WizardRow = memo(function WizardRow({
  row,
  choice,
  skipped,
  setAccept,
  setSkip,
}: {
  row: LeadImportRow;
  choice: string;
  skipped: boolean;
  setAccept: (key: string, value: "accept" | "keep") => void;
  setSkip: (key: string, skipped: boolean) => void;
}) {
  const ti = useTranslations("leads.import"),
    t = useTranslations("leads");
  const needsDecision = !!row.dateSuggested && !choice;
  return (
    <tr
      data-status={row.status}
      className={`import-row${needsDecision ? " needs-decision" : ""}${skipped ? " is-skipped" : ""}`}>
      <td className="import-cell-row" data-label={ti("colRow")}>
        {row.sheet} · {row.row}
      </td>
      <td className="import-cell-name" data-label={ti("colName")}>{row.name || "—"}</td>
      <td data-label={ti("colDate")}><div>
        <span className="import-date">
          {row.dateRaw || "—"}
          {row.dateDay ? ` → ${row.dateDay}` : ""}
        </span>
        {row.dateSuggested && (
          <span className="admin-field-inline import-choices">
            <label className="import-choice">
              <input
                type="radio"
                name={`accept-${row.key}`}
                checked={choice === "accept"}
                onChange={() => setAccept(row.key, "accept")}
              />
              {ti("decideAccept", { suggested: row.dateSuggested })}
            </label>
            <label className="import-choice">
              <input
                type="radio"
                name={`accept-${row.key}`}
                checked={choice === "keep"}
                onChange={() => setAccept(row.key, "keep")}
              />
              {ti("decideKeep")}
            </label>
          </span>
        )}
      </div></td>
      <td className="import-cell-phone" data-label={ti("colContact")}>
        {row.phones.map((phone) => phone.normalized).join(", ") || "—"}
      </td>
      <td data-label={ti("colClass")}>
        {row.classLabel || "—"}
        {row.classGroup ? ` · ${row.classGroup}` : ""}
        {row.newSession ? " *" : ""}
      </td>
      <td data-label={ti("colStatus")}><div>
        <span className="import-status">
          {t(row.statusKey, row.statusParams)}
          {row.matchedLabel
            ? ` — ${ti("matchedNote", { lead: row.matchedLabel })}`
            : ""}
        </span>
        {row.flags.length > 0 && (
          <ul className="admin-flag-list import-flags">
            {row.flags.map((flag, index) => (
              <li key={index}>{t(flag.messageKey, flag.messageParams)}</li>
            ))}
          </ul>
        )}
      </div></td>
      <td className="import-skip-col" data-label={ti("colSkip")}>
        <input
          type="checkbox"
          aria-label={ti("skipLabel")}
          checked={skipped}
          onChange={(event) => setSkip(row.key, event.target.checked)}
        />
      </td>
    </tr>
  );
});
