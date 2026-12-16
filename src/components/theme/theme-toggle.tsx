"use client";
/**
 * #36 · Dark mode switch. The choice lives in localStorage ("theme") and on <html data-theme>; the
 * inline script in the root layout applies it before first paint, so a dark page never flashes white.
 */
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export const THEME_KEY = "theme";

export function ThemeToggle({ darkLabel, lightLabel, className = "" }: { darkLabel: string; lightLabel: string; className?: string }) {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  const flip = () => {
    const next = !dark;
    setDark(next);
    if (next) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* private mode: the switch still works for this page */
    }
  };
  const label = dark ? lightLabel : darkLabel;
  return (
    <button type="button" className={`theme-toggle ${className}`.trim()} onClick={flip}
      aria-pressed={dark} aria-label={darkLabel} title={label} data-theme-toggle>
      {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
    </button>
  );
}
