"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** The scrolling strip of a section tab bar: opens on the current tab, and fades the edge that hides more. */
export function SectionTabTrack({ children }: { children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = track.current;
    if (!strip) return;
    const mark = () => {
      strip.toggleAttribute("data-more-before", strip.scrollLeft > 2);
      strip.toggleAttribute(
        "data-more-after",
        strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2,
      );
    };
    const current = strip.querySelector<HTMLElement>('[aria-current="page"]');
    if (current)
      strip.scrollLeft +=
        current.getBoundingClientRect().left -
        strip.getBoundingClientRect().left -
        (strip.clientWidth - current.offsetWidth) / 2;
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(strip);
    strip.addEventListener("scroll", mark, { passive: true });
    return () => {
      observer.disconnect();
      strip.removeEventListener("scroll", mark);
    };
  }, [children]);
  return (
    <div className="sec-tabs-track" ref={track}>
      {children}
    </div>
  );
}
