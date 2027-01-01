"use client";

import type { ActionState } from "@/actions/admin";
import { deleteCourse, saveCourse } from "@/actions/course";
import { offeredGrades } from "@/lib/classes/class-catalog";
import {
  COURSE_CUSTOM_SUBJECT_SENTINEL,
  courseBatchOptions,
  COURSE_SUBJECT_VALUES,
  COURSE_GRADE_LABEL_KEYS,
  formatCourseGrade,
  type CustomSubjectOption,
} from "@/lib/content/course-catalog";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { ActionFeedback } from "@/components/admin/action-feedback";
import { ConfirmSubmit } from "@/components/admin/confirm-submit";

export type CourseValue = {
  id: string;
  slug: string;
  grade: string;
  subject: string;
  customSubjectBn?: string;
  customSubjectEn?: string;
  titleBn: string;
  titleEn: string;
  descriptionBn: string;
  descriptionEn: string;
  scheduleBn: string;
  scheduleEn: string;
  feeBn: string;
  feeEn: string;
  order: number;
  published: boolean;
  seats: number;
  classGroup: string;
};

export function CourseForm({
  item,
  classes = [],
  customSubjects = [],
}: {
  item?: CourseValue;
  classes?: { id: string; name: string }[];
  customSubjects?: CustomSubjectOption[];
}) {
  const t = useTranslations("courseCms"),
    a = useTranslations("admin"),
    p = useTranslations("pages");
  const locale = useLocale() === "en" ? "en" : "bn";
  const [selectedSubject, setSelectedSubject] = useState(
    item?.subject || "math",
  );
  const [state, action, pending] = useActionState(saveCourse, {
    status: "idle",
  } as ActionState);
  const [del, deleteAction, deleting] = useActionState(deleteCourse, {
    status: "idle",
  } as ActionState);
  const isAddingCustom = selectedSubject === COURSE_CUSTOM_SUBJECT_SENTINEL;

  return (
    <div className="cf">
      <form className="cf-form" action={action}>
        {item && <input type="hidden" name="id" value={item.id} />}
        <input type="hidden" name="slug" value={item?.slug || ""} />

        {/* Settings */}
        <section className="cf-card">
          <div className="cf-settings-grid">
            <label className="cf-field">
              <span className="cf-label">{p("class")}</span>
              <select
                className="cf-select"
                name="grade"
                defaultValue={item?.grade || "9"}>
                <optgroup label={t("gradeGroupRegular")}>
                  {offeredGrades(item?.grade).map((g) => (
                    <option key={g} value={g}>
                      {formatCourseGrade(g, locale, p("class"), t, false)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={t("gradeGroupBatches")}>
                  {courseBatchOptions([item?.grade || ""]).map((g) => (
                    <option key={g} value={g}>
                      {t(COURSE_GRADE_LABEL_KEYS[g])}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>

            <label className="cf-field">
              <span className="cf-label">{p("subject")}</span>
              <select
                className="cf-select"
                name="subject"
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}>
                <optgroup label={t("subjectGroupStandard")}>
                  {COURSE_SUBJECT_VALUES.map((v) => (
                    <option value={v} key={v}>
                      {t(`subjectLabels.${v}`)}
                    </option>
                  ))}
                </optgroup>
                {customSubjects.length > 0 && (
                  <optgroup label={t("subjectGroupCustom")}>
                    {customSubjects.map((cs) => (
                      <option value={cs.key} key={cs.key}>
                        {locale === "bn" ? cs.bn || cs.en : cs.en || cs.bn}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value={COURSE_CUSTOM_SUBJECT_SENTINEL}>
                  {t("addCustomSubject")}
                </option>
              </select>
            </label>

            {isAddingCustom && (
              <>
                <label className="cf-field">
                  <span className="cf-label">{t("customSubjectBn")}</span>
                  <input
                    className="cf-input"
                    name="customSubjectBn"
                    defaultValue={item?.customSubjectBn || ""}
                    required
                    minLength={2}
                    maxLength={80}
                    placeholder={t("customSubjectBnPlaceholder")}
                  />
                </label>
                <label className="cf-field">
                  <span className="cf-label">{t("customSubjectEn")}</span>
                  <input
                    className="cf-input"
                    name="customSubjectEn"
                    defaultValue={item?.customSubjectEn || ""}
                    required
                    minLength={2}
                    maxLength={80}
                    placeholder={t("customSubjectEnPlaceholder")}
                  />
                </label>
              </>
            )}

            <label className="cf-field">
              <span className="cf-label">{a("teacherOrder")}</span>
              <input
                className="cf-input"
                name="order"
                type="number"
                min="0"
                max="10000"
                defaultValue={item?.order || 0}
                required
              />
            </label>
            {/* Roadmap #26: live "seats left" on the public card. */}
            <label className="cf-field">
              <span className="cf-label">{t("seats")}</span>
              <input className="cf-input" name="seats" type="number" min="0" max="1000" defaultValue={item?.seats || 0} />
            </label>
            <label className="cf-field">
              <span className="cf-label">{t("seatsClass")}</span>
              <select className="cf-input" name="classGroup" defaultValue={item?.classGroup || ""}>
                <option value="">{t("seatsNoClass")}</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </div>
          <small className="cf-hint">{t("seatsHelp")}</small>

          <label className="cf-toggle">
            <input
              type="checkbox"
              name="published"
              defaultChecked={item?.published ?? false}
            />
            <span>{a("published")}</span>
          </label>
        </section>

        {/* Bangla + English */}
        <div className="cf-grid">
          <section className="cf-card" data-lang="bn">
            <label className="cf-field">
              <span className="cf-label">{t("titleBn")}</span>
              <input
                className="cf-input"
                name="titleBn"
                defaultValue={item?.titleBn || ""}
                required
                minLength={2}
                maxLength={300}
              />
            </label>
            <label className="cf-field">
              <span className="cf-label">{t("descriptionBn")}</span>
              <textarea
                className="cf-textarea"
                name="descriptionBn"
                defaultValue={item?.descriptionBn || ""}
                required
                minLength={2}
                maxLength={300}
              />
            </label>
            <label className="cf-field">
              <span className="cf-label">{t("scheduleBn")}</span>
              <input
                className="cf-input"
                name="scheduleBn"
                defaultValue={item?.scheduleBn || ""}
                maxLength={500}
              />
            </label>
            <label className="cf-field">
              <span className="cf-label">{t("feeBn")}</span>
              <input
                className="cf-input"
                name="feeBn"
                defaultValue={item?.feeBn || ""}
                maxLength={500}
              />
            </label>
          </section>

          <section className="cf-card" data-lang="en">
            <label className="cf-field">
              <span className="cf-label">{t("titleEn")}</span>
              <input
                className="cf-input"
                name="titleEn"
                defaultValue={item?.titleEn || ""}
                required
                minLength={2}
                maxLength={300}
              />
            </label>
            <label className="cf-field">
              <span className="cf-label">{t("descriptionEn")}</span>
              <textarea
                className="cf-textarea"
                name="descriptionEn"
                defaultValue={item?.descriptionEn || ""}
                required
                minLength={2}
                maxLength={300}
              />
            </label>
            <label className="cf-field">
              <span className="cf-label">{t("scheduleEn")}</span>
              <input
                className="cf-input"
                name="scheduleEn"
                defaultValue={item?.scheduleEn || ""}
                maxLength={500}
              />
            </label>
            <label className="cf-field">
              <span className="cf-label">{t("feeEn")}</span>
              <input
                className="cf-input"
                name="feeEn"
                defaultValue={item?.feeEn || ""}
                maxLength={500}
              />
            </label>
          </section>
        </div>

        <small className="cf-hint">{t("optional")}</small>

        <div className="cf-actions">
          <button
            type="submit"
            className="cf-btn"
            data-pending={pending ? "" : undefined}
            disabled={pending}>
            {pending ? a("saving") : a("save")}
          </button>
          <div className="cf-feedback">
            <ActionFeedback
              state={state}
              success={a("saved")}
              conflict={a("errorConflict")}
              error={a("failure")}
            />
          </div>
        </div>
      </form>

      {item && (
        <form className="cf-danger" action={deleteAction}>
          <input type="hidden" name="id" value={item.id} />
          <ConfirmSubmit
            label={t("delete")}
            disabled={deleting}
            itemName={item?.titleBn}
          />
          {del.status === "error" && (
            <span className="cf-danger-err" role="alert">
              {a("failure")}
            </span>
          )}
        </form>
      )}
    </div>
  );
}
