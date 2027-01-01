"use client";
import type { ActionState } from "@/actions/admin";
import { saveHero } from "@/actions/hero";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { PhotoPicker } from "@/components/admin/photo-picker";
export type HeroFormValue = {
  title1Bn: string;
  title1En: string;
  title2Bn: string;
  title2En: string;
  descriptionBn: string;
  descriptionEn: string;
  imageAltBn: string;
  imageAltEn: string;
  imageUrl: string;
  published: boolean;
};
export function HeroForm({ values }: { values: HeroFormValue }) {
  const t = useTranslations("heroCms"),
    a = useTranslations("admin");
  const [state, action, pending] = useActionState(saveHero, {
    status: "idle",
  } as ActionState);
  const [image, setImage] = useState(values.imageUrl);
  const [uploading, setUploading] = useState(false);
  return (
    <form
      className="admin-edit"
      style={{ maxWidth: "none" }}
      action={action}
      onSubmit={(e) => {
        if (uploading) e.preventDefault();
      }}>
      <div className="admin-slot-grid">
        <label>
          {t("title1Bn")}
          <input
            className="admin-input"
            name="title1Bn"
            defaultValue={values.title1Bn}
            minLength={2}
            maxLength={120}
            required
          />
        </label>
        <label>
          {t("title1En")}
          <input
            className="admin-input"
            name="title1En"
            defaultValue={values.title1En}
            minLength={2}
            maxLength={120}
            required
          />
        </label>
        <label>
          {t("title2Bn")}
          <input
            className="admin-input"
            name="title2Bn"
            defaultValue={values.title2Bn}
            minLength={2}
            maxLength={120}
            required
          />
        </label>
        <label>
          {t("title2En")}
          <input
            className="admin-input"
            name="title2En"
            defaultValue={values.title2En}
            minLength={2}
            maxLength={120}
            required
          />
        </label>
        <label>
          {t("descriptionBn")}
          <textarea
            className="admin-textarea"
            name="descriptionBn"
            defaultValue={values.descriptionBn}
            minLength={2}
            maxLength={500}
            required
          />
        </label>
        <label>
          {t("descriptionEn")}
          <textarea
            className="admin-textarea"
            name="descriptionEn"
            defaultValue={values.descriptionEn}
            minLength={2}
            maxLength={500}
            required
          />
        </label>
        <PhotoPicker
          name="imageUrl"
          value={image}
          onChange={setImage}
          onPendingChange={setUploading}
          required
        />
        <label>
          {t("imageAltBn")}
          <input
            className="admin-input"
            name="imageAltBn"
            defaultValue={values.imageAltBn}
            minLength={2}
            maxLength={150}
            required
          />
        </label>
        <label>
          {t("imageAltEn")}
          <input
            className="admin-input"
            name="imageAltEn"
            defaultValue={values.imageAltEn}
            minLength={2}
            maxLength={150}
            required
          />
        </label>
      </div>
      <label className="admin-check">
        <input
          type="checkbox"
          name="published"
          defaultChecked={values.published}
        />
        {t("publish")}
      </label>
      <small>{t("publishHelp")}</small>
      <button
        className="button button-navy"
        disabled={pending || uploading || !image}>
        {pending ? a("saving") : a("save")}
      </button>
      {state.status !== "idle" && (
        <p
          role="status"
          className={`admin-feedback ${state.status === "ok" ? "" : "error"}`}>
          {state.status === "ok" ? a("saved") : a("failure")}
        </p>
      )}
    </form>
  );
}
