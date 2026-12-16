"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";

/** #25 · After a public test: "have a teacher call me". Name and number are both required. */
export function PracticeLeadForm({ slug, answers }: { slug: string; answers: number[] }) {
  const t = useTranslations("practicePublic.lead");
  const [state, setState] = useState<"idle" | "busy" | "done" | "phone" | "error">("idle");
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState("busy");
    try {
      const r = await fetch(`/api/practice-tests/${slug}/lead`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers, name: String(form.get("name") || ""), phone: String(form.get("phone") || "") }),
      });
      const body = await r.json().catch(() => ({}));
      setState(r.ok ? "done" : body.error === "phone" ? "phone" : "error");
    } catch {
      setState("error");
    }
  }
  if (state === "done") return <p className="pex-lead-done" role="status" data-practice-lead="done">{t("thanks")}</p>;
  return (
    <form className="pex-lead" onSubmit={send} data-practice-lead>
      <h3>{t("title")}</h3>
      <p>{t("help")}</p>
      <label>{t("name")}<input name="name" required maxLength={120} autoComplete="name" /></label>
      <label>{t("phone")}<input name="phone" required inputMode="tel" maxLength={40} autoComplete="tel" /></label>
      {(state === "phone" || state === "error") && <p className="pex-lead-error" role="alert">{t(state === "phone" ? "badPhone" : "failed")}</p>}
      <button type="submit" className="button button-navy" disabled={state === "busy"}>{t(state === "busy" ? "sending" : "send")}</button>
    </form>
  );
}
