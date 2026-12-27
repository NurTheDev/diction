"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Group = { id: string; name: string; students: { id: string; name: string; roll: string }[] };
type Labels = Record<"student" | "pick" | "record" | "stop" | "again" | "send" | "sending" | "sent" | "limit" | "noMic" | "failed" | "long" | "unavailable" | "seconds", string>;

const LIMIT = 60;

/** #48 · Record up to 60 seconds in the browser, listen back, then send. The server checks it all again. */
export function VoiceRecorder({ groups, labels }: { groups: Group[]; labels: Labels }) {
  const router = useRouter();
  const [student, setStudent] = useState("");
  const [state, setState] = useState<"idle" | "recording" | "ready" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [preview, setPreview] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const blob = useRef<Blob | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); recorder.current?.stream.getTracks().forEach((t) => t.stop()); }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function start() {
    setMessage("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) window.clearInterval(timer.current);
        blob.current = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        setPreview(URL.createObjectURL(blob.current));
        setState("ready");
      };
      recorder.current = rec;
      setSeconds(0);
      rec.start();
      setState("recording");
      const began = Date.now();
      timer.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - began) / 1000);
        setSeconds(s);
        if (s >= LIMIT && rec.state === "recording") rec.stop();
      }, 250);
    } catch {
      setState("error");
      setMessage(labels.noMic);
    }
  }

  async function send() {
    if (!blob.current || !student) return;
    setState("sending");
    const data = new FormData();
    data.append("student", student);
    data.append("file", new File([blob.current], "note", { type: blob.current.type }));
    try {
      const r = await fetch("/api/teacher/voice-notes", { method: "POST", body: data });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "failed");
      setState("sent");
      setMessage(labels.sent);
      blob.current = null;
      setPreview("");
      router.refresh();
    } catch (error) {
      const code = (error as Error).message;
      setState("ready");
      setMessage(code === "long" || code === "size" ? labels.long : code === "unavailable" ? labels.unavailable : labels.failed);
    }
  }

  return (
    <div className="voice-recorder" data-voice-recorder>
      <label>{labels.student}
        <select value={student} onChange={(e) => setStudent(e.target.value)} required>
          <option value="">{labels.pick}</option>
          {groups.map((g) => <optgroup key={g.id} label={g.name}>{g.students.map((s) => <option key={s.id} value={s.id}>{s.roll ? `${s.roll}. ` : ""}{s.name}</option>)}</optgroup>)}
        </select>
      </label>
      <div className="voice-controls">
        {state === "recording"
          ? <button type="button" className="button button-navy voice-stop" onClick={() => recorder.current?.stop()}>{labels.stop} · {seconds}/{LIMIT} {labels.seconds}</button>
          : <button type="button" className="button button-navy" onClick={start} disabled={state === "sending"}>{preview ? labels.again : labels.record}</button>}
        {preview && state !== "recording" && <audio controls src={preview} />}
        {preview && <button type="button" className="button button-navy" onClick={send} disabled={!student || state === "sending"}>{state === "sending" ? labels.sending : labels.send}</button>}
      </div>
      <p className="admin-help">{labels.limit}</p>
      {message && <p className={state === "sent" ? "notice-box" : "notice-box notice-error"} role={state === "sent" ? "status" : "alert"}>{message}</p>}
    </div>
  );
}
