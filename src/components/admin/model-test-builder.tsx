"use client";

import {TAUGHT_GRADES} from '@/lib/classes/class-catalog';
import { createModelTest, toggleModelTest } from "@/actions/model-test";
import type { ActionState } from "@/actions/admin";
import type { IQuestion } from "@/models/ModelTest";
import { modelTestSchema, questionSchema } from "@/schemas/model-test";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  ListChecks,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";

const MAX_QUESTIONS = 30;
const idle: ActionState = { status: "idle" };

const blank = (): IQuestion => ({
  promptBn: "",
  promptEn: "",
  options: Array.from({ length: 4 }, () => ({ bn: "", en: "" })),
  correct: 0,
  solutionBn: "",
  solutionEn: "",
});

type DraftQuestion = { key: number; data: IQuestion };

export function TestBuilder() {
  const t = useTranslations("modelTest");
  const locale = useLocale();
  const digits = (n: number) =>
    new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en", {
      useGrouping: false,
    }).format(n);
  const letters = t.raw("optionLabels") as string[];

  const [items, setItems] = useState<DraftQuestion[]>(() => [
    { key: 1, data: blank() },
  ]);
  const nextKey = useRef(2);
  const [openKey, setOpenKey] = useState<number | null>(1);
  const [state, action, pending] = useActionState(createModelTest, idle);
  const [error, setError] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  /* After a draft is saved, start a clean sheet while keeping the confirmation visible. */
  useEffect(() => {
    if (state.status !== "ok") return;
    formRef.current?.reset();
    const key = nextKey.current++;
    setItems([{ key, data: blank() }]);
    setOpenKey(key);
    setError(false);
  }, [state]);

  const questions = items.map((item) => item.data);
  const readyCount = items.filter(
    (item) => questionSchema.safeParse(item.data).success,
  ).length;

  function change(key: number, patch: Partial<IQuestion>) {
    setItems((list) =>
      list.map((item) =>
        item.key === key ? { ...item, data: { ...item.data, ...patch } } : item,
      ),
    );
  }

  function option(
    key: number,
    index: number,
    lang: "bn" | "en",
    value: string,
  ) {
    setItems((list) =>
      list.map((item) =>
        item.key === key
          ? {
              ...item,
              data: {
                ...item.data,
                options: item.data.options.map((opt, j) =>
                  j === index ? { ...opt, [lang]: value } : opt,
                ),
              },
            }
          : item,
      ),
    );
  }

  function addQuestion() {
    if (items.length >= MAX_QUESTIONS) return;
    const key = nextKey.current++;
    setItems((list) => [...list, { key, data: blank() }]);
    setOpenKey(key);
  }

  function removeQuestion(index: number) {
    setItems((list) => {
      if (list.length <= 1) return list;
      const next = list.filter((_, j) => j !== index);
      if (list[index].key === openKey) {
        setOpenKey(next[Math.min(index, next.length - 1)].key);
      }
      return next;
    });
  }

  return (
    <form
      ref={formRef}
      className="admin-edit mtb"
      style={{ maxWidth: "none" }}
      action={action}
      onSubmit={(e) => {
        const form = new FormData(e.currentTarget);
        const parsed = modelTestSchema.safeParse({
          ...Object.fromEntries(form.entries()),
          questions,
        });
        if (!parsed.success) {
          e.preventDefault();
          setError(true);
          const firstBad = items.find(
            (item) => !questionSchema.safeParse(item.data).success,
          );
          if (firstBad) setOpenKey(firstBad.key);
        } else {
          setError(false);
        }
      }}>
      <input
        type="hidden"
        name="questions"
        value={JSON.stringify(questions)}
      />

      {/* 1. Test details: BN/EN titles side by side, then class / time / penalty in one row. */}
      <section className="mtb-settings" aria-label={t("settingsTitle")}>
        <div className="mtb-section-head">
          <span className="mtb-section-icon" aria-hidden="true">
            <Settings2 size={18} />
          </span>
          <div>
            <h3>{t("settingsTitle")}</h3>
            <p>{t("settingsHint")}</p>
          </div>
        </div>
        <div className="mtb-title-grid">
          <label>
            <span>{t("titleBn")}</span>
            <input
              className="admin-input"
              name="titleBn"
              required
              maxLength={160}
            />
          </label>
          <label>
            <span>{t("titleEn")}</span>
            <input
              className="admin-input"
              name="titleEn"
              required
              maxLength={160}
            />
          </label>
        </div>
        <div className="mtb-meta-grid">
          <label>
            <span>{t("class")}</span>
            <select className="admin-select" name="grade">
              {TAUGHT_GRADES.map((n) => (
                <option key={n} value={n}>
                  {digits(Number(n))}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("minutes")}</span>
            <input
              className="admin-input"
              name="minutes"
              type="number"
              min="1"
              max="120"
              defaultValue="10"
              required
            />
          </label>
          <label>
            <span>{t("penalty")}</span>
            <input
              className="admin-input"
              name="penalty"
              type="number"
              min="0"
              max="1"
              step="0.05"
              defaultValue="0"
              required
            />
          </label>
        </div>
      </section>

      {/* 2. Questions accordion: one open at a time; collapsed cards carry a prompt + status summary. */}
      <div className="mtb-qbar">
        <div className="mtb-section-head">
          <span className="mtb-section-icon" aria-hidden="true">
            <ListChecks size={18} />
          </span>
          <div>
            <h3>{t("questions")}</h3>
            <p>
              {t("readySummary", {
                ready: digits(readyCount),
                total: digits(items.length),
                max: digits(MAX_QUESTIONS),
              })}
            </p>
          </div>
        </div>
        <button
          className="admin-mini-button"
          type="button"
          disabled={items.length >= MAX_QUESTIONS}
          onClick={addQuestion}>
          <Plus size={15} aria-hidden="true" />
          {t("addQuestion")}
        </button>
      </div>

      <div className="mtb-list">
        {items.map(({ key, data: q }, i) => {
          const open = openKey === key;
          const ready = questionSchema.safeParse(q).success;
          const preview =
            q.promptBn.trim() || q.promptEn.trim() || t("untitledQuestion");
          const panelId = `mtb-q-panel-${key}`;
          return (
            <section
              className={`quiz-builder-item mtb-q${open ? " is-open" : ""}${ready ? " is-ready" : ""}`}
              key={key}
              data-question-index={i}
              data-ready={ready ? "true" : "false"}>
              <div className="mtb-q-head">
                <button
                  type="button"
                  className="mtb-q-toggle"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => setOpenKey(open ? null : key)}>
                  <span className="mtb-q-num" aria-hidden="true">
                    {digits(i + 1)}
                  </span>
                  <span className="mtb-q-summary">
                    <strong>{preview}</strong>
                    <span className="mtb-q-sub">
                      {t("answerKey", { option: letters[q.correct] })}
                      {q.promptBn.trim() && q.promptEn.trim()
                        ? ` · ${q.promptEn.trim()}`
                        : ""}
                    </span>
                  </span>
                  <span
                    className={`mtb-q-status ${ready ? "is-ready" : "is-todo"}`}>
                    {ready ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <CircleAlert size={14} aria-hidden="true" />
                    )}
                    {ready ? t("complete") : t("incomplete")}
                  </span>
                  <ChevronDown
                    className="mtb-chevron"
                    size={18}
                    aria-hidden="true"
                  />
                </button>
                {items.length > 1 && (
                  <button
                    className="mtb-q-remove"
                    type="button"
                    aria-label={`${t("removeQuestion")} ${digits(i + 1)}`}
                    title={t("removeQuestion")}
                    onClick={() => removeQuestion(i)}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                )}
              </div>

              {open && (
                <div className="mtb-q-body" id={panelId}>
                  <div className="mtb-two">
                    <label>
                      <span>{t("promptBn")}</span>
                      <textarea
                        className="admin-textarea"
                        rows={2}
                        value={q.promptBn}
                        onChange={(e) =>
                          change(key, { promptBn: e.target.value })
                        }
                        maxLength={1000}
                        required
                      />
                    </label>
                    <label>
                      <span>{t("promptEn")}</span>
                      <textarea
                        className="admin-textarea"
                        rows={2}
                        value={q.promptEn}
                        onChange={(e) =>
                          change(key, { promptEn: e.target.value })
                        }
                        maxLength={1000}
                        required
                      />
                    </label>
                  </div>

                  <fieldset className="mtb-options">
                    <legend>{t("optionsHeading")}</legend>
                    <p className="mtb-field-hint">{t("optionsHint")}</p>
                    <div className="mtb-opt-cols" aria-hidden="true">
                      <span>{t("correct")}</span>
                      <span>{t("optionBn")}</span>
                      <span>{t("optionEn")}</span>
                    </div>
                    <div className="mtb-opt-list">
                      {q.options.map((opt, j) => (
                        <div className="quiz-option-builder mtb-opt" key={j}>
                          <label className="mtb-opt-pick">
                            <input
                              type="radio"
                              name={`correct-${i}`}
                              checked={q.correct === j}
                              onChange={() => change(key, { correct: j })}
                              aria-label={t("correctOptionLabel", {
                                option: letters[j],
                              })}
                            />
                            <span className="mtb-opt-letter" aria-hidden="true">
                              {letters[j]}
                            </span>
                          </label>
                          <input
                            className="admin-input"
                            aria-label={`${t("optionBn")} ${j + 1}`}
                            value={opt.bn}
                            onChange={(e) =>
                              option(key, j, "bn", e.target.value)
                            }
                            maxLength={250}
                            required
                          />
                          <input
                            className="admin-input"
                            aria-label={`${t("optionEn")} ${j + 1}`}
                            value={opt.en}
                            onChange={(e) =>
                              option(key, j, "en", e.target.value)
                            }
                            maxLength={250}
                            required
                          />
                        </div>
                      ))}
                    </div>
                  </fieldset>

                  <div className="mtb-solutions">
                    <p className="mtb-subhead">{t("solutionsHeading")}</p>
                    <div className="mtb-two">
                      <label>
                        <span>{t("solutionBn")}</span>
                        <textarea
                          className="admin-textarea"
                          rows={2}
                          value={q.solutionBn}
                          onChange={(e) =>
                            change(key, { solutionBn: e.target.value })
                          }
                          maxLength={2000}
                          required
                        />
                      </label>
                      <label>
                        <span>{t("solutionEn")}</span>
                        <textarea
                          className="admin-textarea"
                          rows={2}
                          value={q.solutionEn}
                          onChange={(e) =>
                            change(key, { solutionEn: e.target.value })
                          }
                          maxLength={2000}
                          required
                        />
                      </label>
                    </div>
                  </div>

                  {i < items.length - 1 && (
                    <div className="mtb-q-foot">
                      <button
                        type="button"
                        className="admin-mini-button"
                        onClick={() => setOpenKey(items[i + 1].key)}>
                        {t("nextQuestion")}
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <div className="mtb-actions">
        <button
          className="admin-mini-button"
          type="button"
          disabled={items.length >= MAX_QUESTIONS}
          onClick={addQuestion}>
          <Plus size={15} aria-hidden="true" />
          {t("addQuestion")}
        </button>
        <button type="submit" className="button button-navy" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </button>
      </div>

      {error && (
        <p role="alert" className="admin-feedback error">
          {t("invalid")}
        </p>
      )}
      {state.status !== "idle" && (
        <p
          role="status"
          className={`admin-feedback ${state.status === "ok" ? "" : "error"}`}>
          {state.status === "ok" ? t("saved") : t("error")}
        </p>
      )}
    </form>
  );
}

export function TestPublish({
  id,
  published,
}: {
  id: string;
  published: boolean;
}) {
  const t = useTranslations("modelTest");
  const [state, action, pending] = useActionState(toggleModelTest, idle);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="published" value={String(!published)} />
      <button className="admin-mini-button" disabled={pending}>
        {published ? t("unpublish") : t("publish")}
      </button>
      {state.status === "error" && (
        <span className="admin-feedback error">{t("error")}</span>
      )}
    </form>
  );
}
