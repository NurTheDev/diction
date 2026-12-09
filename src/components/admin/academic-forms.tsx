"use client";
import {
  createBatch,
  createExam,
  createPortalAccount,
  enrollStudent,
  publishExam,
} from "@/actions/academic";
import type { ActionState } from "@/actions/admin";
import { Link } from "@/i18n/navigation";
import { isPortalRole } from "@/lib/academic/portal-account";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";
import { StudentSearchPicker } from "./student-search-picker";

type Option = { id: string; name: string };
type BatchOption = Option & { grade: string };

const initial: ActionState = { status: "idle" };
const GRADES = Array.from({ length: 9 }, (_, i) => i + 4);
const STAFF_ROLES = [
  "superadmin",
  "admin",
  "staff",
  "content_editor",
  "exam_manager",
] as const;

function Feedback({
  state,
  duplicateEmail = false,
  canManageStaff = false,
}: {
  state: ActionState;
  duplicateEmail?: boolean;
  canManageStaff?: boolean;
}) {
  const t = useTranslations("academic");
  const tRole = useTranslations("accounts");
  const tNav = useTranslations("adminRedesign");
  if (state.status === "idle") return null;
  const holder = state.status === "conflict" ? state.holder : undefined;
  const roleLabel = holder
    ? isPortalRole(holder.role)
      ? tRole(holder.role)
      : (STAFF_ROLES as readonly string[]).includes(holder.role)
        ? tNav(`role.${holder.role}`)
        : t("conflictRoleStaff")
    : "";
  let text = t("error");
  let next: { href: string; label: string } | null = null;
  if (state.status === "ok") text = t("saved");
  else if (holder) {
    text = holder.binned
      ? t("conflictBinned", { name: holder.name, role: roleLabel })
      : t("conflictLive", { name: holder.name, role: roleLabel });
    next = holder.binned
      ? {
          href: `/admin/recycle-bin?kind=portalAccount&q=${encodeURIComponent(holder.email)}`,
          label: t("conflictOpenBin"),
        }
      : isPortalRole(holder.role)
        ? {
            href: `/admin/accounts?role=${holder.role}`,
            label: t("conflictOpenAccounts"),
          }
        : canManageStaff
          ? { href: "/admin/roles", label: t("conflictOpenStaff") }
          : null;
  } else if (state.status === "conflict" && duplicateEmail)
    text = t("duplicateEmail");
  else if (state.message === "errUnauthorized") text = t("errUnauthorized");
  else if (state.message === "errName") text = t("errName");
  else if (state.message === "errEmail") text = t("errEmail");
  else if (state.message === "errPassword") text = t("errPassword");
  else if (state.message === "errProfile") text = t("errProfile");
  else if (state.message === "errBatch") text = t("errBatch");
  else if (state.message === "errIndexBuild") text = t("errIndexBuild");
  return (
    <p
      role="status"
      className={`admin-feedback ${state.status !== "ok" ? "error" : ""}`}
    >
      {text}
      {next && (
        <>
          {" "}
          <Link href={next.href}>{next.label} →</Link>
        </>
      )}
    </p>
  );
}

function Button({
  pending,
  disabled = false,
}: {
  pending: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("academic");
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className="button button-navy"
    >
      {pending ? t("saving") : t("save")}
    </button>
  );
}

