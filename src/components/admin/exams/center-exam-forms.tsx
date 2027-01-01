"use client";
/**
 * R5 · Exams — the forms that shape an exam and publish it.
 *
 * One form body serves both create and edit, so an exam cannot be created with a field the edit form
 * does not have (the two drifting apart is how a centre ends up with exams it cannot correct). Three
 * details are load-bearing:
 *
 *   • **A request id makes the create replayable.** It is minted in the browser and posted with the
 *     shape; a double submit returns the same exam instead of a second one.
 *   • **The scale is a choice, not a textarea.** The owner picks a saved scale — the centre's one idea of
 *     what an A+ is worth — or types a one-off `min:label:point` list for this exam alone. The bands are
 *     snapshotted onto the exam either way, so a scale edited in December cannot rewrite a March result.
 *   • **Every word is a catalog key.** The type options used to be hardcoded English in a Bangla screen;
 *     they now come from `exams.typeLabels.*` like everything else on the page.
 */
import {
  createExamAction,
  publishExamAction,
  quotePublishSmsAction,
  saveGradingScaleAction,
  unpublishExamAction,
  updateExamAction,
} from "@/actions/center-exams";
import { Link } from "@/i18n/navigation";
import { formatNumber, type Digits } from "@/lib/admin/format";
import { monthNames, type MonthTable } from "@/lib/admin/months";
import {
  defaultScaleId,
  MARK_PRESETS,
  marksNumber,
  modelTestSubjectName,
  markBandsForTotal,
  passMarkFor,
  SPLIT_PRESETS,
  splitTotal,
  suggestExamName,
} from "@/lib/exams/exam-defaults";
import type { ExamState, PublishSmsQuote } from "@/lib/exams/exam-state";
import {
  DEFAULT_GRADING_RANGES,
  EXAM_TYPE_LABEL_KEYS,
  EXAM_TYPES,
  MAX_EXAM_SUBJECTS,
  type ExamType,
  type GradeRange,
} from "@/lib/exams/vocab";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { BanglaDate } from "@/components/admin/bangla-date";
import { showRecycleToast } from "@/components/admin/recycle-toast-host";
import { SubmitButton } from "@/components/admin/submit-button";
import {ResultSmsSample} from "./result-sms-sample";

const initial: ExamState = { status: "idle" };

/**
 * O1 · every write on the exam screens answers in the corner as well as in place.
 *
 * Each of these forms already paints its own sentence — "created", "saved", "published", and the reason
 * a write was refused — but a sentence under a button is easy to miss when the page has just re-read
 * itself, and a refusal that only re-renders a form leaves the operator guessing. So the same answer is
 * raised as the admin shell's own toast: success on the left of the screen's own vocabulary, failure in
 * red, both in the language being read.
 *
 * It is keyed on the state object rather than on the status string, because a second write answers `ok`
 * again and a string that does not change would never re-run anything: the toast from the first save
 * would be the last word the operator ever read.
 */
