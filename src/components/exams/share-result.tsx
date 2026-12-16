"use client";
import { Share2 } from "lucide-react";
import { useState } from "react";

/** #33 · share a result as a short line: the phone's share sheet, or copy where there is none. */
export function ShareResult({ text, label, copied }: { text: string; label: string; copied: string }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setDone(true);
        window.setTimeout(() => setDone(false), 2500);
      }
    } catch {
      /* the visitor closed the share sheet */
    }
  };
  return (
    <button type="button" className="admin-mini-button" onClick={share} data-share-result>
      <Share2 size={15} aria-hidden="true" /> {done ? copied : label}
    </button>
  );
}
