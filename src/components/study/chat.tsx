"use client";
import { Bot, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
type Message = { role: "user" | "assistant"; content: string };
export function Chat({ enabled }: { enabled: boolean }) {
  const t = useTranslations("study"),
    locale = useLocale();
  const [input, setInput] = useState(""),
    [consent, setConsent] = useState(false),
    [messages, setMessages] = useState<Message[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const question = input.trim();
    if (!question || question.length > 1800 || busy || !enabled || !consent)
      return;
    const history: Message[] = [
      ...messages.filter((m) => m.content.trim()),
      { role: "user" as const, content: question },
    ].slice(-8);
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setError("");
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    let responseText = "";
    try {
      const res = await fetch("/api/study-buddy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, messages: history, consent }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        let code = "";
        try {
          code = (await res.json())?.error || "";
        } catch {
          /* not JSON */
        }
        setError(
          res.status === 429
            ? code === "daily"
              ? "aiDaily"
              : "aiRate"
            : res.status === 401 || res.status === 403
              ? "aiSession"
              : res.status === 503 && code === "busy"
                ? "aiBusy"
                : "aiUnavailable",
        );
        setMessages(history);
        return;
      }
      const reader = res.body.getReader(),
        decoder = new TextDecoder();
      let buffer = "",
        size = 0;
      function frame(raw: string) {
        for (const line of raw.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const data = JSON.parse(payload);
            const delta = data?.choices?.[0]?.delta?.content;
            if (typeof delta === "string") {
              responseText += delta;
              setMessages([
                ...history,
                { role: "assistant", content: responseText },
              ]);
            }
          } catch {
            /* Ignore malformed provider events. */
          }
        }
      }
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 256000) {
          await reader.cancel();
          throw new Error("response too long");
        }
        buffer = (buffer + decoder.decode(value, { stream: true })).replace(
          /\r\n/g,
          "\n",
        );
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";
        for (const f of frames) frame(f);
      }
      buffer += decoder.decode();
      if (buffer.trim()) frame(buffer);
      if (!responseText) {
        setMessages(history);
        setError("aiEmpty");
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setError("aiStopped");
        if (!responseText) setMessages(history);
      } else {
        setError("aiUnavailable");
        if (!responseText) setMessages(history);
      }
    } finally {
      abort.current = null;
      setBusy(false);
    }
  }
  return (
    <section id="ai-study-buddy" className="study-card study-chat">
      <div className="study-card-title">
        <div className="study-icon cyan">
          <Bot size={21} />
        </div>
        <div>
          <h2>{t("buddy")}</h2>
          <p>{t("buddySub")}</p>
        </div>
        <span className="study-ai-badge">AI</span>
      </div>
      <div className="chat-messages" aria-live="polite">
        {messages.length ? (
          messages.map((m, i) => (
            <div className={`chat-bubble ${m.role}`} key={i}>
              {m.content || (busy ? t("thinking") : "")}
            </div>
          ))
        ) : (
          <div className="chat-placeholder">
            ✦<br />
            {t("buddySub")}
          </div>
        )}
      </div>
      <p className="study-note">{t("aiPrivacy")}</p>
      <label className="consent-check">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          disabled={!enabled || busy}
        />
        <span>{t("aiConsent")}</span>
      </label>
      {!enabled && <p className="study-note">{t("configuration")}</p>}
      {error && (
        <p className="study-error" role="alert">
          {t(error)}
        </p>
      )}
      <form method="post" onSubmit={submit} className="chat-form">
        <label htmlFor="study-question" className="sr-only">
          {t("aiPlaceholder")}
        </label>
        <textarea
          id="study-question"
          maxLength={1800}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("aiPlaceholder")}
          disabled={!enabled || busy}
          rows={2}
        />
        <button
          aria-label={t("ask")}
          className="button button-navy"
          disabled={!enabled || busy || !input.trim() || !consent}>
          <Send size={17} />
        </button>
      </form>
      <div className="ai-chat-controls">
        {busy && (
          <button
            type="button"
            className="admin-mini-button"
            onClick={() => abort.current?.abort()}>
            {t("aiStop")}
          </button>
        )}
        <button
          type="button"
          className="admin-mini-button"
          disabled={busy || !messages.length}
          onClick={() => {
            setMessages([]);
            setError("");
          }}>
          {t("aiClear")}
        </button>
      </div>
    </section>
  );
}