function useWriteToast(
  state: ExamState,
  ok: () => string,
  fail: () => string,
): void {
  useEffect(() => {
    if (state.status === "idle") return;
    showRecycleToast(
      state.status === "ok"
        ? { state: { status: "ok" }, success: ok(), error: "" }
        : { state: { status: "error" }, success: "", error: fail() },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}

/** A refusal painted in the reader's language: the action sends a catalog key and its params. */
export function ExamError({ state }: { state: ExamState }) {
  const t = useTranslations("exams");
  if (state.status !== "error" || !state.messageKey) return null;
  return (
    <p role="alert" className="exf-msg exf-msg-err" data-exam-error>
      {t("form.notSavedPrefix")}{" "}
      {t(state.messageKey, state.messageParams || {})}
    </p>
  );
}

export interface ClassOption {
  id: string;
  name: string;
}
export interface ScaleOption {
  id: string;
  name: string;
  ranges: GradeRange[];
  active: boolean;
}
export interface ExamShapeValue {
  id?: string;
  name: string;
  type: string;
  date: string;
  scaleName: string;
  classIds: string[];
  subjects: {
    name: string;
    full: number;
    pass: number;
    parts?: { name: string; marks: number }[];
  }[];
  bands: { min: number; label: string; point: number }[];
}

/** The scale a saved exam used, as ranges the form can show; an exam with no scale name is the default. */
function rangesOf(
  bands: { min: number; label: string; point: number }[],
): GradeRange[] {
  const sorted = [...bands].sort((a, b) => b.min - a.min);
  return sorted.map((band, index) => ({
    min: band.min,
    max: index === 0 ? 100 : sorted[index - 1].min - 1,
    grade: band.label,
    point: band.point,
  }));
}

const CUSTOM = "custom";

/** A component row's marks, in Latin digits whatever keyboard typed them, so the total can add up. */
function partSum(rows: { name: string; marks: string }[]): number {
  return rows.reduce((sum, row) => {
    const marks = Number(
      row.marks
        .replace(/[\u09e6-\u09ef]/g, (c) => String(c.charCodeAt(0) - 0x09e6))
        .trim(),
    );
    return sum + (Number.isFinite(marks) && marks >= 0 ? Math.round(marks) : 0);
  }, 0);
}

/**
 * The exam's shape: name, type, date, the classes it covers, its subjects and the scale it grades by.
 *
 * `mode` decides which action it posts to and which button it shows; everything else is the same form,
 * because the two must never disagree about what an exam is made of.
 */
type SubjectRow = {
  name: string;
  full: string;
  pass: string;
  passEdited: boolean;
};

export function ExamShapeForm(props: {
  mode: "create" | "edit";
  groups: ClassOption[];
  scales: ScaleOption[];
  value: ExamShapeValue;
  digits: Digits;
  /** UX-D: a class filter (or class hub) can pre-check the class the exam belongs to. */
  presetClassId?: string;
  /** The subjects on the group list: one press each, spelled exactly as the list has them. */
  subjectNames?: string[];
}) {
  /* Remounting on "Create another" clears every controlled field, chip and checkbox at once. */
  const [epoch, setEpoch] = useState(0);
  return (
    <ExamShapeFormBody
      key={epoch}
      {...props}
      onReset={() => setEpoch((n) => n + 1)}
    />
  );
}

function ExamShapeFormBody({
  mode,
  groups,
  scales,
  value,
  digits,
  presetClassId,
  subjectNames,
  onReset,
}: {
  mode: "create" | "edit";
  groups: ClassOption[];
  scales: ScaleOption[];
  value: ExamShapeValue;
  digits: Digits;
  presetClassId?: string;
  subjectNames?: string[];
  onReset: () => void;
}) {
  const t = useTranslations("exams");
  const common = useTranslations("common");
  const pagesT = useTranslations("pages");
  const months = monthNames(common.raw("months") as MonthTable);
  const action = mode === "create" ? createExamAction : updateExamAction;
  const [state, submit, pending] = useActionState(action, initial);
  const [requestId, setRequestId] = useState("");

  const initialType = (EXAM_TYPES as readonly string[]).includes(value.type)
    ? (value.type as ExamType)
    : "monthly";
  const [examType, setExamType] = useState<ExamType>(initialType);
  const [examDate, setExamDate] = useState(value.date || "");
  const suggestionFor = (type: ExamType, iso: string) =>
    suggestExamName(
      t(EXAM_TYPE_LABEL_KEYS[type]),
      iso,
      months,
      /^\d{4}/.test(iso) ? formatNumber(Number(iso.slice(0, 4)), digits) : undefined,
    );
  const [nameEdited, setNameEdited] = useState(!!value.name);

  const [rows, setRows] = useState<SubjectRow[]>(() =>
    Array.from({ length: Math.max(1, value.subjects.length) }, (_, i) => ({
      name: value.subjects[i]?.name || "",
      full: value.subjects[i] ? String(value.subjects[i].full) : "",
      pass: value.subjects[i] ? String(value.subjects[i].pass) : "",
      passEdited: !!value.subjects[i],
    })),
  );
  // An untouched suggestion follows subject, type and date. A saved or typed name never changes.
  const [name, setName] = useState(value.name || "");
  const suggestedName=modelTestSubjectName(suggestionFor(examType,examDate),examType,rows.map(row=>row.name));
  const shownName=mode === "create" && !nameEdited ? suggestedName : name;
  /* Group 3: a subject's components, as typed rows. They live in client state so the total can add
     itself up while the creator types, and they travel as positional form fields like the subjects. */
  const [parts, setParts] = useState<
    Record<number, { name: string; marks: string }[]>
  >(() =>
    Object.fromEntries(
      value.subjects.map((subject, index) => [
        index,
        (subject.parts || []).map((part) => ({
          name: part.name,
          marks: String(part.marks),
        })),
      ]),
    ),
  );
  const partRows = (index: number) => parts[index] || [];
  const setPart = (
    index: number,
    slot: number,
    next: { name?: string; marks?: string },
  ) =>
    setParts((old) => {
      const list = [...(old[index] || [])];
      list[slot] = { ...list[slot], ...next };
      return { ...old, [index]: list };
    });
  const addPart = (index: number) =>
    setParts((old) => ({
      ...old,
      [index]: [...(old[index] || []), { name: "", marks: "" }],
    }));
  const dropPart = (index: number, slot: number) =>
    setParts((old) => ({
      ...old,
      [index]: (old[index] || []).filter((_, i) => i !== slot),
    }));

  const savedScale = scales.find((scale) => scale.name === value.scaleName);
  const [scaleChoice, setScaleChoice] = useState(() =>
    savedScale
      ? savedScale.id
      : value.bands.length
        ? CUSTOM
        : defaultScaleId(scales),
  );
  const [classIds, setClassIds] = useState<string[]>(() =>
    value.classIds.length
      ? value.classIds
      : presetClassId && groups.some((g) => g.id === presetClassId)
        ? [presetClassId]
        : [],
  );
  useEffect(() => {
    if (mode === "create") setRequestId(crypto.randomUUID());
  }, [mode]);
  useWriteToast(
    state,
    () => (mode === "create" ? t("form.created") : t("form.saved")),
    () => common("saveFailed"),
  );

  const updateRow = (index: number, patch: Partial<SubjectRow>) =>
    setRows((list) =>
      list.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );

  const onFullChange = (index: number, raw: string) => {
    const row = rows[index];
    const full = marksNumber(raw);
    updateRow(index, {
      full: raw,
      ...(row.passEdited
        ? {}
        : { pass: full > 0 ? String(passMarkFor(full)) : "" }),
    });
  };

  const applyMarksPreset = (index: number, full: number, pass: number) => {
    /* Switching back to a single total clears any component split so two totals never disagree. */
    setParts((old) => ({ ...old, [index]: [] }));
    updateRow(index, {
      full: String(full),
      pass: String(pass),
      passEdited: false,
    });
  };

  const applySplitPreset = (
    index: number,
    written: number,
    mcq: number,
  ) => {
    const { full, pass } = splitTotal(written, mcq);
    setParts((old) => ({
      ...old,
      [index]: [
        { name: t("form.partWritten"), marks: String(written) },
        { name: t("form.partMcq"), marks: String(mcq) },
      ],
    }));
    updateRow(index, {
      full: String(full),
      pass: String(pass),
      passEdited: false,
    });
  };

  /* Subject names already in the centre's public catalog ("other" is a fallback, not a subject chip). */
  const subjectPresets = subjectNames || (
    (pagesT.raw("subjects") as string[] | undefined) || []
  ).slice(0, 4);
  const pickSubject = (subjectName: string) => {
    const emptyIndex = rows.findIndex((row) => !row.name.trim());
    if (emptyIndex >= 0) {
      updateRow(emptyIndex, { name: subjectName });
      if (!rows[emptyIndex].full) applyMarksPreset(emptyIndex, 100, 33);
      else updateRow(emptyIndex, { name: subjectName });
    } else if (rows.length < MAX_EXAM_SUBJECTS) {
      setRows((list) => [
        ...list,
        { name: subjectName, full: "100", pass: "33", passEdited: false },
      ]);
    }
  };

  const typed = scaleChoice === CUSTOM;
  const [bandsText, setBandsText] = useState(() =>
    (value.bands.length
      ? value.bands
      : DEFAULT_GRADING_RANGES.map((range) => ({
          min: range.min,
          label: range.grade,
          point: range.point,
        })))
      .map((band) => `${band.min}:${band.label}:${band.point}`)
      .join("\n"),
  );
  const customBands = typed
    ? bandsText.split("\n").filter((line) => line.trim()).map((line) => {
        const [floor, grade, point] = line.split(":");
        const latin = (raw: string) => raw.replace(/[\u09e6-\u09ef]/g,
          (c) => String(c.charCodeAt(0) - 0x09e6)).trim();
        return {
          min: Number(latin(floor)),
          label: grade?.trim() || "",
          point: Number(latin(point || "0")),
        };
      })
    : [];
  const customValid = customBands.length >= 2 &&
    customBands.some((band) => band.min === 0) &&
    customBands.every((band) =>
      Number.isInteger(band.min) && band.min >= 0 && band.min <= 100 && !!band.label &&
      Number.isFinite(band.point) && band.point >= 0 && band.point <= 5) &&
    new Set(customBands.map((band) => band.min)).size === customBands.length &&
    new Set(customBands.map((band) => band.label)).size === customBands.length;
  const preview = typed
    ? customValid ? rangesOf(customBands) : []
    : scales.find((scale) => scale.id === scaleChoice)?.ranges || DEFAULT_GRADING_RANGES;
  // A component split replaces its subject's full mark; the preview must follow the very same sum
  // the form submits. A second subject adds to the exam total, not to any one subject's pass rule.
  const examFull = rows.reduce((sum, row, index) =>
    sum + (partRows(index).length ? partSum(partRows(index)) : marksNumber(row.full)), 0);
  const markBands = markBandsForTotal(examFull, preview);
  const ready = (mode === "edit" || !!requestId) && classIds.length > 0;
  const subjectsReady=rows.every((row,index)=>!!row.name.trim() && !!row.pass.trim() &&
    (partRows(index).length
      ? partRows(index).every(part=>!!part.name.trim()&&marksNumber(part.marks)>0)
      : marksNumber(row.full)>0));
  const steps=[
    {id:'exam-basics',label:t('form.stepBasics'),done:!!shownName.trim()&&!!examDate},
    {id:'exam-classes',label:t('form.stepClasses'),done:classIds.length>0},
    {id:'exam-subjects',label:t('form.stepSubjects'),done:subjectsReady},
    {id:'exam-grading',label:t('form.stepGrading'),done:subjectsReady&&examFull>0&&!!preview.length},
  ];

  return (
    <form action={submit} className="exf" data-exam-form={mode}>
      {mode === "edit" && value.id && (
        <input type="hidden" name="exam" value={value.id} />
      )}
      {mode === "create" && (
        <input name="requestId" type="hidden" value={requestId} />
      )}

      {mode === "create" && <nav className="exf-steps" aria-label={t('form.stepsLabel')} data-exam-steps>
        {steps.map((step,index)=><a key={step.id} href={`#${step.id}`}
          className="exf-step" data-step-complete={step.done}>
          <span className="exf-step-number" aria-hidden="true">{formatNumber(index+1,digits)}</span>
          <span>{step.label}</span>
          {step.done&&<span className="exf-step-check" aria-label={t('form.stepComplete')}>✓</span>}
        </a>)}
      </nav>}

      {/* Basics */}
      <section className="exf-card" id="exam-basics" data-exam-step="basics">
        <div className="exf-section-head"><span className="exf-section-number" aria-hidden="true">{formatNumber(1,digits)}</span>
          <div><h2>{t('form.stepBasics')}</h2><p>{t('form.basicsHint')}</p></div></div>
        <div className="exf-grid">
          <label className="exf-field exf-span2">
            <span className="exf-label">{t("form.nameLabel")}</span>
            <input
              name="name"
              maxLength={120}
              required
              autoFocus={mode === "create"}
              value={shownName}
              onChange={(event) => {
                setName(event.target.value);
                setNameEdited(true);
              }}
            />
            {!nameEdited && mode === "create" && (
              <small className="exf-hint-inline">
                {t("form.suggestedNameHint")}
              </small>
            )}
          </label>
          <label className="exf-field">
            <span className="exf-label">{t("form.dateLabel")}</span>
            <BanglaDate
              name="date"
              required
              value={examDate}
              onChange={(iso) => {
                setExamDate(iso);
              }}
            />
          </label>
          <label className="exf-field">
            <span className="exf-label">{t("form.typeLabel")}</span>
            <select
              name="type"
              value={examType}
              onChange={(event) => {
                const next = event.target.value as ExamType;
                setExamType(next);
              }}>
              {EXAM_TYPES.map((type) => (
                <option value={type} key={type}>
                  {t(`typeLabels.${type}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* Classes */}
      <fieldset className="exf-card" id="exam-classes" data-exam-classes data-exam-step="classes">
        <legend className="exf-legend"><span className="exf-section-number" aria-hidden="true">{formatNumber(2,digits)}</span>{t("form.classLabel")}</legend>
        <p className="exf-help">{t("form.classHelp")}</p>
        <p className="exf-selection" aria-live="polite" data-exam-class-count>{classIds.length
          ? t('form.classesSelected',{count:formatNumber(classIds.length,digits)})
          : t('form.classesNeeded')}</p>
        <div className="exf-chips">
          {groups.map((group) => (
            <label className="exf-chip" key={group.id}>
              <input
                type="checkbox"
                name="classId"
                value={group.id}
                checked={classIds.includes(group.id)}
                onChange={(event) =>
                  setClassIds((list) =>
                    event.target.checked
                      ? [...list, group.id]
                      : list.filter((id) => id !== group.id),
                  )
                }
              />
              <span>{group.name}</span>
            </label>
          ))}
        </div>
        {!groups.length && (
          <p className="exf-msg exf-msg-err">{t("form.noClasses")}</p>
        )}
      </fieldset>

      {/* Subjects */}
      <fieldset className="exf-card" id="exam-subjects" data-exam-step="subjects">
        <legend className="exf-legend"><span className="exf-section-number" aria-hidden="true">{formatNumber(3,digits)}</span>{t("form.subjectsLegend")}</legend>
        <p className="exf-help">{t('form.subjectsHint')}</p>
        <p className="exf-help">{t('groups.formHint')}</p>
        {mode === "create" && subjectPresets.length > 0 && (
          <div className="exf-presets" role="group" aria-label={t("form.quickSubjectsLabel")}>
            <span className="exf-presets-label">{t("form.quickSubjectsLabel")}</span>
            {subjectPresets.map((subjectName) => (
              <button
                type="button"
                key={subjectName}
                className="exf-preset-chip"
                onClick={() => pickSubject(subjectName)}>
                + {subjectName}
              </button>
            ))}
          </div>
        )}
        {rows.map((row, index) => (
          <div className="exf-subject" key={index} data-exam-subject-card={index}>
            <div className="exf-subject-title"><span className="exf-subject-index">{formatNumber(index+1,digits)}</span>
              <strong>{row.name.trim()||t('form.subjectUntitled',{number:formatNumber(index+1,digits)})}</strong></div>
            <div className="exf-grid3">
              <label className="exf-field">
                <span className="exf-label">
                  {t("form.subjectLabel")} {formatNumber(index + 1, digits)}
                </span>
                <input
                  name={`subject-${index}`}
                  required
                  maxLength={100}
                  value={row.name}
                  onChange={(event) =>
                    updateRow(index, { name: event.target.value })
                  }
                />
              </label>
              {partRows(index).length > 0 ? (
                /* With components, the total is their sum and says so: a read-only field that adds itself up
                   in front of the creator, rather than a second number they have to keep agreeing with. */
                <label className="exf-field">
                  <span className="exf-label">{t("form.fullLabel")}</span>
                  <input
                    name={`full-${index}`}
                    inputMode="numeric"
                    required
                    readOnly
                    value={formatNumber(partSum(partRows(index)), digits)}
                    data-part-total={index}
                  />
                </label>
              ) : (
                <label className="exf-field">
                  <span className="exf-label">{t("form.fullLabel")}</span>
                  <input
                    name={`full-${index}`}
                    inputMode="numeric"
                    required
                    value={row.full}
                    onChange={(event) =>
                      onFullChange(index, event.target.value)
                    }
                  />
                </label>
              )}
              <label className="exf-field">
                <span className="exf-label">{t("form.passLabel")}</span>
                <input
                  name={`pass-${index}`}
                  inputMode="numeric"
                  required
                  value={row.pass}
                  onChange={(event) =>
                    updateRow(index, {
                      pass: event.target.value,
                      passEdited: true,
                    })
                  }
                />
              </label>
            </div>

            {mode === "create" && (
              <div className="exf-presets exf-presets-marks">
                <span className="exf-presets-label">{t("form.presetMarksLabel")}</span>
                {MARK_PRESETS.map((preset) => (
                  <button
                    type="button"
                    key={preset.full}
                    className="exf-preset-chip"
                    onClick={() =>
                      applyMarksPreset(index, preset.full, preset.pass)
                    }>
                    {formatNumber(preset.full, digits)} / {formatNumber(preset.pass, digits)}
                  </button>
                ))}
                <span className="exf-presets-label exf-presets-split">
                  {t("form.splitPresetLabel")}
                </span>
                {SPLIT_PRESETS.map((preset) => (
                  <button
                    type="button"
                    key={`${preset.written}-${preset.mcq}`}
                    className="exf-preset-chip exf-preset-split"
                    onClick={() =>
                      applySplitPreset(index, preset.written, preset.mcq)
                    }>
                    {t("form.partWritten")} {formatNumber(preset.written, digits)} +{" "}
                    {t("form.partMcq")} {formatNumber(preset.mcq, digits)}
                  </button>
                ))}
              </div>
            )}

            <div className="exf-parts" data-exam-parts={index}>
              <p className="exf-help">{t("form.partsHelp")}</p>
              {partRows(index).map((part, slot) => (
                <div
                  className="exf-part"
                  key={slot}
                  data-part-row={`${index}-${slot}`}>
                  <label className="exf-field">
                    <span className="exf-label">{t("form.partName")}</span>
                    <input
                      name={`part-${index}-${slot}-name`}
                      maxLength={100}
                      value={part.name}
                      onChange={(event) =>
                        setPart(index, slot, { name: event.target.value })
                      }
                    />
                  </label>
                  <label className="exf-field">
                    <span className="exf-label">{t("form.partMarks")}</span>
                    <input
                      inputMode="numeric"
                      name={`part-${index}-${slot}-marks`}
                      value={part.marks}
                      onChange={(event) =>
                        setPart(index, slot, { marks: event.target.value })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="exf-mini exf-mini-danger"
                    onClick={() => dropPart(index, slot)}>
                    {t("form.partRemove")}
                  </button>
                </div>
              ))}
              <div className="exf-row">
                <button
                  type="button"
                  className="exf-mini exf-mini-add"
                  data-part-add={index}
                  disabled={partRows(index).length >= 8}
                  onClick={() => addPart(index)}>
                  {t("form.addPart")}
                </button>
              </div>
            </div>
          </div>
        ))}

        <div className="exf-row">
          <button
            type="button"
            className="exf-mini exf-mini-add"
            disabled={rows.length >= MAX_EXAM_SUBJECTS}
            onClick={() =>
              setRows((list) => [
                ...list,
                { name: "", full: "", pass: "", passEdited: false },
              ])
            }>
            {t("form.addSubject")}
          </button>
          {rows.length > 1 && (
            <button
              type="button"
              className="exf-mini exf-mini-danger"
              onClick={() => setRows((list) => list.slice(0, -1))}>
              {t("form.removeLast")}
            </button>
          )}
        </div>
        {mode === "edit" && (
          <p className="exf-help">{t("form.subjectsLockedHelp")}</p>
        )}
      </fieldset>

      {/* Scale */}
      <section className="exf-card" id="exam-grading" data-exam-step="grading">
        <div className="exf-section-head"><span className="exf-section-number" aria-hidden="true">{formatNumber(4,digits)}</span>
          <div><h2>{t('form.stepGrading')}</h2><p>{t('form.gradingHint')}</p></div></div>
        <label className="exf-field">
          <span className="exf-label">{t("form.scaleLabel")}</span>
          <select
            name="scaleId"
            value={scaleChoice}
            onChange={(event) => setScaleChoice(event.target.value)}
            data-exam-scale>
            <option value="">{t("form.scaleDefault")}</option>
            {scales.map((scale) => (
              <option value={scale.id} key={scale.id}>
                {scale.name}
                {scale.active ? ` · ${t("form.scaleActive")}` : ""}
              </option>
            ))}
            <option value={CUSTOM}>{t("form.scaleCustom")}</option>
          </select>
        </label>

        {preview.length > 0 && (
          <>
            <p className="exf-scale-summary" aria-live="polite" data-exam-full-marks>
            {examFull ? t("form.totalMarks", { total: formatNumber(examFull, digits) }) : t("form.totalPending")}
          </p>
          <details className="exf-grade-details" data-exam-grade-details>
            <summary>{t('form.gradeDetailsToggle')}<span aria-hidden="true">⌄</span></summary>
            <div className="exf-grade-content">
            <p className="exf-help">{t("form.gradeExplainer")}</p>
          <div className="exf-scroll">
            <table className="exf-table" data-scale-preview>
              <caption>{t("form.scalePreview")}</caption>
              <thead>
                <tr>
                  <th>{t("scale.col.grade")}</th>
                  <th>{t("form.percentFrom")}</th>
                  <th>{t("form.percentTo")}</th>
                  <th>{t("form.marksBand")}</th>
                  <th>{t("scale.col.point")}</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((range, index) => (
                  <tr key={range.grade}>
                    <td>{range.grade}</td>
                    <td>{formatNumber(range.min, digits)}</td>
                    <td>{formatNumber(range.max, digits)}</td>
                    <td data-exam-mark-band={range.grade}>
                      {markBands && markBands[index].from <= markBands[index].to
                        ? t("form.marksRange", {
                            from: formatNumber(markBands[index].from, digits),
                            to: formatNumber(markBands[index].to, digits),
                          })
                        : t("form.noReachableMarks")}
                    </td>
                    <td>{formatNumber(range.point, digits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <p className="exf-help">{t("form.passOverrides")}</p>
            <p className="exf-help">{t("form.noReachableHelp")}</p>
            </div>
          </details>
          </>
        )}

        {typed && (
          <>
            <label className="exf-field">
              <span className="exf-label">{t("form.bandsLabel")}</span>
              <textarea
                name="bands"
                rows={8}
                required
                value={bandsText}
                onChange={(event) => setBandsText(event.target.value)}
              />
            </label>
            <p className="exf-help">{t("form.bandsHelp")}</p>
            {!customValid && <p className="exf-help">{t("form.customPreviewPending")}</p>}
            <label className="exf-field">
              <span className="exf-label">{t("form.scaleNameLabel")}</span>
              <input
                name="scaleName"
                maxLength={80}
                defaultValue={
                  value.scaleName === "default" ? "" : value.scaleName
                }
              />
            </label>
          </>
        )}
      </section>

      <div className="exf-review" data-exam-review>
        <strong>{t('form.reviewHeading')}</strong>
        <p>{t('form.reviewSummary',{classes:formatNumber(classIds.length,digits),
          subjects:formatNumber(rows.filter(row=>row.name.trim()).length,digits),
          marks:formatNumber(examFull,digits)})}</p>
        <small>{t('form.reviewNext')}</small>
      </div>
      <label className="exf-confirm">
        <input name="confirm" type="checkbox" value="YES" required />
        <span>{t("form.confirmReview")}</span>
      </label>

      <div className="exf-actions">
        {state.status !== "ok" && (
          <SubmitButton
            pending={pending}
            disabled={!ready}
            data-exam-submit
            busyLabel={t("grid.saving")}
            label={
              mode === "create" ? t("form.createButton") : t("form.saveButton")
            }
          />
        )}
        {state.status === "ok" && (
          <div className="exf-saved-block">
            <p role="status" className="exf-msg exf-msg-ok" data-exam-saved>
              {mode === "create" ? t("form.created") : t("form.saved")}
            </p>
            <div className="exf-next-actions">
              {state.id && (
                <Link
                  href={`/admin/center-exams/${state.id}`}
                  className="button button-navy">
                  {t("form.openCreatedExam")} →
                </Link>
              )}
              {mode === "create" && (
                <button
                  type="button"
                  className="admin-mini-button"
                  onClick={onReset}>
                  {t("form.createAnother")}
                </button>
              )}
            </div>
          </div>
        )}
        <ExamError state={state} />
      </div>
    </form>
  );
}

/** What the publish prompt may show: the audience, one rendered sample and the checkbox default. It is
    computed on the server by `src/lib/center/exam-result-audience.ts` and passed down as plain data, so
    this client component reads no ledger, no settings document and no provider. */
export interface PublishSmsPrompt {
  messages: number;
  students: number;
  classes: number;
  possible: boolean;
  reason: string | null;
  defaultOn: boolean;
  sample: {studentName:string;message:string}|null;
}

/**
 * Publish, and the way back: unpublish.
 *
 * Publishing **asks first**. The spec's "Send result SMS now?" is a question with a moment to be asked in,
 * and that moment is the click: a modal carrying the review checkbox and an optional paid-SMS
 * quote. Checking SMS loads the live recipient list, exact messages and estimated cost; the operator
 * approves that short-lived signed quote before publishing. Without it, the server refuses the paid
 * send. The setting does not silently authorize spending.
 *
 * Unpublishing asks nothing new and keeps the confirmation it has always had.
 */
export function PublishCenterExam({
  exam,
  published,
  sms,
  digits,
  ready,
  blockIncomplete=false,
  pushAvailable,
  smsAllowed,
}: {
  exam: string;
  published: boolean;
  sms?: PublishSmsPrompt;
  digits: Digits;
  ready:boolean;
  blockIncomplete?:boolean;
  pushAvailable:boolean;
  smsAllowed:boolean;
}) {
  const t = useTranslations("exams");
  const [state, submit, pending] = useActionState(publishExamAction, initial);
  const [backState, backSubmit, backPending] = useActionState(
    unpublishExamAction,
    initial,
  );
  const dialog = useRef<HTMLDialogElement | null>(null);
  // Push is free and offered by default only when the entire saved roster is ready.
  // SMS costs money and must always be an explicit tick on this dialog.
  const [send, setSend] = useState(false);
  const [quote,setQuote]=useState<PublishSmsQuote|null>(null);
  const [quoting,setQuoting]=useState(false);
  const quoteSequence=useRef(0);
  const loadQuote=async()=>{
    const sequence=++quoteSequence.current;
    setQuote(null);setQuoting(true);
    try{
      const answer=await quotePublishSmsAction(exam);
      if(sequence===quoteSequence.current)setQuote(answer);
    }catch{
      if(sequence===quoteSequence.current)setQuote({status:'error',messageKey:'errors.smsUnavailable'});
    }finally{if(sequence===quoteSequence.current)setQuoting(false)}
  };
  const [push,setPush]=useState(ready&&pushAvailable);
  useEffect(()=>setPush(ready&&pushAvailable),[ready,pushAvailable,exam]);
  /* The answer has to outlive the branch it was given in: a successful publish swaps this component into
     its unpublish form, and an operator who has just consented to a class's worth of messages is exactly
     the person who must still be told whether they went. It is cleared when they take the publish back. */
  const [note, setNote] = useState<"sent" | "queued" | "issue" | "none" | null>(null);
  const [pushNote,setPushNote]=useState<ExamState['pushOutcome']>(undefined);
  /* Two effects, each keyed on its own action's state object rather than on its status string: a second
     publish answers 'ok' again, and a string that does not change would not re-run anything, so the note
     from the first publish would be the last word the operator ever read. */
  useEffect(() => {
    if (state.status === "ok") {setNote(state.smsOutcome || "none");setPushNote(state.pushOutcome || 'none')}
  }, [state]);
  useEffect(() => {
    if (backState.status === "ok") {setNote(null);setPushNote(undefined)}
  }, [backState]);
  const outcome = note ? (
    <p role="status" className={`exf-msg ${note === "issue" ? "exf-msg-err" : "exf-msg-ok"}`} data-publish-status>
      {t(note === "sent" ? "publish.smsSent" : note === "queued" ? "publish.smsQueued" : note === "issue" ? "publish.smsIssue" : "publish.smsSkipped")}
    </p>
  ) : null;
  // The question closes when it has an answer, whichever way it went: an error has to be readable.
  useEffect(() => {
    if (state.status !== "idle" && dialog.current?.open) dialog.current.close();
  }, [state.status]);
  const common = useTranslations("common");
  useWriteToast(
    state,
    () => t("publish.published"),
    () => state.messageKey&&t.has(state.messageKey)?t(state.messageKey,state.messageParams||{}):common("saveFailed"),
  );
  useWriteToast(
    backState,
    () => t("publish.unpublished"),
    () => common("saveFailed"),
  );
  const open = (): void => {
    quoteSequence.current++;
    setQuote(null);setSend(false);setQuoting(false);
    dialog.current?.showModal();
  };

  if (published)
    return (
      <form
        action={backSubmit}
        className="exf exf-publish"
        data-exam-publish="unpublish">
        <input type="hidden" name="exam" value={exam} />
        <p className="exf-note">{t("publish.unpublishNote")}</p>
        <label className="exf-confirm">
          <input type="checkbox" name="confirm" value="YES" required />
          <span>{t("publish.unpublishConfirm")}</span>
        </label>
        <div className="exf-actions">
          <SubmitButton
            pending={backPending}
            busyLabel={t("grid.saving")}
            label={t("publish.unpublishButton")}
          />
        </div>
        {outcome}
        {pushNote&&pushNote!=='none'&&<p role="status" className="exf-msg" data-publish-push-status>{t(`publish.push.${pushNote}`)}</p>}
        {backState.status === "ok" && (
          <p role="status" className="exf-msg exf-msg-ok">
            {t("publish.unpublished")}
          </p>
        )}
        <ExamError state={backState} />
      </form>
    );

  const count = sms?.messages ?? 0;
  return (
    <div className="exf exf-publish" data-exam-publish="publish">
      <p className="exf-note">{t("publish.note")}</p>
      <div className="exf-actions">
        <button
          type="button"
          className="exf-btn"
          data-publish-open
          onClick={open}
          disabled={pending||blockIncomplete}>
          {t("publish.openButton")}
        </button>
      </div>
      {outcome}
      {blockIncomplete&&<p className="exf-help" data-publish-subjects-required>{t('errors.resultsNotReady')}</p>}
      {pushNote&&pushNote!=='none'&&<p role="status" className="exf-msg" data-publish-push-status>{t(`publish.push.${pushNote}`)}</p>}
      <ExamError state={state} />
      <dialog ref={dialog} className={`exf-dialog${send?" exf-dialog-sms":""}`} data-publish-dialog>
        <form action={submit} className="exf-dialog-form" data-publish-form>
          <input type="hidden" name="exam" value={exam} />
          {send&&quote?.status==='ok'&&<input type="hidden" name="smsApproval" value={quote.token||''}/>}
          <h2>{t("publish.dialogTitle")}</h2>
          <label className="exf-confirm">
            <input
              type="checkbox"
              name="confirm"
              value="YES"
              required
              data-publish-confirm
            />
            <span>{t("publish.confirmReview")}</span>
          </label>
          <label className="exf-confirm" data-publish-push-option>
            <input type="checkbox" name="sendPush" value="on" checked={push}
              disabled={!ready||!pushAvailable} data-publish-push onChange={event=>setPush(event.target.checked)}/>
            <span>{t('publish.pushQuestion')}</span>
          </label>
          <p className="exf-help">{!pushAvailable?t('publish.pushUnavailable'):t('publish.pushHelp')}</p>
          <label className="exf-confirm">
            <input
              type="checkbox"
              name="sendResults"
              value="on"
              checked={send}
              disabled={!smsAllowed||!sms?.possible||!count||blockIncomplete}
              data-publish-sms
              onChange={(event) => {
                const checked=event.target.checked;
                setSend(checked);
                if(checked)void loadQuote();
                else {quoteSequence.current++;setQuote(null);setQuoting(false)}
              }}
            />
            <span>{t("publish.smsQuestion")}</span>
          </label>
          <p className="exf-help" data-publish-count>
            {count
              ? t("publish.smsCount", { count: formatNumber(count, digits) })
              : t("publish.smsCountNone")}
            {count > 0 && sms
              ? ` · ${t("publish.audienceNote", { count: formatNumber(count, digits), students: formatNumber(sms.students, digits), classes: formatNumber(sms.classes, digits) })}`
              : ""}
          </p>
          {!send&&<ResultSmsSample sample={sms?.sample} />}
          {send&&<div className="exf-card" data-publish-sms-review aria-live="polite">
            <strong>{t('publish.smsReviewTitle')}</strong>
            {quoting&&<p>{t('publish.smsQuoting')}</p>}
            {quote?.status==='error'&&<p role="alert" className="exf-msg exf-msg-err">{t(quote.messageKey||'errors.smsUnavailable')}
              <button type="button" className="exf-mini" onClick={()=>void loadQuote()}>{t('publish.smsRefresh')}</button></p>}
            {quote?.status==='ok'&&quote.classes&&<>
              <p>{t('publish.smsQuoteTotal',{
                count:formatNumber(quote.classes.reduce((n,row)=>n+row.recipients,0),digits),
                segments:formatNumber(quote.classes.reduce((n,row)=>n+row.segments,0),digits),
                cost:formatNumber(Math.round(quote.classes.reduce((n,row)=>n+row.cost,0)*100)/100,digits),
              })}</p>
              {quote.classes.map(row=><details key={row.classGroup} open={quote.classes?.length===1}>
                <summary>{row.name} · {t('publish.smsClassTotal',{count:formatNumber(row.recipients,digits),cost:formatNumber(row.cost,digits)})}</summary>
                <p className="exf-help">{t('publish.smsQuoteNotes',{
                  skipped:formatNumber(row.skipped,digits),duplicates:formatNumber(row.duplicates,digits)})}</p>
                {row.quiet&&<p className="exf-help">{t('publish.smsQuiet')}</p>}
                <div className="exf-scroll"><table className="exf-table"><thead><tr>
                  <th>{t('publish.smsRecipient')}</th><th>{t('publish.smsMessage')}</th>
                </tr></thead><tbody>{row.samples.map((item,index)=><tr key={`${index}-${item.phone}`}>
                  <td>{item.studentName}<br/>{item.phone}</td><td style={{whiteSpace:'pre-wrap'}}>{item.message}</td>
                </tr>)}</tbody></table></div>
              </details>)}
              <p className="exf-help">{t('publish.smsApproveHelp')}</p>
              <button type="button" className="exf-mini" onClick={()=>void loadQuote()}>{t('publish.smsRefresh')}</button>
            </>}
          </div>}
          {!smsAllowed&&<p className="exf-help">{t('errors.unauthorized')}</p>}
          {sms && !sms.possible && (
            <p className="exf-help" data-publish-blocked>
              {sms.reason === "NO_TEMPLATE"
                ? t("publish.smsCountNone")
                : t("errors.smsUnavailable")}
            </p>
          )}
          <p className="exf-help">{t("publish.smsDefault")}</p>
          <div className="exf-dialog-actions">
            <button
              type="button"
              className="exf-mini"
              data-publish-cancel
              onClick={() => dialog.current?.close()}>
              {t("publish.cancel")}
            </button>
            <SubmitButton
              pending={pending}
              data-publish-submit
              disabled={blockIncomplete||(send&&(quoting||quote?.status!=='ok'))}
              busyLabel={t("grid.saving")}
              label={send?t("publish.smsApproveButton"):t("publish.button")}
            />
          </div>
        </form>
      </dialog>
    </div>
  );
}

/**
 * The grading-scale editor: the ranges the centre grades by, with the GPA point each one carries.
 *
 * A scale is saved whole — ranges are posted as one JSON list — because a scale edited range by range is
 * a scale that is broken between the clicks, and an exam created in that moment would snapshot the
 * broken one.
 */
export function GradingScaleForm({
  scale,
  scales,
}: {
  scale: {
    id: string;
    name: string;
    ranges: GradeRange[];
    active: boolean;
  } | null;
  scales: ScaleOption[];
}) {
  const t = useTranslations("exams");
  const [state, submit, pending] = useActionState(
    saveGradingScaleAction,
    initial,
  );
  const [name, setName] = useState(scale?.name || "");
  const [ranges, setRanges] = useState<GradeRange[]>(
    scale?.ranges?.length ? scale.ranges : DEFAULT_GRADING_RANGES,
  );
  const [active, setActive] = useState(scale?.active ?? false);
  const common = useTranslations("common");
  useWriteToast(
    state,
    () => t("scale.saved"),
    () => common("saveFailed"),
  );
  const set = (index: number, patch: Partial<GradeRange>): void =>
    setRanges((list) =>
      list.map((range, at) => (at === index ? { ...range, ...patch } : range)),
    );

  return (
    <form action={submit} className="gsf" data-scale-form>
      {scale?.id && <input type="hidden" name="scale" value={scale.id} />}
      <input type="hidden" name="ranges" value={JSON.stringify(ranges)} />
      <input type="hidden" name="active" value={active ? "YES" : "NO"} />

      <label className="gsf-field">
        <span className="gsf-label">{t("scale.nameLabel")}</span>
        <input
          className="gsf-input"
          name="name"
          maxLength={100}
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>

      <div className="gsf-box">
        <table className="gsf-table">
          <caption>{t("scale.rangesHeading")}</caption>
          <thead>
            <tr>
              <th>{t("scale.col.grade")}</th>
              <th>{t("scale.col.point")}</th>
              <th>{t("scale.col.from")}</th>
              <th>{t("scale.col.to")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {ranges.map((range, index) => (
              <tr key={`${range.grade}-${index}`}>
                <td>
                  <input
                    className="gsf-cell"
                    value={range.grade}
                    maxLength={30}
                    aria-label={t("scale.col.grade")}
                    onChange={(event) =>
                      set(index, { grade: event.target.value })
                    }
                  />
                </td>
                <td>
                  <input
                    className="gsf-cell"
                    inputMode="decimal"
                    value={range.point}
                    aria-label={t("scale.col.point")}
                    onChange={(event) =>
                      set(index, { point: Number(event.target.value) || 0 })
                    }
                  />
                </td>
                <td>
                  <input
                    className="gsf-cell"
                    inputMode="numeric"
                    value={range.min}
                    aria-label={t("scale.col.from")}
                    onChange={(event) =>
                      set(index, { min: Number(event.target.value) || 0 })
                    }
                  />
                </td>
                <td>
                  <input
                    className="gsf-cell"
                    inputMode="numeric"
                    value={range.max}
                    aria-label={t("scale.col.to")}
                    onChange={(event) =>
                      set(index, { max: Number(event.target.value) || 0 })
                    }
                  />
                </td>
                <td>
                  {ranges.length > 2 && (
                    <button
                      type="button"
                      className="gsf-remove"
                      data-scale-remove={index}
                      onClick={() =>
                        setRanges((list) =>
                          list.filter((_, at) => at !== index),
                        )
                      }>
                      {t("scale.remove")}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button
        type="button"
        className="gsf-add"
        disabled={ranges.length >= 12}
        data-scale-add
        onClick={() =>
          setRanges((list) => [
            ...list,
            { min: 0, max: 0, grade: "", point: 0 },
          ])
        }>
        {t("scale.add")}
      </button>

      <label className="gsf-toggle">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
        />
        <span>{t("scale.activeLabel")}</span>
      </label>

      <p className="gsf-help">{t("scale.help")}</p>
      {scales.length > 1 && (
        <p className="gsf-help gsf-help-plain">{t("scale.others")}</p>
      )}

      <div className="gsf-actions">
        <SubmitButton
          pending={pending}
          disabled={!name}
          data-scale-save
          busyLabel={t("grid.saving")}
          label={t("scale.save")}
        />
        {state.status === "ok" && (
          <p role="status" className="exf-msg exf-msg-ok" data-scale-saved>
            {t("scale.saved")}
          </p>
        )}
        <ExamError state={state} />
      </div>
    </form>
  );
}
