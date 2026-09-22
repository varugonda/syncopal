"use client";

import { useEffect } from "react";

function isStandaloneDisplay() {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
  if (window.matchMedia("(display-mode: minimal-ui)").matches) return true;
  // iOS Safari / Chrome legacy home-screen flag
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

/**
 * Syncs layout height to the visible frame.
 * In installed/home-screen PWAs, visualViewport can report a shorter height
 * than the window and leave a dead strip under the shell until scroll — so
 * we trust window.innerHeight there and leave --vv-bottom at 0.
 */
export function VisualViewportLock() {
  useEffect(() => {
    const root = document.documentElement;

    const sync = () => {
      const standalone = isStandaloneDisplay();
      root.dataset.displayMode = standalone ? "standalone" : "browser";

      if (standalone) {
        root.style.setProperty("--app-height", `${window.innerHeight}px`);
        root.style.setProperty("--vv-bottom", "0px");
        return;
      }

      const vv = window.visualViewport;
      const height = vv?.height ?? window.innerHeight;
      const offsetTop = vv?.offsetTop ?? 0;
      const bottomInset = Math.max(0, window.innerHeight - height - offsetTop);
      root.style.setProperty("--app-height", `${height}px`);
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
