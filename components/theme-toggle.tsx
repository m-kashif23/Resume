"use client";

import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  function toggle() {
    const root = document.documentElement;
    const dark = root.dataset.theme === "dark" ||
      (!root.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("rizurf-theme", root.dataset.theme); } catch { /* Preference remains active for this tab. */ }
  }
  return (
    <button className="icon-button theme-toggle" type="button" aria-label="Toggle light or dark mode" onClick={toggle}>
      <Moon className="moon" size={18} aria-hidden />
      <Sun className="sun" size={19} aria-hidden />
    </button>
  );
}
