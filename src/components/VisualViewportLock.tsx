"use client";

import { useEffect } from "react";

function isStandaloneDisplay() {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
  if (window.matchMedia("(display-mode: minimal-ui)").matches) return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

/**
 * Only adjusts fixed sheets for browser chrome. Shell height comes from
 * `body { position: fixed; inset: 0 }` — pixel --app-height overrides were
 * leaving a permanent gap under the home-screen PWA.
 */
export function VisualViewportLock() {
  useEffect(() => {
    const root = document.documentElement;

    const sync = () => {
      const standalone = isStandaloneDisplay();
      root.dataset.displayMode = standalone ? "standalone" : "browser";
      root.style.removeProperty("--app-height");

      if (standalone) {
        root.style.setProperty("--vv-bottom", "0px");
        return;
      }

      const vv = window.visualViewport;
      if (!vv) {
        root.style.setProperty("--vv-bottom", "0px");
        return;
      }
      const bottomInset = Math.max(
        0,
        window.innerHeight - vv.height - vv.offsetTop,
      );
      root.style.setProperty("--vv-bottom", `${bottomInset}px`);
    };

    sync();
    const raf = window.requestAnimationFrame(sync);
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    return () => {
      window.cancelAnimationFrame(raf);
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, []);

  return null;
}
