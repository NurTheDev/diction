"use client";
/** Bigger letters for whoever needs them, on this phone or computer until it is switched back. Kept like the dark mode. */
import { AArrowUp } from "lucide-react";
import { useEffect, useState } from "react";

export function TextSizeToggle({ label }: { label: string }) {
  const [large, setLarge] = useState(false);
  useEffect(() => setLarge(document.documentElement.dataset.text === "large"), []);
  const flip = () => {
    const next = !large;
    setLarge(next);
    if (next) document.documentElement.dataset.text = "large";
    else delete document.documentElement.dataset.text;
    try { localStorage.setItem("text", next ? "large" : ""); } catch { /* private mode: it still works for this page */ }
  };
  return <button type="button" className="theme-toggle text-toggle" onClick={flip} aria-pressed={large} aria-label={label} title={label} data-text-toggle><AArrowUp size={18} aria-hidden="true" /></button>;
}
