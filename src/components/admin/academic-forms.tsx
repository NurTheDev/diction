"use client";
import { createPortalAccount } from "@/actions/academic";
import type { ActionState } from "@/actions/admin";
import { Link } from "@/i18n/navigation";
import { isPortalRole } from "@/lib/academic/portal-account";
import { useTranslations } from "next-intl";
import { use, useActionState, useEffect, useState } from "react";
import { FormBoxContext } from "./form-box-context";
import { StudentCredentialsCard } from "@/components/admin/students/student-credentials";

const initial: ActionState = { status: "idle" };
const STAFF_ROLES = [
  "superadmin",
  "admin",
  "staff",
  "content_editor",
  "exam_manager",
] as const;

/** What went wrong with a new login, and where to go when somebody else already holds the email. */
export function LoginFeedback({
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
  const boxSaved = use(FormBoxContext);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (state.status === "ok") boxSaved?.(t("saved")); }, [state]);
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
            href: holder.role === "teacher" ? `/admin/faculty?q=${encodeURIComponent(holder.email)}` : `/admin/accounts?role=${holder.role}`,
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
  else if (state.message === "errPhone") text = t("errPhone");
  else if (state.message === "errPhoneTaken") text = t("errPhoneTaken");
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

function Button({ pending }: { pending: boolean }) {
  const t = useTranslations("academic");
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="button button-navy"
    >
      {pending ? t("saving") : t("save")}
    </button>
  );
}

/**
 * A new login for one parent, or for the teacher whose website profile is given. The site makes the first
 * password and shows it once in this box, so the box stays open after saving.
 */
export function PortalAccountForm({
  role,
  canManageStaff = false,
  profile = "",
  start = {},
}: {
  role: "teacher" | "parent";
  /** A plain admin cannot open Users & permissions, so the form never links them there. */
  canManageStaff?: boolean;
  profile?: string;
  start?: { name?: string; email?: string; phone?: string };
}) {
  const t = useTranslations("academic");
  const [state, action, pending] = useActionState(createPortalAccount, initial);
  const [name, setName] = useState(start.name || "");
  const [email, setEmail] = useState(start.email || "");
  const [phone, setPhone] = useState(start.phone || "");
  if (state.credentials) return <StudentCredentialsCard credentials={state.credentials} name={name} />;
  return (
    <form className="lead-quick-form" action={action} data-login-form={role}>
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="profile" value={profile} />
      <label className="form-full">
        {t("name")}
        <input className="admin-input" name="name" minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label>
        {t("phone")}
        <input className="admin-input" name="phone" type="tel" inputMode="tel" autoComplete="off" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} required={role === "parent"} />
        <small>{t(role === "parent" ? "phoneParentHelp" : "phoneHelp")}</small>
      </label>
      <label>
        {t("emailOptional")}
        <input className="admin-input" name="email" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required={role === "teacher" && !phone} />
      </label>
      <p className="admin-help">{t("firstPasswordHelp")}</p>
      <div className="form-box-foot">
        <LoginFeedback state={state} duplicateEmail canManageStaff={canManageStaff} />
        <Button pending={pending} />
      </div>
    </form>
  );
}
