"use client";
import { completeFocus } from "@/actions/study";
import { RotateCcw, Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
export function FocusTimer({ preview }: { preview: boolean }) {
  const t = useTranslations("study");
  const router = useRouter();
  const [minutes, setMinutes] = useState<5 | 15 | 25>(25);
  const [remaining, setRemaining] = useState(1500);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState("");
  const deadline = useRef(0);
  const session = useRef("");
  const completed = useRef(false);
  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      const left = Math.max(
        0,
        Math.ceil((deadline.current - Date.now()) / 1000),
      );
      setRemaining(left);
      if (left === 0 && !completed.current) {
        completed.current = true;
        setRunning(false);
        setFeedback("finished");
        if (!preview) {
          void completeFocus({ sessionId: session.current, minutes })
            .then((result) => {
              setFeedback(result.ok ? "sessionSaved" : "sessionNotSaved");
              if (result.ok) router.refresh();
            })
            .catch(() => setFeedback("sessionNotSaved"));
        }
      }
    }, 250);
    return () => clearInterval(interval);
  }, [running, minutes, preview, router]);
  function start() {
    if (remaining === 0) {
      setRemaining(minutes * 60);
      deadline.current = Date.now() + minutes * 60000;
      session.current = crypto.randomUUID();
      completed.current = false;
    } else {
      deadline.current = Date.now() + remaining * 1000;
      if (!session.current) session.current = crypto.randomUUID();
    }
    setFeedback("");
    setRunning(true);
  }
  function pause() {
    setRemaining(
      Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)),
    );
    setRunning(false);
  }
  function reset() {
    setRunning(false);
    setRemaining(minutes * 60);
    session.current = "";
    completed.current = false;
    setFeedback("");
  }
  function change(value: 5 | 15 | 25) {
    setMinutes(value);
    setRemaining(value * 60);
    session.current = "";
    completed.current = false;
    setFeedback("");
  }
  return (
    <section className="study-card timer-card">
      <div className="study-card-title">
        <div className="study-icon orange">
          <Timer size={21} />
        </div>
        <div>
          <h2>{t("timer")}</h2>
          <p>{t("timerSub")}</p>
        </div>
      </div>
      <div className="timer-presets">
        {([5, 15, 25] as const).map((n) => (
          <button
            key={n}
            type="button"
            disabled={running}
            className={minutes === n ? "selected" : ""}
            onClick={() => change(n)}>
            {n} {t("dayMinutes")}
          </button>
        ))}
      </div>
      <div className="timer-display" aria-live="off">
        {String(Math.floor(remaining / 60)).padStart(2, "0")}:
        {String(remaining % 60).padStart(2, "0")}
      </div>
      <div className="timer-buttons">
        <button
          className="button button-navy"
          onClick={running ? pause : start}>
          {running
            ? t("pause")
            : remaining === minutes * 60 || remaining === 0
              ? t("start")
              : t("resume")}
        </button>
        <button className="button button-white" type="button" onClick={reset}>
          <RotateCcw size={15} />
          {t("reset")}
        </button>
      </div>
      {feedback && (
        <p className="study-success" role="status">
          {t(feedback)}
        </p>
      )}
      <p className="study-note">{t("selfReport")}</p>
    </section>
  );
}
