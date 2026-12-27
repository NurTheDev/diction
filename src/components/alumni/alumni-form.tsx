"use client";
import type { ActionState } from "@/actions/admin";
import { saveAlumni } from "@/actions/alumni";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { ActionFeedback } from "@/components/admin/action-feedback";
import { PhotoPicker } from "@/components/admin/photo-picker";

export type AlumniValue = { id: string; name: string; batchYear: number; nowAt: string; quote: string; photoUrl: string; consent: boolean; published: boolean; order: number };

/** #34 · the add/edit form. "Publish" stays off until consent is ticked; the server checks it again. */
export function AlumniForm({ value }: { value?: AlumniValue }) {
  const t = useTranslations("alumni");
  const [state, action, pending] = useActionState(saveAlumni, { status: "idle" } as ActionState);
  const [image, setImage] = useState(value?.photoUrl || "");
  const [uploading, setUploading] = useState(false);
  const [consent, setConsent] = useState(!!value?.consent);
  return (
    <form className="alumni-form" action={action} aria-busy={pending || uploading} onSubmit={(e) => { if (uploading) e.preventDefault(); }} data-alumni-form>
      {value && <input type="hidden" name="id" value={value.id} />}
      <label>{t("name")}<input className="admin-input" name="name" required minLength={2} maxLength={120} defaultValue={value?.name || ""} /></label>
      <label>{t("batchYear")}<input className="admin-input" name="batchYear" type="number" required min={1990} max={2100} defaultValue={value?.batchYear || new Date().getFullYear()} /></label>
      <label>{t("nowAt")}<input className="admin-input" name="nowAt" maxLength={160} defaultValue={value?.nowAt || ""} /></label>
      <label>{t("quote")}<textarea className="admin-input" name="quote" rows={3} maxLength={300} defaultValue={value?.quote || ""} /></label>
      <label>{t("order")}<input className="admin-input" name="order" type="number" min={0} max={10000} defaultValue={value?.order ?? 0} /></label>
      <PhotoPicker name="photoUrl" value={image} onChange={setImage} onPendingChange={setUploading} />
      <label className="alumni-check"><input type="checkbox" name="consent" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {t("consent")}</label>
      <label className="alumni-check"><input type="checkbox" name="published" defaultChecked={!!value?.published} disabled={!consent} /> {t("published")}</label>
      {!consent && <p className="admin-help">{t("consentHelp")}</p>}
      <div className="form-box-foot"><button type="submit" className="button button-navy" disabled={pending || uploading}>{t("save")}</button></div>
      <ActionFeedback state={state} success={t("saved")} error={t("error")} />
    </form>
  );
}
