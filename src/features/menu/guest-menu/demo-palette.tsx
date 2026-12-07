"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DEMO_PALETTE_KEY } from "@/features/guest-theme/demo";
import { useGuestI18n } from "@/features/ordering/guest-i18n-context";

type Scheme = "light" | "dark";

// The demo cafés' light/dark switch (owner, 6 Dec 2026; it replaced the black
// and blue swatches). A sun and a moon at the top of the menu; the current one
// is filled. The choice is kept on this phone and set on the café's
// .guest-lux before the first paint (guest-theme-scope.tsx), so the menu, the
// cart, the dish sheet and the order page all follow it. Every café has it
// (owner, 7 Dec) except a theme that is already dark (globals.css).
export function DemoPalette() {
  const { t } = useGuestI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [scheme, setScheme] = useState<Scheme>("light");

  useEffect(() => {
    const root = ref.current?.closest(".guest-lux[data-guest-theme]");
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(DEMO_PALETTE_KEY);
    } catch {
      // storage blocked: fall back to what the page shows
    }
    if (saved === "dark" || root?.getAttribute("data-demo-palette") === "dark") setScheme("dark");
  }, []);

  const pick = (next: Scheme) => {
    setScheme(next);
    const root = ref.current?.closest(".guest-lux[data-guest-theme]");
    if (next === "dark") root?.setAttribute("data-demo-palette", "dark");
    else root?.removeAttribute("data-demo-palette");
    try {
      window.localStorage.setItem(DEMO_PALETTE_KEY, next);
    } catch {
      // Private mode: the switch still works for this visit.
    }
  };

  // One small segmented control: two 44x44 targets on a 40 px track, the
  // current one filled with the page's ink.
  return (
    <div ref={ref} role="group" aria-label={t("palette.label")} className="demo-palette flex h-11 flex-none items-center">
      <span className="flex h-10 items-center gap-1 rounded-full bg-[var(--guest-chip)] px-0.5">
        {(["light", "dark"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={scheme === s}
            aria-label={t(`palette.${s}`)}
            title={t(`palette.${s}`)}
            onClick={() => pick(s)}
            className="group -my-0.5 grid size-11 place-items-center rounded-full"
          >
            <span
              aria-hidden="true"
              className="grid size-8 place-items-center rounded-full text-[var(--guest-muted)] transition-colors duration-200 group-aria-pressed:bg-[var(--guest-ink)] group-aria-pressed:text-[var(--guest-page)]"
            >
              {s === "light" ? <Sun size={17} strokeWidth={2} /> : <Moon size={16} strokeWidth={2} />}
            </span>
          </button>
        ))}
      </span>
    </div>
  );
}
