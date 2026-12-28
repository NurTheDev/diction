"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

/** The empty box writes sample questions by itself; a visitor who wants less motion sees one that stands still. */
export function HomeAskBox({ action, samples, words }: { action: string; samples: string[]; words: { label: string; send: string } }) {
  const [text, setText] = useState(""), [shown, setShown] = useState(samples[0]);
  useEffect(() => {
    if (text || !("Segmenter" in Intl) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let at = 0, letters = 0, rest = 0;
    // Whole written signs, so a Bangla letter and its vowel mark come together.
    const signs = samples.map((sample) => [...new Intl.Segmenter("bn", { granularity: "grapheme" }).segment(sample)].map((part) => part.segment));
    const timer = setInterval(() => {
      if (document.hidden) return;
      if (letters < signs[at].length) letters++;
      else if (rest < 26) { rest++; return; }
      else { at = (at + 1) % signs.length; letters = 1; rest = 0; }
      setShown(signs[at].slice(0, letters).join(""));
    }, 70);
    return () => clearInterval(timer);
  }, [samples, text]);
  return (
    <>
      <form className="ask-box" action={action} method="get">
        <Sparkles size={24} aria-hidden="true" />
        <input name="q" required maxLength={300} autoComplete="off" aria-label={words.label} placeholder={shown} value={text} onChange={(event) => setText(event.target.value)} />
        <button className="button button-red">{words.send}</button>
      </form>
      <ul className="ask-samples">{samples.map((sample) => <li key={sample}><button type="button" onClick={() => setText(sample)}>{sample}</button></li>)}</ul>
    </>
  );
}
