"use client";

import { useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import type { CardData, ProTemplate } from "./card";

/** Laurel for the honour card: one branch, drawn once and mirrored. */
function Laurel() {
  const branch = Array.from({ length: 8 }, (_, i) => (
    <g key={i} transform={`rotate(${-158 + i * 17} 150 150)`}>
      <path d="M150 34c16-3 27-13 28-29-16 1-27 12-28 29Z" />
      <path d="M150 34c-3-13 1-23 11-31 5 12 1 23-11 31Z" opacity=".6" transform="rotate(-38 150 34)" />
    </g>
  ));
  return <svg className="pro-laurel" viewBox="0 0 300 300" fill="currentColor" aria-hidden="true">{branch}<g transform="matrix(-1 0 0 1 300 0)">{branch}</g></svg>;
}
const COLOURS = ["#e5232b", "#f2b632", "#0091c9", "#0a8f55", "#7a4fd0"];
/** Paper bits around the picture: always the same places, so the picture on screen is the picture that is saved. */
const Confetti = () => (
  <svg className="pro-confetti" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    {Array.from({ length: 34 }, (_, i) => {
      const x = (i * 37 + 5) % 98, y = (i * 23 + (i % 3) * 9) % 62;
      return <rect key={i} x={x} y={y} width={i % 2 ? 1.7 : 1.1} height={i % 2 ? 1.1 : 2.2} rx=".4" fill={COLOURS[i % 5]} transform={`rotate(${(i * 47) % 180} ${x} ${y})`} />;
    })}
  </svg>
);
const Star = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2.6 2.9 6 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" /></svg>;

// i18n-scan-allow-start — the words of the card itself: it is downloaded and shared in the brand's own language (see card.tsx).
const PLACE = { "1st": "১ম", "2nd": "২য়", "3rd": "৩য়", special: "" };

/**
 * The professional designs. One markup, a stylesheet for each (src/styles/achievements/cards-pro.css); each reads
 * well as a square, a portrait and a link picture, with one name or a list.
 */
export function ProCard({ template, data, cardRef, width, height, name, group, date, children }: {
  template: ProTemplate; data: CardData; cardRef?: Ref<HTMLDivElement>; width: number; height: number;
  group: boolean; name: string; date: string; children: ReactNode;
}) {
  // Long words and many names: the whole block grows smaller together until it fits its place.
  const box = useRef<HTMLElement>(null), inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let active = true;
    const fit = () => {
      const place = box.current, words = inner.current;
      if (!active || !place || !words) return;
      let scale = 1;
      const set = () => { words.style.width = `${100 / scale}%`; words.style.transform = scale === 1 ? "" : `scale(${scale})`; };
      // Smaller also means wider, so a title that did not fit its own lines gets room too.
      const tight = () => words.offsetHeight * scale > place.clientHeight + 1
        || [...words.querySelectorAll<HTMLElement>("[data-fit]")].some((one) => one.scrollHeight > one.clientHeight + 1 || one.scrollWidth > one.clientWidth);
      for (set(); tight() && scale > 0.44;) { scale = Math.round((scale - 0.04) * 100) / 100; set(); }
      place.dataset.overflow = String(tight());
    };
    fit();
    void document.fonts?.ready.then(fit);
    return () => { active = false; };
  });
  return (
    <div ref={cardRef} className={`pro-card pro-${template}`} data-template={template} data-aspect={data.aspect} data-rank={data.rank}
      data-group={group || undefined} data-side={data.medalSide || "left"} style={{ width, height }}>
      <i className="pro-shape" aria-hidden="true" />
      <div className="pro-photo">
        {data.photo ? (
          <img src={data.photo} alt="" draggable={false} style={{ filter: `brightness(${data.brightness}%)`, objectPosition: `${data.focusX}% ${data.focusY}%` }} />
        ) : (
          <svg viewBox="0 0 180 180" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><circle cx="90" cy="70" r="31" /><path d="M28 180c2-46 26-68 62-68s60 22 62 68z" /></svg>
        )}
      </div>
      {template === "honour" && <Laurel />}
      {template === "joy" && <Confetti />}
      {template === "news" && <p className="pro-paper">সাফল্যের খবর</p>}
      <div className="pro-rank" aria-hidden={!name}>
        {PLACE[data.rank] ? <><b>{PLACE[data.rank]}</b><span>স্থান</span></> : <><Star /><span>বিশেষ পুরস্কার</span></>}
      </div>
      <header className="pro-brand">
        {data.showLogo && <img src={data.logo} alt="" />}
        <div><strong>ডিকশন কোচিং সেন্টার</strong><span>{data.tagline}</span></div>
      </header>
      <section ref={box} className="pro-copy" data-fit-box=""><div ref={inner}>
        <p className="pro-cheer">অভিনন্দন</p>
        {children}
        {(data.showClass && data.className || date) && (
          <p className="pro-meta">
            {data.showClass && data.className && <span>শ্রেণি {data.className}</span>}
            {date && <span>{date}</span>}
          </p>
        )}
      </div></section>
      <footer className="pro-foot">
        {data.siteUrl ? <span>{data.siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span> : <span>চতুর্থ থেকে দ্বাদশ শ্রেণি</span>}
        <span>প্রতিষ্ঠা ২০১১</span>
      </footer>
    </div>
  );
}
// i18n-scan-allow-end