function Options({ items }: { items: Option[] }) {
  const t = useTranslations("academic");
  return (
    <>
      <option value="">{t("choose")}</option>
      {items.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </>
  );
}

function Grade() {
  return (
    <select className="admin-select" name="grade">
      {GRADES.map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </select>
  );
}

export function PortalAccountForm({
  batches,
  defaultRole = "teacher",
  canManageStaff = false,
}: {
  batches: BatchOption[];
  defaultRole?: string;
  /** A plain admin cannot open Users & permissions, so the form never links them there. */
  canManageStaff?: boolean;
}) {
  const t = useTranslations("academic");
  const [state, action, pending] = useActionState(createPortalAccount, initial);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(
    defaultRole === "student" || defaultRole === "parent"
      ? defaultRole
      : "teacher",
  );
  const [grade, setGrade] = useState("");
  const [batch, setBatch] = useState("");
  const [school, setSchool] = useState("");
  useEffect(() => {
    if (state.status !== "ok") return;
    setName("");
    setEmail("");
    setPassword("");
    setGrade("");
    setBatch("");
    setSchool("");
  }, [state]);
  const isStudent = role === "student";
  const gradeBatches = batches.filter((b) => b.grade === grade);
  const incomplete = isStudent && Boolean(grade) !== Boolean(batch);
  return (
    <form className="academic-form admin-edit" action={action}>
      <p className="admin-help">{t("createUserHelp")}</p>
      <p className="admin-help">{t("createUserLinkHint")}</p>
      <div className="admin-slot-grid">
        <label>
          {t("name")}
          <input
            className="admin-input"
            name="name"
            minLength={2}
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label>
          {t("email")}
          <input
            className="admin-input"
            name="email"
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label>
          {t("password")}
          <input
            className="admin-input"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <label>
          {t("role")}
          <select
            className="admin-select"
            name="role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              if (e.target.value !== "student") {
                setGrade("");
                setBatch("");
              }
            }}
          >
            <option value="student">{t("student")}</option>
            <option value="teacher">{t("teacher")}</option>
            <option value="parent">{t("parent")}</option>
          </select>
        </label>
        {isStudent && (
          <>
            <label>
              {t("class")}
              <select
                className="admin-select"
                name="grade"
                value={grade}
                onChange={(e) => {
                  setGrade(e.target.value);
                  setBatch("");
                }}
              >
                <option value="">{t("choose")}</option>
                {GRADES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("batch")}
              <select
                className="admin-select"
                name="batch"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
              >
                <option value="">{t("choose")}</option>
                {gradeBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("school")}
              <input
                className="admin-input"
                name="school"
                maxLength={160}
                value={school}
                onChange={(e) => setSchool(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      {isStudent && (
        <small className="academic-form-note">
          {grade && !gradeBatches.length
            ? t("noBatchForClass")
            : t("studentProfileOptional")}
        </small>
      )}
      <div className="academic-form-foot">
        <Button pending={pending} disabled={incomplete} />
        <Feedback
          state={state}
          duplicateEmail
          canManageStaff={canManageStaff}
        />
      </div>
    </form>
  );
}

export function BatchForm({ teachers }: { teachers: Option[] }) {
  const t = useTranslations("academic");
  const [state, action, pending] = useActionState(createBatch, initial);
  const noTeachers = teachers.length === 0;
  return (
    <form className="academic-form admin-edit" action={action}>
      <p className="admin-help">
        {t("teacherAccountHelp")}{" "}
        {noTeachers && (
          <span className="academic-form-warn">{t("noTeacherAccount")}</span>
        )}{" "}
        <Link className="text-link" href="/admin/accounts?new=1&role=teacher">
          {t("createTeacherLink")}
        </Link>
      </p>
      <div className="admin-slot-grid">
        <label>
          {t("titleBn")}
          <input
            className="admin-input"
            name="titleBn"
            required
            minLength={2}
            maxLength={120}
          />
        </label>
        <label>
          {t("titleEn")}
          <input
            className="admin-input"
            name="titleEn"
            required
            minLength={2}
            maxLength={120}
          />
        </label>
        <label>
          {t("class")}
          <Grade />
        </label>
        <label>
          {t("teacher")}
          <select className="admin-select" name="teacher" required>
            <Options items={teachers} />
          </select>
        </label>
        <label>
          {t("scheduleBn")}
          <input className="admin-input" name="scheduleBn" maxLength={200} />
        </label>
        <label>
          {t("scheduleEn")}
          <input className="admin-input" name="scheduleEn" maxLength={200} />
        </label>
      </div>
      <div className="academic-form-foot">
        <Button pending={pending} disabled={noTeachers} />
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function EnrollmentForm({
  students,
  parents,
  batches,
}: {
  students: Option[];
  parents: Option[];
  batches: BatchOption[];
}) {
  const t = useTranslations("academic");
  const [state, action, pending] = useActionState(enrollStudent, initial);
  const [grade, setGrade] = useState("");
  const [batch, setBatch] = useState("");
  const gradeBatches = batches.filter((b) => b.grade === grade);
  return (
    <form className="academic-form admin-edit" action={action}>
      <div className="admin-slot-grid">
        <label>
          {t("student")}
          <StudentSearchPicker name="user" items={students} />
        </label>
        <label>
          {t("parentOptional")}
          <select className="admin-select" name="parent">
            <Options items={parents} />
          </select>
        </label>
        <label>
          {t("class")}
          <select
            className="admin-select"
            name="grade"
            value={grade}
            required
            onChange={(e) => {
              setGrade(e.target.value);
              setBatch("");
            }}
          >
            <option value="">{t("choose")}</option>
            {GRADES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("school")}
          <input className="admin-input" name="school" maxLength={160} />
        </label>
        <label>
          {t("batch")}
          <select
            className="admin-select"
            name="batch"
            value={batch}
            required
            onChange={(e) => setBatch(e.target.value)}
          >
            <option value="">{t("choose")}</option>
            {gradeBatches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small className="academic-form-note">
        {grade && !gradeBatches.length ? t("noBatchForClass") : t("parentHelp")}
      </small>
      <div className="academic-form-foot">
        <Button pending={pending} />
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function ExamForm({ batches }: { batches: Option[] }) {
  const t = useTranslations("academic");
  const [state, action, pending] = useActionState(createExam, initial);
  return (
    <form className="academic-form admin-edit" action={action}>
      <div className="admin-slot-grid">
        <label>
          {t("titleBn")}
          <input
            className="admin-input"
            name="titleBn"
            required
            minLength={2}
            maxLength={120}
          />
        </label>
        <label>
          {t("titleEn")}
          <input
            className="admin-input"
            name="titleEn"
            required
            minLength={2}
            maxLength={120}
          />
        </label>
        <label>
          {t("batch")}
          <select className="admin-select" name="batch" required>
            <Options items={batches} />
          </select>
        </label>
        <label>
          {t("maxMarks")}
          <input
            className="admin-input"
            name="maxMarks"
            type="number"
            min="1"
            max="1000"
            step="0.01"
            defaultValue="100"
            required
          />
        </label>
      </div>
      <div className="academic-form-foot">
        <Button pending={pending} />
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function PublicationForm({
  id,
  published,
}: {
  id: string;
  published: boolean;
}) {
  const t = useTranslations("academic");
  const [state, action, pending] = useActionState(publishExam, initial);
  return (
    <form
      className="academic-inline-form"
      action={action}
      onSubmit={(e) => {
        if (
          !window.confirm(
            published ? t("unpublishConfirm") : t("publishConfirm"),
          )
        )
          e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="published" value={String(!published)} />
      <button
        type="submit"
        className="admin-mini-button"
        data-state={published ? "unpublish" : "publish"}
        aria-busy={pending}
        disabled={pending}
      >
        {published ? t("unpublish") : t("publish")}
      </button>
      <Feedback state={state} />
    </form>
  );
}
