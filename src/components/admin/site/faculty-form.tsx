"use client";
import type { ActionState } from "@/actions/admin";
import { linkTeacherLogin, saveFaculty } from "@/actions/faculty";
import { useTranslations } from "next-intl";
import { useActionState, useState, type ReactNode } from "react";
import { LoginFeedback } from "@/components/admin/academic-forms";
import { ActionFeedback } from "@/components/admin/action-feedback";
import { PhotoPicker } from "@/components/admin/photo-picker";
import { StudentCredentialsCard } from "@/components/admin/students/student-credentials";

export type FacultyFormValue = {
  id: string;
  slug: string;
  nameBn: string;
  nameEn: string;
  qualificationBn: string;
  qualificationEn: string;
  bioBn: string;
  bioEn: string;
  director: boolean;
  published: boolean;
  order: number;
  photoUrl: string;
};
const idle: ActionState = { status: "idle" };

/** One teacher: Bangla name and qualification are enough. The login, when asked for, is made in the same save. */
export function FacultyForm({
  teacher,
  login,
  canLogin = false,
  canManageStaff = false,
}: {
  teacher?: FacultyFormValue;
  /** A login that has no website profile yet: the new profile belongs to it. */
  login?: { id: string; name: string };
  canLogin?: boolean;
  canManageStaff?: boolean;
}) {
  const t = useTranslations("admin"), l = useTranslations("teacherList"), a = useTranslations("academic");
  const [state, action, pending] = useActionState(saveFaculty, idle);
  const [name, setName] = useState(teacher?.nameBn || login?.name || "");
  const [image, setImage] = useState(teacher?.photoUrl || "");
  const [uploading, setUploading] = useState(false);
  const [withLogin, setWithLogin] = useState(false);
  const [phone, setPhone] = useState("");
  const busy = pending || uploading;
  if (state.credentials) return <StudentCredentialsCard credentials={state.credentials} name={name} />;
  return (
    <form className="lead-quick-form" action={action} aria-busy={busy} data-teacher-form>
      {teacher && <input type="hidden" name="id" value={teacher.id} />}
      {teacher && <input type="hidden" name="slug" value={teacher.slug} />}
      {login && <input type="hidden" name="user" value={login.id} />}
      <label>
        {t("teacherNameBn")}
        <input className="admin-input" name="nameBn" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} />
      </label>
      <label>
        {t("qualificationBn")}
        <input className="admin-input" name="qualificationBn" defaultValue={teacher?.qualificationBn || ""} required minLength={2} maxLength={1000} />
      </label>
      <div><PhotoPicker name="photoUrl" value={image} onChange={setImage} onPendingChange={setUploading} /></div>
      <label className="admin-check form-full">
        <input name="published" type="checkbox" defaultChecked={teacher?.published ?? true} />
        <span>{l("showOnSite")}</span>
      </label>
      {!teacher && !login && canLogin && (
        <label className="admin-check form-full">
          <input name="login" type="checkbox" checked={withLogin} onChange={(e) => setWithLogin(e.target.checked)} data-with-login />
          <span>{l("withLogin")}</span>
        </label>
      )}
      {withLogin && <>
        <label>
          {a("phone")}
          <input className="admin-input" name="phone" type="tel" inputMode="tel" autoComplete="off" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label>
          {a("emailOptional")}
          <input className="admin-input" name="email" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} required={!phone} />
        </label>
        <p className="admin-help">{a("firstPasswordHelp")}</p>
      </>}
      <details className="csf-more" data-more-details>
        <summary>{l("more")}</summary>
        <div className="csf-more-body">
          <p className="admin-help csf-full">{l("englishHelp")}</p>
          <label>
            {t("teacherNameEn")}
            <input className="admin-input" name="nameEn" defaultValue={teacher?.nameEn || ""} maxLength={120} />
          </label>
          <label>
            {t("qualificationEn")}
            <input className="admin-input" name="qualificationEn" defaultValue={teacher?.qualificationEn || ""} maxLength={1000} />
          </label>
          <label>
            {t("teacherBioBn")}
            <textarea className="admin-input" rows={4} name="bioBn" defaultValue={teacher?.bioBn || ""} maxLength={3000} />
          </label>
          <label>
            {t("teacherBioEn")}
            <textarea className="admin-input" rows={4} name="bioEn" defaultValue={teacher?.bioEn || ""} maxLength={3000} />
          </label>
          <label>
            {t("teacherOrder")}
            <input className="admin-input" name="order" type="number" min="0" max="10000" defaultValue={teacher?.order || 0} />
          </label>
          <label className="admin-check">
            <input name="director" type="checkbox" defaultChecked={teacher?.director || false} />
            <span>{t("director")}</span>
          </label>
        </div>
      </details>
      <div className="form-box-foot">
        {withLogin && (state.message || state.holder)
          ? <LoginFeedback state={state} duplicateEmail canManageStaff={canManageStaff} />
          : <ActionFeedback state={state} success={t("saved")} conflict={withLogin ? a("duplicateEmail") : t("errorConflict")} error={t("failure")} />}
        <button type="submit" className="button button-navy" disabled={busy}>{pending ? t("saving") : t("save")}</button>
      </div>
    </form>
  );
}

/** The teacher already signs in, but under another name: pick that login. */
export function TeacherLoginLink({ profile, logins }: { profile: string; logins: { id: string; name: string; contact: string }[] }) {
  const t = useTranslations("admin"), l = useTranslations("teacherList");
  const [state, action, pending] = useActionState(linkTeacherLogin, idle);
  return (
    <form className="lead-quick-form" action={action} data-login-link>
      <input type="hidden" name="profile" value={profile} />
      <label className="form-full">
        {l("pickLogin")}
        <select className="admin-select" name="user" required defaultValue="">
          <option value="" disabled>{l("choose")}</option>
          {logins.map((login) => <option key={login.id} value={login.id}>{login.name}{login.contact ? ` · ${login.contact}` : ""}</option>)}
        </select>
      </label>
      <button type="submit" className="admin-mini-button" disabled={pending}>{pending ? t("saving") : l("linkLogin")}</button>
      <ActionFeedback state={state} success={t("saved")} error={t("failure")} />
    </form>
  );
}

/** Saving refreshes the page behind the box; the box keeps what it opened with, so a new password stays readable. */
export function KeepFirst({ children }: { children: ReactNode }) {
  const [first] = useState(children);
  return first;
}
