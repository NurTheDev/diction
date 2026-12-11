"use client";
import { useEffect } from "react";

/** A gentle, non-blocking reveal. Content never starts hidden: SSR, no-JS, full-page captures and
 * reduced-motion visitors all see the same complete homepage. */
export function HomeReveals() {
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;
    const root = document.querySelector(".home-page");
    if (!root) return;
    const nodes = root.querySelectorAll<HTMLElement>(
      ".section-head, .feature, .class-card, .teacher-card, .demo-image, .demo-copy, .home-community .public-card, .home-faq .faq-item, .cta-box",
    );
    const animations: Animation[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          animations.push(
            entry.target.animate(
              [
                { opacity: 0.9, transform: "translateY(10px)" },
                { opacity: 1, transform: "translateY(0)" },
              ],
              { duration: 460, easing: "cubic-bezier(.22,1,.36,1)" },
            ),
          );
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px 24px 0px" },
    );
    nodes.forEach((node) => observer.observe(node));
    const stop = () => {
      observer.disconnect();
      animations.forEach((animation) => animation.cancel());
    };
    const onPreferenceChange = () => {
      if (motion.matches) stop();
    };
    motion.addEventListener("change", onPreferenceChange);
    return () => {
      motion.removeEventListener("change", onPreferenceChange);
      stop();
    };
  }, []);
  return null;
}
