"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";

const LANG_BN = "\u09ac\u09be\u0982\u09b2\u09be"; // i18n-scan-allow: a language picker names the language in itself

/** #47 · Draft a notice or SMS with AI. The text lands in a box for staff to edit and copy; nothing is sent. */
export function AiDraft() {
  const t = useTranslations("aiDraft");
  const locale = useLocale();
  const [kind, setKind] = useState<"notice" | "sms">("notice");
  const [lang, setLang] = useState<"bn" | "en">(locale === "en" ? "en" : "bn");
  const [topic, setTopic] = useState("");
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "off" | "cap" | "rate" | "provider" | "copied">("idle");
  async function draft() {
    setState("busy");
    try {
      const r = await fetch("/api/admin/ai-draft", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, lang, topic }) });
      const body = await r.json().catch(() => ({ status: "provider" }));
      if (body.status === "ok") { setText(body.text); setState("idle"); }
      else setState(["off", "cap", "rate"].includes(body.status) ? body.status : "provider");
    } catch { setState("provider"); }
  }
  return (
    <details className="admin-help-panel ai-draft" data-ai-draft>
      <summary className="admin-mini-button">{t("open")}</summary>
      <div className="ai-draft-body">
        <p className="admin-help">{t("help")}</p>
        <div className="ai-draft-row">
          <label>{t("kind")}<select className="admin-select" value={kind} onChange={(e) => setKind(e.target.value as "notice" | "sms")}><option value="notice">{t("notice")}</option><option value="sms">{t("sms")}</option></select></label>
          <label>{t("language")}<select className="admin-select" value={lang} onChange={(e) => setLang(e.target.value as "bn" | "en")}><option value="bn">{LANG_BN}</option><option value="en">English</option></select></label>
        </div>
        <label>{t("topic")}<textarea className="admin-input" rows={2} maxLength={400} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t("topicHint")} /></label>
        <button type="button" className="button button-navy" onClick={draft} disabled={topic.trim().length < 3 || state === "busy"}>{t(state === "busy" ? "working" : "draft")}</button>
        {["off", "cap", "rate", "provider"].includes(state) && <p className="notice-box notice-error" role="alert">{t(`errors.${state}`)}</p>}
        {text && <>
          <label>{t("result")}<textarea className="admin-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
          <button type="button" className="admin-mini-button" onClick={() => { void navigator.clipboard?.writeText(text); setState("copied"); }}>{t(state === "copied" ? "copied" : "copy")}</button>
          <p className="admin-help">{t("review")}</p>
        </>}
      </div>
    </details>
  );
}
