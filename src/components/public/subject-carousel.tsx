"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One row that rolls by itself until the visitor takes over. Without script it is a row that scrolls by hand. */
export function SubjectCarousel({ title, count, labels, children }: {
  title: string;
  count: string;
  labels: Record<"previous" | "next" | "pause" | "play", string>;
  children: ReactNode;
}) {
  const row = useRef<HTMLUListElement>(null);
  const [rolls, setRolls] = useState(false), [playing, setPlaying] = useState(false);

  const go = (way: 1 | -1, whole: boolean) => {
    const el = row.current;
    if (!el) return;
    const card = el.children[1] as HTMLElement | undefined;
    const one = card ? card.offsetLeft - (el.children[0] as HTMLElement).offsetLeft : el.clientWidth;
    const by = whole ? Math.max(1, Math.floor(el.clientWidth / one)) * one : one;
    const end = el.scrollWidth - el.clientWidth, at = el.scrollLeft;
    const left = way > 0 ? (at >= end - 4 ? 0 : at + by) : at <= 4 ? end : at - by;
    el.scrollTo({ left, behavior: calm() ? "auto" : "smooth" });
  };

  useEffect(() => {
    const el = row.current!;
    setPlaying(!calm());
    const watch = new ResizeObserver(() => setRolls(el.scrollWidth > el.clientWidth + 4));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !rolls) return;
    const el = row.current!;
    let seen = false;
    const watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; }, { threshold: 0.6 });
    watch.observe(el);
    const timer = setInterval(() => {
      if (seen && !document.hidden && !el.matches(":hover") && document.activeElement !== el) go(1, false);
    }, 2800);
    return () => { clearInterval(timer); watch.disconnect(); };
  }, [playing, rolls]);

  const press = (way: 1 | -1) => { setPlaying(false); go(way, true); };
  return (
    <div className="wrap" data-subject-carousel>
      <header>
        <h2 id="home-subjects-title">{title}</h2>
        <span>{count}</span>
        {rolls && (
          <div className="subject-buttons">
            <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? labels.pause : labels.play} data-subject-play={playing}>
              {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            </button>
            <button type="button" onClick={() => press(-1)} aria-label={labels.previous}><ChevronLeft size={22} aria-hidden="true" /></button>
            <button type="button" onClick={() => press(1)} aria-label={labels.next}><ChevronRight size={22} aria-hidden="true" /></button>
          </div>
        )}
      </header>
      {/* A finger, a wheel or the keyboard on the row means the visitor moves it now. */}
      <ul ref={row} tabIndex={0} aria-labelledby="home-subjects-title" onPointerDown={() => setPlaying(false)} onWheel={() => setPlaying(false)}>{children}</ul>
    </div>
  );
}
